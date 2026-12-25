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

function setup({ boot, signedIn, enabled, owner, offline, invalidLink, holdStart, failStart }) {
  const calls = window.calls = [];
  const logins = window.logins = {};
  const started = window.started = [];
  let requests = 0;
  if (signedIn) {
    localStorage.setItem('authorization', 'fixture');
    localStorage.setItem('tunnelStatesOwner', String(owner));
    localStorage.setItem('tunnelStates', '{"7":"running","8":"running","9":"running"}');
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
      case 'plugin:opener|open_url': throw new Error('No browser available');
      case 'argo_wait_authorization': return new Promise(resolve => { logins[args.requestUuid] = resolve; });
      case 'take_autostart_restore': return boot;
      case 'check_auto_start': case 'check_frpc': return true;
      case 'get_cpl_version': return '0.10.0';
      case 'get_frpc_file': return { installed: true, filename: 'fixture' };
      case 'get_frpc_cli_version': return 'fixture';
      case 'take_startup_links': return [];
      case 'list_frpc_instances': return started.map(id => ({ id, external: false }));
      case 'stop_frpc_instance':
        if (!started.includes(args.id)) throw new Error('Not running');
        started.splice(started.indexOf(args.id), 1);
        return;
      case 'check_frpc_status': return started.includes(args.id);
      case 'start_frpc_instance':
        if (args.id === failStart) throw new Error('fixture start error');
        if (args.id === holdStart) await new Promise(resolve => { window.resumeStart = resolve; });
        started.push(args.id);
        await window.__TAURI_INTERNALS__.invoke('plugin:event|emit', {
          event: 'frpc-instance-log', payload: { ...args, message: 'start proxy success' },
        });
        return;
      case 'proxy_api': {
        if (window.expireSession) return { headers: {}, status: 401, data: { flag: false, msg: '登录失效' } };
        if (args.url === offline) {
          offline = null;
          throw new Error('offline');
        }
        const list = [7, 8, 9, 10].map(id => ({
          id, status: id !== 8, online: id === 9, proxyName: 'test' + id,
          proxyType: id === 10 ? 'udp' : 'tcp', localIp: '127.0.0.1', localPort: 3000 + id, remotePort: 80,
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
    viewport: { width: 390, height: 844 },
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
