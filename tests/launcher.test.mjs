import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const mocks = await readFile(createRequire(import.meta.url).resolve('@tauri-apps/api/mocks'), 'utf8');
let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(async () => browser?.close());

function setup({
  boot, signedIn, enabled, owner, offline, invalidLink, holdStart, failStart, noReady, exitImmediately,
  savedOwner, localPort, expireProfile, failLocal, quickLinks = [], quickEnabled = true, tray = true, update = null,
}) {
  const calls = window.calls = [];
  const logins = window.logins = {};
  const started = window.started = [];
  const instances = window.instances = new Map();
  let requests = 0;
  if (signedIn) {
    localStorage.setItem('authorization', 'fixture');
    localStorage.setItem('tunnelStatesOwner', String(owner));
    localStorage.setItem('tunnelStates', '{"7":"running","8":"running","9":"running"}');
  } else if (savedOwner) {
    localStorage.setItem('tunnelStatesOwner', String(savedOwner));
    localStorage.setItem('tunnelStates', '{"7":"running"}');
  }
  if (!enabled) localStorage.setItem('autoRestoreTunnels', 'false');

  window.mocks.mockWindows('main');
  window.mocks.mockIPC(async (cmd, args = {}) => {
    calls.push([cmd, args]);
    switch (cmd) {
      case 'argo_request_login': {
        const id = 'req' + (++requests);
        return { request_uuid: id, authorization_url: invalidLink || 'https://console.openfrp.net/usercenter?argoAccess=' + id };
      }
      case 'check_update': return update;
      case 'has_tray': {
        const current = Array.isArray(tray) ? tray.shift() : tray;
        if (current === null) throw new Error('Tray unavailable');
        return current;
      }
      case 'plugin:opener|open_url':
        if (update?.manual) return;
        throw new Error('No browser available');
      case 'argo_wait_authorization': return new Promise(resolve => { logins[args.requestUuid] = resolve; });
      case 'take_autostart_restore': return boot;
      case 'check_auto_start': case 'check_frpc': return true;
      case 'get_cpl_version': return '0.10.1';
      case 'get_frpc_file': return { installed: true, filename: 'fixture' };
      case 'get_frpc_cli_version': return 'fixture';
      case 'take_startup_links': return quickLinks;
      case 'get_quick_start_enabled': return quickEnabled;
      case 'list_frpc_instances':
        if (failLocal) {
          failLocal = false;
          throw new Error('temporary local IPC error');
        }
        return started.map(id => instances.get(id));
      case 'stop_frpc_instance':
        if (!started.includes(args.id)) throw new Error('Not running');
        if (window.restartedId === args.id) {
          instances.set(args.id, { ...instances.get(args.id), instanceId: 'replacement', external: true });
        }
        if (instances.get(args.id).instanceId !== args.instanceId) throw new Error('Instance changed');
        started.splice(started.indexOf(args.id), 1);
        instances.delete(args.id);
        return;
      case 'check_frpc_status': return started.includes(args.id);
      case 'start_frpc_instance':
        if (args.id === failStart) throw new Error('fixture start error');
        if (args.id === holdStart) await new Promise(resolve => { window.resumeStart = resolve; });
        started.push(args.id);
        instances.set(args.id, {
          id: args.id, instanceId: args.instanceId, name: args.name, remote: args.remote, external: args.external,
          startedAt: Math.floor(Date.now() / 1000) - 95,
        });
        if (noReady) return;
        if (exitImmediately) {
          started.splice(started.indexOf(args.id), 1);
          instances.delete(args.id);
          return window.__TAURI_INTERNALS__.invoke('plugin:event|emit', {
            event: 'tunnels-stopped', payload: [{
              tunnelId: args.id, instanceId: args.instanceId, external: args.external, requested: false,
            }],
          });
        }
        await window.__TAURI_INTERNALS__.invoke('plugin:event|emit', {
          event: 'frpc-instance-log', payload: { ...args, message: 'start proxy success' },
        });
        return;
      case 'proxy_api': {
        if (window.expireSession || (expireProfile && args.url === 'getUserInfo')) {
          expireProfile = false;
          return { headers: {}, status: 401, data: { flag: false, msg: '登录失效' } };
        }
        if (args.url === offline) {
          offline = null;
          throw new Error('offline');
        }
        const list = window.emptyList ? [] : [7, 8, 9, 10].map(id => ({
          id, status: id !== 8, online: id === 9 && !window.serverOffline, proxyName: 'test' + id,
          proxyType: id === 10 ? 'udp' : 'tcp', localIp: '127.0.0.1', localPort: localPort ?? 3000 + id, remotePort: 80,
          connectAddress: 'test' + id + '.example', nid: 500 + id, friendlyNode: id === 10 ? '杭州移动' : '上海电信',
        }));
        const user = { id: 42, token: 'fixture', username: 'Test', traffic: 20, used: 1, proxies: 4 };
        const data = args.url === 'getUserInfo' ? user : { list, total: list.length };
        return { headers: {}, status: 200, data: { flag: true, data } };
      }
      default: return null;
    }
  }, { shouldMockEvents: true });
}

async function launcher(t, options) {
  const page = await browser.newPage(options.android ? {
    userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/119 Mobile',
    viewport: { width: 390, height: 844 }, hasTouch: true,
  } : {});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  page.setDefaultTimeout(10000);
  // Use the production bundle and prevent any connection to live services.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://launcher.test') return route.abort();
    return route.fulfill({ path: 'dist' + (url.pathname === '/' ? '/index.html' : url.pathname) });
  });
  const settings = { signedIn: true, boot: true, enabled: true, owner: 42, ...options };
  await page.addInitScript({
    content: `(function(exports) { ${mocks} })(window.mocks = {}); (${setup})(${JSON.stringify(settings)});`,
  });
  await page.goto('https://launcher.test/#/' + (options.route || 'settings'));
  return page;
}

test('Android Argo keeps polling after browser failure and ignores cancelled results', async t => {
  const page = await launcher(t, { android: true, signedIn: false });
  const start = page.getByText('开始远程登录', { exact: true });
  await start.click();
  assert.match(await page.locator('input[readonly]').first().inputValue(), /argoAccess=req1/);
  await page.getByText('重新打开浏览器').click();
  await page.getByText('取消', { exact: true }).click();
  await start.click();
  await page.waitForFunction(() => !!logins.req2);
  await page.evaluate(() => logins.req1('stale'));
  await page.evaluate(() => logins.req2('fixture'));
  await page.waitForFunction(() => !!localStorage.getItem('authorization'));
  const calls = await page.evaluate(() => window.calls);
  assert.equal(calls.filter(([cmd]) => cmd === 'plugin:opener|open_url').length, 3);
  assert.equal(calls.find(([cmd]) => cmd === 'argo_cancel_wait')[1].requestUuid, 'req1');
  assert.ok(calls.findIndex(([cmd]) => cmd === 'argo_wait_authorization') <
    calls.findIndex(([cmd]) => cmd === 'plugin:opener|open_url'));
  assert.deepEqual(calls.filter(([cmd]) => cmd === 'proxy_api').map(([, args]) => args.headers.Authorization), ['fixture']);
  await page.locator('[aria-label="重启后首次打开时恢复隧道"]').click();
  await page.waitForFunction(() => calls.some(([cmd, args]) => cmd === 'toggle_auto_start' && !args.enable));
});

for (const invalidLink of ['https://example.org/?argoaccess=req1', 'https://console.openfrp.net/?argoaccess=wrong',
  'https://console.openfrp.net/?argoaccess=req1&argoAccess=req1']) {
  test('reject invalid authorization link ' + invalidLink, async t => {
    const page = await launcher(t, { android: true, signedIn: false, invalidLink });
    await page.getByText('开始远程登录', { exact: true }).click();
    await page.getByText('Argo 授权地址与请求不匹配').waitFor();
    assert.equal(await page.evaluate(() => calls.some(([cmd]) => cmd === 'plugin:opener|open_url')), false);
  });
}

for (const [name, options] of [
  ['Android first launch after reboot', { android: true }],
  ['desktop with delayed profile', { offline: 'getUserInfo' }],
  ['desktop with delayed network', { offline: 'getUserProxies' }],
]) {
  test(name + ' restores only saved, enabled and offline tunnels', async t => {
    const page = await launcher(t, options);
    await page.waitForFunction(() => started.length && calls.filter(([cmd]) => cmd === 'check_frpc_status').length >= 2);
    assert.deepEqual(await page.evaluate(() => started), ['7']);
  });
}

for (const [name, options] of [
  ['manual launch', { boot: false }],
  ['restore disabled', { enabled: false }],
  ['different account', { owner: 5 }],
]) {
  test(name + ' skips tunnel lookup', async t => {
    const page = await launcher(t, options);
    await page.waitForFunction(() => calls.some(([cmd]) => cmd === 'check_auto_start'));
    assert.equal(await page.evaluate(() => calls.some(([, args]) => args.url === 'getUserProxies')), false);
    assert.deepEqual(await page.evaluate(() => started), []);
  });
}

test('disabling restore during backoff cancels the pending retry', async t => {
  const page = await launcher(t, { offline: 'getUserProxies' });
  await page.waitForFunction(() => calls.some(([, args]) => args.url === 'getUserProxies'));
  await page.locator('[aria-label="开机时恢复上次运行的隧道"]').click();
  await page.waitForFunction(() => localStorage.getItem('autoRestoreTunnels') === 'false');
  await page.waitForTimeout(3300);
  assert.equal(await page.evaluate(() => calls.filter(([, args]) => args.url === 'getUserProxies').length), 1);
  assert.deepEqual(await page.evaluate(() => started), []);
});

async function tunnels(t, options = {}) {
  const page = await launcher(t, { boot: false, route: 'proxylist', ...options });
  await page.locator('.tunnel-grid .n-card').first().waitFor();
  return page;
}

test('tunnel search, sort, filters and remembered table view share the same results', async t => {
  const page = await tunnels(t);
  const search = page.getByLabel('搜索隧道');
  const cards = page.locator('.tunnel-grid .n-card');
  for (const term of ['杭州', '510', 'uDp', '3010', 'test10.example:80']) {
    await search.fill(term);
    assert.equal(await cards.count(), 1);
    assert.match(await cards.first().innerText(), /test10/);
  }
  await search.fill('');
  await page.getByLabel('切换降序').click();
  assert.match(await cards.first().innerText(), /test10/);
  await page.getByLabel('表格视图').click();
  const rows = page.locator('.tunnel-table tbody tr');
  assert.match(await rows.first().innerText(), /test10/);
  await page.locator('.state-filter').click();
  await page.locator('.n-base-select-option').getByText('其他设备在线').click();
  assert.equal(await rows.count(), 1);
  assert.match(await rows.first().innerText(), /test9/);
  await page.locator('.protocol-filter').click();
  await page.locator('.n-base-select-option').getByText('UDP').click();
  await page.getByText('清除筛选').click();
  assert.equal(await rows.count(), 4);
  await page.setViewportSize({ width: 800, height: 650 });
  await cards.first().waitFor();
  await page.setViewportSize({ width: 1205, height: 650 });
  await rows.first().waitFor();
  await page.reload();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 4);
});

test('batch operations prune hidden selections and never start disabled or remote tunnels', async t => {
  const page = await tunnels(t);
  await page.getByText('批量操作').click();
  await page.getByText(/全选当前结果/).click();
  await page.getByLabel('搜索隧道').fill('上海');
  await page.getByLabel('搜索隧道').fill('');
  await page.getByLabel('表格视图').click();
  assert.equal(await page.locator('tr.chosen').count(), 3);
  await page.evaluate(() => {
    document.execCommand = cmd => { if (cmd === 'copy') window.copied = String(getSelection()); return true; };
  });
  await page.getByText('复制地址', { exact: true }).click();
  assert.equal(await page.evaluate(() => window.copied), 'test7.example:80\ntest8.example:80\ntest9.example:80');
  await page.getByText('启动 (1)').click();
  await page.getByText('已启动 1 条').waitFor();
  assert.deepEqual(await page.evaluate(() => started), ['7']);
  await page.getByText(/全选当前结果/).click();
  await page.getByText('停止 (1)').click();
  await page.getByText('已停止 1 条').waitFor();
  assert.deepEqual(await page.evaluate(() => calls.filter(([cmd]) => cmd === 'stop_frpc_instance').map(([, args]) => args.id)), ['7']);
  assert.deepEqual(await page.evaluate(() => started), []);
});

test('batch cancellation finishes only the current tunnel', async t => {
  const page = await tunnels(t, { holdStart: '7' });
  await page.getByText('批量操作').click();
  await page.getByText(/全选当前结果/).click();
  await page.getByText('启动 (2)').click();
  await page.waitForFunction(() => !!window.resumeStart);
  await page.getByText('取消剩余操作').click();
  await page.evaluate(() => window.resumeStart());
  await page.getByText(/已启动 1 条，跳过 1 条/).waitFor();
  assert.deepEqual(await page.evaluate(() => started), ['7']);
});

test('Android uses cards and reports partial batch failures without losing later starts', async t => {
  const page = await tunnels(t, { android: true, failStart: '7' });
  await page.getByText('批量操作').click();
  for (const width of [320, 390, 900]) {
    await page.setViewportSize({ width, height: 700 });
    assert.equal(await page.getByLabel('表格视图').count(), 0);
    assert.equal(await page.locator('.app-page-scroll').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  }
  await page.getByText(/全选当前结果/).click();
  await page.getByText('启动 (2)').click();
  await page.getByText(/失败 1 条（#7/).waitFor();
  assert.deepEqual(await page.evaluate(() => started), ['10']);
});

test('an expired session cancels outstanding batch items and clears selections', async t => {
  const page = await tunnels(t, { holdStart: '7' });
  await page.getByText('批量操作').click();
  await page.getByText(/全选当前结果/).click();
  await page.getByText('启动 (2)').click();
  await page.waitForFunction(() => !!window.resumeStart);
  await page.evaluate(() => { window.expireSession = true; });
  await page.getByLabel('刷新隧道列表').click();
  await page.getByText('登录后可管理账户下的隧道').waitFor();
  await page.evaluate(() => window.resumeStart());
  await page.waitForFunction(() => calls.filter(([cmd]) => cmd === 'check_frpc_status').length >= 2);
  assert.deepEqual(await page.evaluate(() => started), ['7']);
  assert.equal(await page.locator('.batch-bar').count(), 0);
  const other = page.getByRole('region', { name: '本机运行的其他隧道' });
  await other.getByText('隧道 #7').waitFor();
  assert.doesNotMatch(await other.innerText(), /test7|example/);
  await other.getByRole('button', { name: '停止' }).click();
  await other.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => started), []);
});

test('single switches and row menus work in both tunnel views', async t => {
  const page = await tunnels(t);
  await page.locator('[aria-label="启动或停止隧道 test7"]').click();
  await page.getByText('本机运行中', { exact: true }).waitFor();
  await page.locator('.n-notification .n-base-close').click();
  await page.getByLabel('表格视图').click();
  await page.getByLabel('隧道操作 test7').click();
  await page.getByText('获取配置', { exact: true }).waitFor();
  await page.locator('.tunnel-heading h2').click();
  await page.locator('[aria-label="启动或停止隧道 test7"]').click();
  await page.getByText('隧道 #7 已停止').waitFor();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.tunnelStates)), { 8: 'running', 9: 'running' });
  assert.deepEqual(await page.evaluate(() => started), []);
});

test('leaving tunnel management cancels remaining starts and keeps single-level navigation', async t => {
  const page = await tunnels(t, { android: true, holdStart: '7' });
  await page.getByText('批量操作').click();
  await page.getByText(/全选当前结果/).click();
  await page.getByText('启动 (2)').click();
  await page.waitForFunction(() => !!window.resumeStart);
  await page.getByLabel('打开导航').click();
  await page.locator('.drawer-menu').getByText('日志', { exact: true }).click();
  await page.waitForURL('**/#/frpc');
  await page.evaluate(() => window.resumeStart());
  await page.waitForFunction(() => calls.filter(([cmd]) => cmd === 'check_frpc_status').length >= 2);
  await page.locator('.tunnel-page').waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => started), ['7']);
});

const quickLink = id => `openfrp://start_proxy?proxy=${id}&name=link${id}&remote=host${id}.example:9000&user=fixture`;

test('quick links work while signed out, including repeat links, copy, uptime and stop', async t => {
  const page = await launcher(t, { boot: false, signedIn: false, route: 'proxylist', quickLinks: [quickLink(71)] });
  await page.getByText('登录后可管理账户下的隧道').waitFor();
  const external = page.locator('.external-row');
  await external.getByText('link71').waitFor();
  assert.equal(await page.locator('.external-card').getByText('全部停止').count(), 0);
  await external.getByText('运行中', { exact: true }).waitFor();
  assert.match(await external.innerText(), /已运行 1 分/);
  await page.evaluate(async link => {
    document.execCommand = cmd => { if (cmd === 'copy') window.copied = String(getSelection()); return true; };
    await window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'deep-link://new-url', payload: [link] });
  }, quickLink(71));
  await page.getByText('隧道 #71 已在运行').waitFor();
  assert.deepEqual(await page.evaluate(() => started), ['71']);
  assert.equal(await page.evaluate(() => localStorage.getItem('tunnelStates')), null);
  await external.getByTitle('复制远程地址').click();
  assert.equal(await page.evaluate(() => window.copied), 'host71.example:9000');
  await external.getByRole('button', { name: '停止', exact: true }).click();
  await external.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => started), []);
});

test('account quick links merge once and external quick links stay outside account batches', async t => {
  const page = await tunnels(t, { quickLinks: [quickLink(10), quickLink(71), quickLink(72)] });
  const external = page.locator('.external-row');
  await external.nth(1).waitFor();
  await page.locator('.tunnel-grid').getByText('快速启动', { exact: true }).waitFor();
  assert.equal(await external.count(), 2);
  assert.equal(await page.locator('.tunnel-grid .quick-uptime').count(), 1);
  assert.equal(await page.evaluate(() => '10' in JSON.parse(localStorage.tunnelStates)), false);
  await page.waitForFunction(() => document.querySelectorAll('.n-notification .n-base-close').length === 3);
  await page.locator('.n-notification .n-base-close').evaluateAll(buttons => buttons.forEach(button => button.click()));
  await page.getByLabel('表格视图').click();
  const matched = page.locator('.tunnel-table tr').filter({ hasText: 'test10' });
  assert.match(await matched.innerText(), /快速启动/);
  assert.match(await matched.innerText(), /已运行 1 分/);
  await page.getByLabel('搜索隧道').fill('test7');
  assert.equal(await external.count(), 2);
  await page.getByText('批量操作').click();
  await page.getByText(/全选当前结果/).click();
  await page.getByText('启动 (1)').click();
  await page.getByText('已启动 1 条').waitFor();
  await page.getByText(/全选当前结果/).click();
  await page.getByText('停止 (1)').click();
  await page.getByText('已停止 1 条').waitFor();
  assert.deepEqual(await page.evaluate(() => [...started].sort()), ['10', '71', '72']);
  await page.locator('.external-card').getByText('全部停止').click();
  await page.locator('.external-card').waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => started), ['10']);
  await page.getByLabel('搜索隧道').clear();
  await matched.locator('[aria-label="启动或停止隧道 test10"]').click();
  await page.getByText('隧道 #10 已停止').waitFor();
  assert.deepEqual(await page.evaluate(() => started), []);
});

test('disabling quick start still blocks valid links', async t => {
  const page = await tunnels(t, { quickEnabled: false, quickLinks: [quickLink(101)] });
  await page.waitForFunction(() => calls.some(([cmd]) => cmd === 'get_quick_start_enabled'));
  assert.deepEqual(await page.evaluate(() => started), []);
  assert.equal(await page.locator('.external-card').count(), 0);
});

test('reduced motion keeps navigation, theme changes, and dialogs usable', async t => {
  const page = await tunnels(t);
  const scene = page.locator('.page-scene');
  assert.equal(await scene.evaluate(el => getComputedStyle(el).animationName), 'cpl-fade');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await scene.evaluate(el => getComputedStyle(el).animationName), 'none');
  await page.getByLabel('切换到深色主题').click();
  await page.getByLabel('切换到浅色主题').waitFor();
  await page.getByLabel('隧道操作 test7').click();
  await page.getByText('详情', { exact: true }).click();
  await page.locator('.n-dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.n-dialog').waitFor({ state: 'detached' });
  for (const [label, path] of [['日志','frpc'], ['设置','settings'], ['关于','info'], ['隧道管理','proxylist']]) {
    await page.locator('.launcher-menu').getByText(label, { exact: true }).click();
    await page.waitForURL('**/#/' + path);
    assert.equal(await scene.count(), 1);
  }
  await page.locator('.tunnel-grid').waitFor();
});

test('a queued stop cannot kill a replacement quick-start process with the same tunnel ID', async t => {
  const page = await tunnels(t);
  await page.getByText('批量操作').click();
  await page.getByText(/全选当前结果/).click();
  await page.getByText('启动 (2)').click();
  await page.getByText('已启动 2 条').waitFor();
  await page.evaluate(() => { window.restartedId = '10'; });
  await page.getByText(/全选当前结果/).click();
  await page.getByText('停止 (2)').click();
  await page.getByText(/失败 1 条（#10/).waitFor();
  await page.locator('.tunnel-grid').getByText('快速启动', { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => started), ['10']);
});

test('quick start keeps long names and copyable addresses within a narrow window', async t => {
  const link = quickLink(71).replace('link71', '长名称'.repeat(12)).replace('host71', 'verylong'.repeat(8));
  const page = await launcher(t, { boot: false, route: 'proxylist', quickLinks: [link] });
  const row = page.locator('.external-row');
  await row.waitFor();
  for (const width of [320, 390, 640, 840, 1205]) {
    await page.setViewportSize({ width, height: 720 });
    assert.equal(await row.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    assert.equal(await page.locator('.app-page-scroll').evaluate(el => el.scrollWidth <= el.clientWidth), true);
  }
});

for (const [scenario, tray, offered, hidden] of [
  ['no tray', false, false, false],
  ['working tray', true, true, true],
  ['tray query fails', null, false, false],
  ['panel exits while dialog is open', [true, false], true, false],
]) {
  test('close dialog with ' + scenario, async t => {
    const page = await launcher(t, { boot: false, tray });
    await page.waitForFunction(() => calls.some(([cmd]) => cmd === 'take_startup_links'));
    await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:event|emit', {
      event: 'tauri://close-requested', payload: null,
    }));
    await page.getByText(offered ? '最小化到托盘' : '最小化到任务栏', { exact: true }).click();
    const actions = await page.evaluate(() => calls.map(([cmd]) => cmd)
      .filter(cmd => cmd === 'plugin:window|hide' || cmd === 'plugin:window|minimize'));
    assert.deepEqual(actions, [hidden ? 'plugin:window|hide' : 'plugin:window|minimize']);
  });
}

test('portable download opens the browser and never invokes an installer', async t => {
  const manual = { label: '下载便携版', url: 'https://example.org/OpenFrp-CPL_0.10.2_windows-x64-portable.exe' };
  const update = { title: '发现新版本', latest: '0.10.2', msg: '更新说明', manual };
  const page = await launcher(t, { boot: false, update });
  await page.locator('.n-notification').getByText(manual.label).click();
  await page.getByText('检查更新', { exact: true }).click();
  await page.locator('.n-dialog').getByText(manual.label).click();
  await page.waitForFunction(() => calls.filter(([cmd]) => cmd === 'plugin:opener|open_url').length === 2);
  const actions = await page.evaluate(() => calls.filter(([cmd]) =>
    cmd === 'download_and_install_update' || cmd === 'plugin:opener|open_url').map(([, args]) => args.url));
  assert.deepEqual(actions, [manual.url, manual.url]);
});

for (const android of [false, true]) {
  test(`${android ? 'Android' : 'desktop'} managed update still invokes the installer`, async t => {
    const update = { title: '发现新版本', latest: '0.10.2', msg: '更新说明' };
    const page = await launcher(t, { boot: false, android, update });
    await page.locator('.n-notification').getByText('立即更新').click();
    await page.waitForFunction(() => calls.some(([cmd]) => cmd === 'download_and_install_update'));
    assert.deepEqual(await page.evaluate(() => calls.find(([cmd]) =>
      cmd === 'download_and_install_update')[1]), { version: update.latest });
  });
}

test('a failed restore keeps the saved tunnel for the next boot', async t => {
  const page = await launcher(t, { exitImmediately: true });
  await page.getByText(/恢复隧道 #7 失败/).waitFor({ timeout: 3000 });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.tunnelStates)[7]), 'running');
});

test('pending quick links stop together without removing a saved account tunnel', async t => {
  const page = await launcher(t, {
    boot: false, signedIn: false, savedOwner: 42, route: 'proxylist', noReady: true,
    quickLinks: [quickLink(7), quickLink(72)],
  });
  const external = page.getByRole('region', { name: '外部快速启动隧道' });
  await external.getByText('启动中…').nth(1).waitFor();
  await external.getByText('全部停止').click();
  await external.waitFor({ state: 'detached', timeout: 3000 });
  assert.deepEqual(await page.evaluate(() => started), []);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.tunnelStates)), { 7: 'running' });
});

test('the switch can cancel a pending account tunnel and start it again', async t => {
  const page = await tunnels(t, { noReady: true });
  const toggle = page.getByLabel('启动或停止隧道 test7');
  await toggle.click();
  await page.waitForFunction(() => started.length === 1);
  await toggle.click();
  await page.waitForFunction(() => !started.length);
  await toggle.click();
  await page.waitForFunction(() => started.length === 1);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.tunnelStates)[7]), undefined);
});

test('refresh recovers failed local lookup and exit clears stale remote status', async t => {
  const page = await tunnels(t, { failLocal: true });
  await page.evaluate(() => {
    started.push('9');
    instances.set('9', { id: '9', instanceId: 'old9', external: false });
  });
  await page.getByLabel('刷新隧道列表').click();
  await page.getByText('本机运行中', { exact: true }).waitFor();
  await page.evaluate(async () => {
    window.serverOffline = true;
    started.splice(0, 1);
    instances.delete('9');
    await window.__TAURI_INTERNALS__.invoke('plugin:event|emit', {
      event: 'tunnels-stopped', payload: [{ tunnelId: '9', instanceId: 'old9', requested: false, external: false }],
    });
  });
  await page.locator('.tunnel-grid .n-card').filter({ hasText: 'test9' }).getByText('已停止', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.tunnelStates)[9]), 'running');
});

for (const [scenario, options, shouldPrompt] of [
  ['original account', { savedOwner: 42 }, true],
  ['different account', { savedOwner: 5 }, false],
  ['expired cached session', { signedIn: true, expireProfile: true }, true],
  ['restore turned off before login', { savedOwner: 42, disable: true }, false],
]) {
  test('Android boot restore after login with ' + scenario, async t => {
    const page = await launcher(t, { android: true, signedIn: false, ...options });
    if (options.disable) {
      await page.getByLabel('重启后首次打开时恢复隧道').click();
      await page.waitForFunction(() => calls.some(([cmd, args]) => cmd === 'toggle_auto_start' && !args.enable));
    }
    await page.getByText('开始远程登录', { exact: true }).click();
    await page.waitForFunction(() => !!logins.req1);
    await page.evaluate(() => logins.req1('fixture'));
    await page.waitForFunction(() => !!localStorage.authorization);
    const restore = page.getByText('恢复隧道', { exact: true });
    if (shouldPrompt) {
      await restore.waitFor();
      assert.deepEqual(await page.evaluate(() => started), []);
      await restore.click();
      await page.waitForFunction(() => started.length === 1);
      assert.deepEqual(await page.evaluate(() => started), ['7']);
    } else {
      await page.getByText('开始远程登录', { exact: true }).waitFor({ state: 'hidden' });
      assert.equal(await restore.count(), 0);
      assert.deepEqual(await page.evaluate(() => started), []);
    }
  });
}

for (const [localPort, port] of [[3007, 25565], [25565, 49157], [3007, 19132]]) {
  test('Android saves the local port on the first tap when changing to ' + port, async t => {
    const page = await tunnels(t, { android: true, localPort });
    await page.getByLabel('隧道操作 test7').click();
    await page.getByText('编辑', { exact: true }).click();
    const local = page.locator('.proxy-editor').getByPlaceholder('本地端口');
    await local.tap();
    await local.fill(String(port));
    await page.locator('.n-dialog').getByText('保存', { exact: true }).tap();
    await page.waitForFunction(() => calls.some(([cmd, a]) => cmd === 'proxy_api' && a.url === 'editProxy'));
    const body = await page.evaluate(() => calls.find(([cmd, a]) => cmd === 'proxy_api' && a.url === 'editProxy')[1].body);
    assert.equal(body.local_addr, '127.0.0.1');
    assert.equal(body.local_port, port);
    assert.equal(body.type, 'tcp');
  });
}

test('Android rejects fractional ports without rounding or saving them', async t => {
  const page = await tunnels(t, { android: true, localPort: 25565 });
  await page.getByLabel('隧道操作 test7').click();
  await page.getByText('编辑', { exact: true }).click();
  const editor = page.locator('.proxy-editor');
  await editor.getByPlaceholder('本地端口').fill('25565.5');
  await page.locator('.n-dialog').getByText('保存', { exact: true }).tap();
  await editor.getByText('请输入 1–65535 之间的本地端口').waitFor();
  assert.equal(await page.evaluate(() => calls.some(([cmd, a]) => cmd === 'proxy_api' && a.url === 'editProxy')), false);
});

test('after timeout only the active instance can confirm its connection', async t => {
  const page = await tunnels(t, { noReady: true });
  await page.clock.install();
  await page.getByLabel('启动或停止隧道 test7').click();
  await page.getByText('启动中…', { exact: true }).waitFor();
  await page.waitForFunction(() => started.length === 1);
  await page.clock.fastForward(25001);
  const pending = page.getByText('连接待确认', { exact: true });
  await pending.waitFor();
  const sendReady = stale => page.evaluate(stale => window.__TAURI_INTERNALS__.invoke('plugin:event|emit', {
    event: 'frpc-instance-log', payload: {
      tunnelId: '7', instanceId: stale ? 'old' : instances.get('7').instanceId, message: 'start proxy success',
    },
  }), stale);
  await sendReady(true);
  assert.equal(await pending.count(), 1);
  await sendReady(false);
  await page.getByText('本机运行中', { exact: true }).waitFor();
});

test('an empty cloud list keeps local controls separate from external quick starts', async t => {
  const page = await tunnels(t, { quickLinks: [quickLink(71), quickLink(72)] });
  await page.getByLabel('启动或停止隧道 test7').click();
  await page.getByText('本机运行中', { exact: true }).waitFor();
  await page.evaluate(() => { window.emptyList = true; });
  await page.getByLabel('刷新隧道列表').click();
  const local = page.getByRole('region', { name: '本机运行的其他隧道' });
  const external = page.getByRole('region', { name: '外部快速启动隧道' });
  await local.getByText('隧道 #7').waitFor();
  await external.getByText('全部停止').click();
  await external.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => started), ['7']);
  await local.getByRole('button', { name: '停止' }).click();
  await local.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => started), []);
});
