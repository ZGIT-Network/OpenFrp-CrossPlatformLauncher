<script setup lang="ts">
import { computed, h, onMounted, onUnmounted, ref, watch } from 'vue';
import { useDialog, useMessage, useThemeVars } from 'naive-ui';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import {
  ArrowDownOutline, ArrowUpOutline, CopyOutline, Ellipse, GridOutline,
  ListOutline, RefreshOutline, SearchOutline, StopCircleOutline, TimeOutline,
} from '@vicons/ionicons5';
import copy from 'copy-to-clipboard';
import frpApiGetUserProxies from '@/requests/frpApi/frpApiGetUserProxies';
import frpApiRemoveProxy from '@/requests/frpApi/frpApiRemoveProxy';
import frpApiEditProxy from '@/requests/frpApi/frpApiEditProxy';
import frpApiForceOff from '@/requests/frpApi/frpApiForceOff';
import frpApiChangeProxy from '@/requests/frpApi/frpApiChangeProxy';
import Edit from '@/components/ManageProxies/Edit.vue';
import Infomation from '@/components/ManageProxies/Infomation.vue';
import GetConf from '@/components/ManageProxies/GetConf.vue';
import RowActions from './ManageProxies/RowActions.vue';
import { useTunnelList, type Row, sortOptions, stateOptions, states, tunnelState } from './ManageProxies/useTunnelList';
import { useSessionStore } from '@/stores/session';
import { errorMessage, getSessionVersion } from '@/utils/apiClient';
import { editorButtonProps } from '@/utils/proxies';
import { isAndroid } from '@/utils/platform';
import { notifySystem, useTunnelStartedNotice } from '@/services/tunnelNotifications';
import {
  canStop, isPending, isUnconfirmed, refreshRunningTunnels, rememberTunnel, runningTunnels,
  startManagedTunnel, stopManagedTunnel, stoppingTunnels,
} from '@/services/tunnelRuntime';

const theme = useThemeVars();
const message = useMessage();
const dialog = useDialog();
const showTunnelStarted = useTunnelStartedNotice();
const router = useRouter();
const session = useSessionStore();
const proxies = ref<Struct.UserProxy[]>([]);
const {
  rows, filtered, search, protocol, protocolOptions, state, sort, descending, clearFilters,
  selected, selectedRows, selectAll, selectRow, container, wide, preferTable, table,
} = useTunnelList(proxies);
const selecting = ref(false);
const batch = ref<{ done: number; total: number; cancelled: boolean }>();
const loading = ref(false);
const listError = ref('');
const modifying = ref(new Set<number>());
let requestId = 0;
let active = true;

// An account can expire or its cloud list can change while Frpc keeps running.
// Keep a local stop action without showing the previous account's name or address.
const unlisted = computed(() => {
  const ids = new Set(rows.value.map(row => row.id));
  return Array.from(runningTunnels.value.values())
    .filter(tunnel => !ids.has(tunnel.id))
    .sort((a, b) => a.startedAt - b.startedAt);
});
const external = computed(() => unlisted.value.filter(tunnel => tunnel.external));
const localOnly = computed(() => unlisted.value.filter(tunnel => !tunnel.external));

function transientStatus(id: string) {
  if (stoppingTunnels.has(id)) return '停止中…';
  if (isPending(id)) return '启动中…';
  if (isUnconfirmed(id)) return '连接待确认';
}

// Tick so 「已运行」 stays current; only while the list is visible.
const now = ref(Date.now());
let clockTimer: ReturnType<typeof setInterval> | undefined;
watch(() => runningTunnels.value.size, (count) => {
  if (clockTimer) clearInterval(clockTimer);
  now.value = Date.now();
  clockTimer = count ? setInterval(() => { now.value = Date.now(); }, 1000) : undefined;
}, { immediate: true });
onUnmounted(() => { if (clockTimer) clearInterval(clockTimer); });

function uptime(startedAt: number): string {
  if (!startedAt) return '';
  const seconds = Math.max(0, Math.floor(now.value / 1000 - startedAt));
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分 ${seconds % 60} 秒`;
  const hours = Math.floor(minutes / 60);
  return `${hours} 小时 ${minutes % 60} 分`;
}
function quickUptime(id: string) {
  const tunnel = runningTunnels.value.get(id);
  return tunnel?.external && tunnel.startedAt ? `已运行 ${uptime(tunnel.startedAt)}` : '';
}
const stoppingExternal = ref(false);
async function stopAllExternal() {
  if (stoppingExternal.value) return;
  const version = getSessionVersion();
  stoppingExternal.value = true;
  try {
    // A refresh may move a quick start into the account list while another stop is in flight.
    for (const tunnel of external.value) {
      if (!active || version !== getSessionVersion()) break;
      const current = external.value.find(item => item.id === tunnel.id);
      if (current && current.instanceId === tunnel.instanceId && canStop(tunnel.id)) await stop(tunnel.id);
    }
  } finally {
    stoppingExternal.value = false;
  }
}
const colors = { tcp: 'success', udp: 'warning', http: 'info', https: 'primary' } as const;
function typeColor(type: string) {
  return colors[type.toLowerCase() as keyof typeof colors] || 'default';
}

async function fetchList(force = false) {
  if (!session.signedIn || (!force && loading.value)) return;
  const id = ++requestId;
  loading.value = true;
  listError.value = '';
  try {
    const result = await frpApiGetUserProxies();
    if (id !== requestId || !active) return;
    if (!result.flag) throw new Error(result.msg);
    if (!Array.isArray(result.data?.list)) throw new Error('隧道列表格式异常');
    proxies.value = result.data.list;
  } catch (error) {
    if (id === requestId && active) listError.value = errorMessage(error, '获取隧道列表失败');
  } finally {
    if (id === requestId) loading.value = false;
  }
}
function refreshList(manual = false) {
  void refreshRunningTunnels().catch(error => {
    if (manual && active) message.error(`读取本机隧道失败：${errorMessage(error)}`);
  });
  void fetchList(manual);
}

// A previously local tunnel may still be marked online in the last cloud snapshot.
watch(runningTunnels, (current, previous) => {
  if (rows.value.some(({ id, proxy }) => proxy.online && previous.has(id) && !current.has(id))) {
    void fetchList(true);
  }
});

watch([() => session.signedIn, () => session.userInfo?.id], ([signedIn, owner], [wasSignedIn, oldOwner]) => {
  if (!signedIn || (oldOwner != null && owner !== oldOwner)) {
    requestId++;
    if (batch.value) batch.value.cancelled = true;
    selecting.value = false;
    selected.value.clear();
    clearFilters();
    proxies.value = [];
    loading.value = false;
    listError.value = '';
  }
  if (signedIn && (!wasSignedIn || oldOwner == null || owner !== oldOwner)) void fetchList();
}, { immediate: true });
onBeforeRouteLeave(() => {
  if (batch.value) batch.value.cancelled = true;
});
let refreshTimer: ReturnType<typeof setInterval> | undefined;
onMounted(() => { refreshTimer = setInterval(() => refreshList(), 45000); });
onUnmounted(() => {
  active = false;
  if (refreshTimer) clearInterval(refreshTimer);
});

function copyText(value: string) {
  if (value && copy(value)) message.success('已复制到剪贴板');
  else message.error('复制失败');
}
function disabledReason(row: Row): string {
  if (runningTunnels.value.has(row.id)) return '';
  if (!row.proxy.status) return '隧道已被禁用';
  if (row.proxy.online) return '隧道已在其它设备运行';
  if (!session.userInfo?.token) return '正在获取访问密钥，请稍后重试';
  return '';
}
async function stopLocal(id: string) {
  const version = getSessionVersion();
  await stopManagedTunnel(id);
  if (version !== getSessionVersion()) return;
  const current = proxies.value.find(proxy => String(proxy.id) === id);
  if (current) current.online = false;
}
async function stop(id: string) {
  if (!canStop(id)) return;
  const external = runningTunnels.value.get(id)?.external;
  try {
    await stopLocal(id);
    const title = `隧道 #${id} 已停止`;
    message.success(title);
    if (external) void notifySystem(title, '隧道已成功停止运行');
  } catch (error) {
    message.error(`停止隧道失败：${errorMessage(error)}`);
  }
}
async function startLocal(row: Row, account: Struct.UserInfo) {
  const version = getSessionVersion();
  const result = await startManagedTunnel({
    id: row.id, token: account.token, remote: row.remote, name: row.proxy.proxyName, external: false,
  });
  if ((result === 'ready' || result === 'running') && version === getSessionVersion() && session.userInfo?.id === account.id) {
    rememberTunnel(account.id, row.id);
  }
  return result;
}
async function toggle(row: Row) {
  if (batch.value) return;
  if (runningTunnels.value.has(row.id)) return stop(row.id);
  if (isPending(row.id)) return;
  const account = session.userInfo;
  if (!account?.token || disabledReason(row)) return;
  try {
    const result = await startLocal(row, account);
    if (result === 'ready' && session.userInfo?.id === account.id) {
      const title = `隧道 #${row.id} ${row.proxy.proxyName} 启动成功`;
      message.success(title);
      showTunnelStarted(title, row.remote, () => copyText(row.remote));
    } else if (result === 'running') {
      message.warning('Frpc 进程已启动，连接结果请查看日志');
    } else if (result === 'already-running') {
      message.info('隧道已在运行');
    }
  } catch (error) {
    message.error(`启动隧道失败：${errorMessage(error)}`);
  }
}

function statusLabel(row: Row) {
  return transientStatus(row.id) ?? states[tunnelState(row.proxy)];
}
function eligible(row: Row, action: 'start' | 'stop') {
  if (isPending(row.id) || modifying.value.has(row.proxy.id)) return false;
  if (action === 'stop') return runningTunnels.value.has(row.id);
  return !runningTunnels.value.has(row.id) && !disabledReason(row);
}
const startable = computed(() => selectedRows.value.filter(row => eligible(row, 'start')));
const stoppable = computed(() => selectedRows.value.filter(row => eligible(row, 'stop')));
const addresses = computed(() => selectedRows.value.map(row => row.remote.trim()).filter(Boolean).join('\n'));

async function runBatch(action: 'start' | 'stop') {
  if (batch.value) return;
  // Snapshot only visible, eligible IDs. Never toggle a tunnel that changed state while waiting.
  const targets = (action === 'start' ? startable : stoppable).value.map(({ id }) => ({
    id, instance: runningTunnels.value.get(id),
  }));
  if (!targets.length) return;
  const version = getSessionVersion();
  const owner = session.userInfo?.id;
  const sameSession = () => active && session.signedIn && getSessionVersion() === version && session.userInfo?.id === owner;
  batch.value = { done: 0, total: targets.length, cancelled: false };
  let success = 0;
  let unconfirmed = 0;
  const failed: string[] = [];
  try {
    for (const { id, instance } of targets) {
      if (batch.value.cancelled || !sameSession()) break;
      const row = rows.value.find(item => item.id === id);
      try {
        if (!row || !selected.value.has(id) || !eligible(row, action)) continue;
        if (action === 'start') {
          if (!session.userInfo?.token) continue;
          const result = await startLocal(row, session.userInfo);
          if (result === 'already-running' || result === 'cancelled') continue;
          if (result === 'running') {
            unconfirmed++;
            continue;
          }
        } else {
          const current = runningTunnels.value.get(id);
          if (!instance || current?.instanceId !== instance.instanceId) continue;
          await stopLocal(id);
        }
        success++;
      } catch (error) {
        failed.push(`#${id} ${errorMessage(error)}`);
      } finally {
        batch.value.done++;
      }
    }
    if (!sameSession()) return;
    const skipped = targets.length - success - unconfirmed - failed.length;
    const summary = [
      `已${action === 'start' ? '启动' : '停止'} ${success} 条`,
      unconfirmed && `${unconfirmed} 条连接待确认，请查看日志`,
      skipped && `跳过 ${skipped} 条`,
      failed.length && `失败 ${failed.length} 条（${failed[0]}）`,
    ].filter(Boolean).join('，');
    if (failed.length || skipped || unconfirmed) message.warning(summary);
    else message.success(summary);
    selected.value.clear();
  } finally {
    batch.value = undefined;
  }
}
async function mutate(id: number, task: () => Promise<{ flag: boolean; msg: string }>) {
  if (modifying.value.has(id)) return false;
  modifying.value.add(id);
  try {
    const result = await task();
    if (!result.flag) throw new Error(result.msg);
    message.success(result.msg || '操作成功');
    await Promise.all([fetchList(true), session.refreshProfile()]);
    return true;
  } catch (error) {
    message.error(errorMessage(error, '操作失败'));
    return false;
  } finally {
    modifying.value.delete(id);
  }
}

function editProxy(proxy: Struct.UserProxy) {
  const submit = ref(false);
  const window = dialog.info({
    title: `编辑隧道 ${proxy.proxyName}`,
    showIcon: false, maskClosable: false,
    style: { width: 'min(610px, calc(100vw - 32px))' },
    positiveText: '保存', negativeText: '取消',
    positiveButtonProps: editorButtonProps,
    negativeButtonProps: editorButtonProps,
    content: () => h(Edit, {
      isEditMode: true, editConfig: proxy, watchDog: submit.value,
      async fallback(valid, body) {
        try {
          if (valid && body && await mutate(proxy.id, () => frpApiEditProxy(body))) window.destroy();
        } finally {
          window.loading = false;
          submit.value = false;
        }
      },
    }),
    onPositiveClick: () => {
      if (!submit.value) {
        submit.value = true;
        window.loading = true;
      }
      return false;
    },
    onNegativeClick: () => !submit.value,
  });
}

function selectAction(key: string, row: Row) {
  const proxy = { ...row.proxy, online: row.proxy.online || runningTunnels.value.has(row.id), connectAddress: row.remote };
  if (key === 'refreshState') { refreshList(true); return; }
  if (key === 'stateChange') { void mutate(proxy.id, () => frpApiChangeProxy({ proxy_id: proxy.id, proxy_do: !proxy.status })); return; }
  if (key === 'editConf' && !proxy.online) { editProxy(proxy); return; }
  if (key === 'getInfo') {
    dialog.info({
      title: `隧道 ${proxy.proxyName} 的信息`, showIcon: false,
      content: () => h(Infomation, { proxy, copyFallback: copyText }),
    });
    return;
  }
  if (key === 'getConf') {
    let content = '';
    const window = dialog.info({
      title: `获取配置 · ${proxy.proxyName}`, showIcon: false, positiveText: '复制',
      positiveButtonProps: { disabled: true },
      content: () => h(GetConf, {
        proxy, token: session.userInfo?.token || '',
        fallback(value: string) { content = value; window.positiveButtonProps = { disabled: !value }; },
      }),
      onPositiveClick: () => { copyText(content); return false; },
    });
    return;
  }
  if (key === 'deleteProxy' && !proxy.online) {
    dialog.error({
      title: `移除隧道 ${proxy.proxyName}`, content: '确定要移除该隧道吗？',
      positiveText: '确认', negativeText: '取消',
      onPositiveClick: () => mutate(proxy.id, () => frpApiRemoveProxy({ proxy_id: proxy.id })),
    });
  } else if (key === 'forceOff' && proxy.online && !runningTunnels.value.has(row.id)) {
    dialog.warning({
      title: `强制下线隧道 ${proxy.proxyName}`, content: '确定要下线该隧道吗？部分节点无法远程下线。',
      positiveText: '下线隧道', negativeText: '取消',
      onPositiveClick: () => mutate(proxy.id, () => frpApiForceOff({ proxy_id: proxy.id })),
    });
  }
}
</script>

<template>
  <div ref="container" class="tunnel-page">
    <div class="tunnel-heading">
      <n-h2 style="margin: 0;">隧道管理</n-h2>
      <n-text v-if="session.userInfo" depth="3">已用 {{ session.userInfo.used }} / {{ session.userInfo.proxies }}</n-text>
      <div class="heading-actions">
        <n-button-group v-if="session.signedIn && wide">
          <n-button :type="!table ? 'primary' : 'default'" :secondary="!table" aria-label="卡片视图"
            :aria-pressed="!table" title="卡片视图" @click="preferTable = false">
            <template #icon><n-icon><GridOutline /></n-icon></template>
          </n-button>
          <n-button :type="table ? 'primary' : 'default'" :secondary="table" aria-label="表格视图"
            :aria-pressed="table" title="表格视图" @click="preferTable = true">
            <template #icon><n-icon><ListOutline /></n-icon></template>
          </n-button>
        </n-button-group>
        <n-button :loading="loading" aria-label="刷新隧道列表" title="刷新隧道列表" @click="refreshList(true)">
          <template #icon><n-icon><RefreshOutline /></n-icon></template>
        </n-button>
      </div>
    </div>

    <section v-if="localOnly.length" class="external-card" aria-label="本机运行的其他隧道">
      <n-text strong>本机运行的其他隧道</n-text>
      <div v-for="tunnel in localOnly" :key="tunnel.instanceId" class="external-row">
        <div class="external-title">
          <n-tag size="small" :type="transientStatus(tunnel.id) ? 'warning' : 'success'" :bordered="false">
            {{ transientStatus(tunnel.id) ?? '运行中' }}
          </n-tag>
          <n-text strong>隧道 #{{ tunnel.id }}</n-text>
        </div>
        <n-button size="small" type="error" secondary :loading="stoppingTunnels.has(tunnel.id)"
          :disabled="!canStop(tunnel.id)" @click="stop(tunnel.id)">
          <template #icon><n-icon :component="StopCircleOutline" /></template>
          停止
        </n-button>
      </div>
    </section>

    <section v-if="external.length" class="external-card" aria-label="外部快速启动隧道">
      <div v-if="external.length > 1" class="external-heading">
        <n-text strong>外部快速启动隧道</n-text>
        <n-button text type="error" :loading="stoppingExternal" :disabled="!!batch" @click="stopAllExternal">
          全部停止
        </n-button>
      </div>
      <div v-for="tunnel in external" :key="tunnel.instanceId" class="external-row">
        <div class="external-main">
          <div class="external-title">
            <n-tag :type="transientStatus(tunnel.id) ? 'warning' : 'success'" size="small" :bordered="false">{{ transientStatus(tunnel.id) ?? '运行中' }}</n-tag>
            <n-text strong>#{{ tunnel.id }}</n-text>
            <n-text v-if="tunnel.name" strong>{{ tunnel.name }}</n-text>
          </div>
          <div class="external-meta">
            <button v-if="tunnel.remote" type="button" class="tunnel-address external-attr" title="复制远程地址"
              @click="copyText(tunnel.remote)">
              <n-icon :component="CopyOutline" aria-hidden="true" /><span>{{ tunnel.remote }}</span>
            </button>
            <span v-if="tunnel.startedAt" class="external-attr">
              <n-icon :component="TimeOutline" aria-hidden="true" />已运行 {{ uptime(tunnel.startedAt) }}
            </span>
          </div>
        </div>
        <n-button size="small" type="error" secondary :loading="stoppingTunnels.has(tunnel.id)"
          :disabled="stoppingExternal || !canStop(tunnel.id)" @click="stop(tunnel.id)">
          <template #icon><n-icon :component="StopCircleOutline" /></template>
          停止
        </n-button>
      </div>
    </section>

    <n-card v-if="!session.signedIn">
      <n-empty description="登录后可管理账户下的隧道">
        <template #extra><n-button type="primary" @click="router.push('/settings')">立即登录</n-button></template>
      </n-empty>
    </n-card>
    <template v-else>
      <n-alert v-if="isAndroid" type="info">
        锁屏或切到后台时，请允许 OpenFrp 在后台运行，并将电池使用设为「不受限制」。
        <n-button text type="primary" @click="router.push({ path: '/settings', query: { section: 'background' } })">后台运行设置</n-button>
      </n-alert>
      <div class="tunnel-tools">
        <div class="tunnel-filters">
          <n-input v-model:value="search" placeholder="搜索名称、ID、节点、协议或地址" clearable class="tunnel-search"
            :input-props="{ 'aria-label': '搜索隧道' }" :disabled="!!batch">
            <template #prefix><n-icon><SearchOutline /></n-icon></template>
          </n-input>
          <n-select v-model:value="protocol" :options="protocolOptions" class="protocol-filter" aria-label="隧道协议" :disabled="!!batch" />
          <n-select v-model:value="state" :options="stateOptions" class="state-filter" aria-label="隧道状态" :disabled="!!batch" />
          <div class="sort-controls">
            <n-select v-model:value="sort" :options="sortOptions" aria-label="排序方式" :disabled="!!batch" />
            <n-button :aria-label="descending ? '切换升序' : '切换降序'" :title="descending ? '当前降序' : '当前升序'"
              :disabled="!!batch" @click="descending = !descending">
              <template #icon><n-icon><ArrowDownOutline v-if="descending" /><ArrowUpOutline v-else /></n-icon></template>
            </n-button>
          </div>
          <n-button :type="selecting ? 'primary' : 'default'" :disabled="!!batch" :aria-pressed="selecting"
            @click="selecting = !selecting; selected.clear()">{{ selecting ? '退出多选' : '批量操作' }}</n-button>
        </div>
        <div v-if="selecting" class="batch-bar">
          <template v-if="batch">
            <n-text role="status">已处理 {{ batch.done }} / {{ batch.total }}</n-text>
            <n-button size="small" :disabled="batch.cancelled" @click="batch.cancelled = true">
              {{ batch.cancelled ? '正在完成当前操作' : '取消剩余操作' }}
            </n-button>
          </template>
          <template v-else>
            <n-checkbox :checked="!!filtered.length && selectedRows.length === filtered.length"
              :indeterminate="selectedRows.length > 0 && selectedRows.length < filtered.length"
              :disabled="!filtered.length" @update:checked="selectAll">全选当前结果（{{ selectedRows.length }}/{{ filtered.length }}）</n-checkbox>
            <n-button size="small" type="primary" secondary :disabled="!startable.length" @click="runBatch('start')">
              启动 ({{ startable.length }})
            </n-button>
            <n-button size="small" type="error" secondary :disabled="!stoppable.length" @click="runBatch('stop')">
              停止 ({{ stoppable.length }})
            </n-button>
            <n-button size="small" :disabled="!addresses" @click="copyText(addresses)">复制地址</n-button>
          </template>
        </div>
      </div>

      <n-alert v-if="listError" type="warning" title="获取隧道列表失败">{{ listError }}</n-alert>
      <n-skeleton v-if="loading && !rows.length" :height="100" />
      <n-card v-else-if="!filtered.length && !listError">
        <n-empty :description="rows.length ? '没有符合条件的隧道' : '暂无隧道'">
          <template #extra>
            <n-button v-if="rows.length" @click="clearFilters">清除筛选</n-button>
            <n-button v-else type="primary" @click="router.push('/createproxy')">创建隧道</n-button>
          </template>
        </n-empty>
      </n-card>

      <n-table v-if="filtered.length && table" class="tunnel-table" size="small" :single-line="true">
        <thead>
          <tr>
            <th v-if="selecting" class="check-col" aria-label="选择"></th>
            <th>隧道</th><th>节点 / 协议</th><th>本地 / 远程地址</th><th class="state-col">状态</th><th class="action-col">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in filtered" :key="row.id" :class="{ chosen: selected.has(row.id) }">
            <td v-if="selecting">
              <n-checkbox :checked="selected.has(row.id)" :disabled="!!batch" :aria-label="'选择隧道 ' + row.id"
                @update:checked="selectRow(row.id, $event)" />
            </td>
            <td>
              <n-text strong>{{ row.proxy.proxyName }}</n-text>
              <div class="tunnel-title">
                <n-text depth="3">#{{ row.id }}</n-text>
                <n-tag v-if="runningTunnels.get(row.id)?.external" size="small" type="info">快速启动</n-tag>
              </div>
            </td>
            <td>
              <div>{{ row.node }}</div>
              <n-tag size="small" :type="typeColor(row.protocol)">{{ row.protocol.toUpperCase() }}</n-tag>
            </td>
            <td>
              <div>{{ row.local }}</div>
              <button v-if="row.remote" type="button" class="tunnel-address" title="复制远程地址"
                @click="copyText(row.remote)">{{ row.remote }}</button>
              <template v-else>—</template>
            </td>
            <td>
              <span class="state-label" :data-state="transientStatus(row.id) ? 'pending' : tunnelState(row.proxy)">
                <n-icon :component="Ellipse" :size="7" aria-hidden="true" />{{ statusLabel(row) }}
              </span>
              <div v-if="quickUptime(row.id)" class="quick-uptime">{{ quickUptime(row.id) }}</div>
            </td>
            <td>
              <RowActions :row="row" :busy="!!batch || modifying.has(row.proxy.id)" :disabled-reason="disabledReason(row)"
                @action="selectAction($event, row)" @toggle="toggle(row)" />
            </td>
          </tr>
        </tbody>
      </n-table>
      <div v-else-if="filtered.length" class="tunnel-grid">
        <n-card v-for="row in filtered" :key="row.id" size="small" :class="{ chosen: selected.has(row.id) }">
          <template #header>
            <div class="tunnel-title">
              <n-checkbox v-if="selecting" :checked="selected.has(row.id)" :disabled="!!batch" :aria-label="'选择隧道 ' + row.id"
                @update:checked="selectRow(row.id, $event)" />
              <span>{{ row.proxy.proxyName }}</span>
              <n-text depth="3" class="tunnel-id">#{{ row.id }}</n-text>
            </div>
          </template>
          <template #header-extra>
            <n-space :size="4">
              <n-tag v-if="runningTunnels.get(row.id)?.external" type="info" size="small">快速启动</n-tag>
              <n-tag :type="typeColor(row.protocol)" size="small">{{ row.protocol.toUpperCase() }}</n-tag>
            </n-space>
          </template>
          <dl class="tunnel-addresses">
            <dt>节点</dt><dd>{{ row.node }}</dd>
            <dt>本地地址</dt><dd>{{ row.local }}</dd>
            <dt>远程地址</dt>
            <dd>
              <button v-if="row.remote" type="button" class="tunnel-address" title="复制远程地址"
                @click="copyText(row.remote)">{{ row.remote }}</button>
              <template v-else>—</template>
            </dd>
          </dl>
          <template #footer>
            <div v-if="quickUptime(row.id)" class="quick-uptime">{{ quickUptime(row.id) }}</div>
            <n-space justify="space-between" align="center" :size="8">
              <span class="state-label" :data-state="transientStatus(row.id) ? 'pending' : tunnelState(row.proxy)">
                <n-icon :component="Ellipse" :size="7" aria-hidden="true" />{{ statusLabel(row) }}
              </span>
              <RowActions :row="row" :busy="!!batch || modifying.has(row.proxy.id)" :disabled-reason="disabledReason(row)"
                @action="selectAction($event, row)" @toggle="toggle(row)" />
            </n-space>
          </template>
        </n-card>
      </div>
    </template>
  </div>
</template>

<style scoped>
.tunnel-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  gap: 12px;
}
.tunnel-grid :deep(.n-card-header) { gap: 8px; }
.tunnel-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  container-type: inline-size;
}
.tunnel-heading, .heading-actions, .tunnel-title, .batch-bar, .sort-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tunnel-heading { flex-wrap: wrap; }
.heading-actions { margin-left: auto; }
.tunnel-title { flex-wrap: wrap; overflow-wrap: anywhere; }
.tunnel-id { font-size: 13px; font-weight: 400; }
.tunnel-filters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
  gap: 8px;
}
.tunnel-search { grid-column: 1 / -1; }
.batch-bar .n-checkbox { width: 100%; }
.sort-controls { gap: 4px; min-width: 0; }
.sort-controls .n-select { min-width: 0; }
.batch-bar { flex-wrap: wrap; padding-top: 12px; }
.tunnel-grid .chosen { border-color: var(--launcher-link); }
.tunnel-table { table-layout: fixed; overflow-wrap: anywhere; }
.tunnel-table .check-col { width: 42px; }
.tunnel-table .action-col { width: 100px; }
.tunnel-table .state-col { width: 120px; }
.tunnel-table .chosen td { background-color: var(--launcher-selection); }
.tunnel-table .tunnel-address { color: var(--launcher-link); }
.quick-uptime { font-size: 12px; opacity: .75; font-variant-numeric: tabular-nums; }
.state-label { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.state-label .n-icon { color: v-bind('theme.textColorDisabled'); }
.state-label[data-state="local"] .n-icon { color: v-bind('theme.successColor'); }
.state-label[data-state="remote"] .n-icon { color: v-bind('theme.infoColor'); }
.state-label[data-state="pending"] .n-icon, .state-label[data-state="disabled"] .n-icon { color: v-bind('theme.warningColor'); }
@container (min-width: 601px) {
  .tunnel-filters { grid-template-columns: 1fr 1fr minmax(160px, 1fr) auto; }
  .batch-bar .n-checkbox { width: auto; }
}
@container (min-width: 841px) {
  .tunnel-filters { grid-template-columns: minmax(0, 1fr) 118px 142px 166px auto; }
  .tunnel-search { grid-column: auto; }
}
.tunnel-addresses {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: baseline;
  gap: 4px 10px;
  margin: 0;
}
.tunnel-addresses dt { color: var(--n-text-color); opacity: 0.7; }
.tunnel-addresses dd { margin: 0; overflow-wrap: anywhere; }
.tunnel-address {
  max-width: 100%;
  padding: 0;
  border: 0;
  color: inherit;
  background: none;
  font: inherit;
  text-align: left;
  white-space: pre-line;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.tunnel-address:hover { text-decoration: underline; }

.external-card { display: grid; gap: 8px; }
.external-heading, .external-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.external-row {
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(128, 128, 128, .08);
  border: 1px solid rgba(128, 128, 128, .14);
}
.external-main { min-width: 0; display: grid; gap: 6px; }
.external-title, .external-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.external-meta {
  gap: 4px 14px;
  font-size: 12px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
  color: v-bind('theme.textColor2');
}
.external-attr { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.external-attr .n-icon { flex-shrink: 0; }
.external-row > .n-button { flex-shrink: 0; }
@container (max-width: 500px) {
  .external-row { align-items: flex-start; gap: 8px; }
  .external-meta { flex-direction: column; align-items: flex-start; }
}
@media (pointer: coarse) {
  .external-card .n-button, .external-attr.tunnel-address { min-height: 36px; }
}
</style>
