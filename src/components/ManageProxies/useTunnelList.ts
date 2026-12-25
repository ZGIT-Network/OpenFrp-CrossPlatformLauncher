import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue';
import { runningTunnels } from '@/services/tunnelRuntime';
import { isAndroid } from '@/utils/platform';
import { hostAndPort, nodePlainText, proxyRemoteAddress } from '@/utils/proxies';

export const states = {
  local: '本机运行中',
  remote: '其他设备在线',
  stopped: '已停止',
  disabled: '已禁用',
};
const stateOrder = Object.keys(states);
export const stateOptions = [
  { label: '全部状态', value: 'all' },
  ...Object.entries(states).map(([value, label]) => ({ value, label })),
];
export const sortOptions = [
  { label: '隧道 ID', value: 'id' },
  { label: '隧道名称', value: 'name' },
  { label: '节点 ID', value: 'node' },
  { label: '协议', value: 'protocol' },
  { label: '运行状态', value: 'state' },
];

export function tunnelState(proxy: Struct.UserProxy): keyof typeof states {
  if (runningTunnels.value.has(String(proxy.id))) return 'local';
  if (!proxy.status) return 'disabled';
  return proxy.online ? 'remote' : 'stopped';
}

const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

function makeRow(proxy: Struct.UserProxy) {
  const id = String(proxy.id);
  const local = hostAndPort(proxy.localIp, proxy.localPort);
  const remote = proxyRemoteAddress(proxy) || runningTunnels.value.get(id)?.remote || '';
  const node = nodePlainText(proxy.friendlyNode) || proxy.nodeHostname || '—';
  const protocol = proxy.proxyType.toLowerCase();
  const keywords = [id, proxy.proxyName, local, remote, proxy.remotePort, protocol, node, proxy.nid, proxy.nodeHostname]
    .join(' ').toLowerCase();
  return { id, proxy, local, remote, node, protocol, keywords };
}
export type Row = ReturnType<typeof makeRow>;

export function useTunnelList(proxies: Ref<Struct.UserProxy[]>) {
  const search = ref('');
  const protocol = ref('all');
  const state = ref('all');
  const sort = ref('id');
  const descending = ref(false);
  const rows = computed(() => proxies.value.map(makeRow));
  const protocolOptions = computed(() => [
    { label: '全部协议', value: 'all' },
    ...Array.from(new Set(rows.value.map(row => row.protocol))).sort()
      .map(value => ({ value, label: value.toUpperCase() })),
  ]);
  watch(protocolOptions, options => {
    if (!options.some(option => option.value === protocol.value)) protocol.value = 'all';
  });
  function clearFilters() {
    search.value = '';
    protocol.value = 'all';
    state.value = 'all';
  }
  const filtered = computed(() => {
    const query = search.value.trim().toLowerCase();
    const visible = rows.value.filter(row =>
      (protocol.value === 'all' || row.protocol === protocol.value)
      && (state.value === 'all' || tunnelState(row.proxy) === state.value)
      && row.keywords.includes(query)
    );
    function compare(a: Row, b: Row) {
      switch (sort.value) {
        case 'name': return collator.compare(a.proxy.proxyName, b.proxy.proxyName);
        case 'node': return a.proxy.nid - b.proxy.nid;
        case 'protocol': return collator.compare(a.protocol, b.protocol);
        case 'state': return stateOrder.indexOf(tunnelState(a.proxy)) - stateOrder.indexOf(tunnelState(b.proxy));
        default: return a.proxy.id - b.proxy.id;
      }
    }
    return visible.sort((a, b) => (descending.value ? compare(b, a) : compare(a, b)) || a.proxy.id - b.proxy.id);
  });

  const selected = ref(new Set<string>());
  const selectedRows = computed(() => filtered.value.filter(row => selected.value.has(row.id)));
  watch(filtered, visible => {
    const ids = new Set(visible.map(row => row.id));
    for (const id of selected.value) if (!ids.has(id)) selected.value.delete(id);
  });
  function selectAll(checked: boolean) {
    selected.value = new Set(checked ? filtered.value.map(row => row.id) : []);
  }
  function selectRow(id: string, checked: boolean) {
    if (checked) selected.value.add(id);
    else selected.value.delete(id);
  }

  // Measure the actual content area, including changes caused by the sidebar.
  const container = ref<HTMLElement>();
  const wide = ref(false);
  const preferTable = ref(localStorage.getItem('proxyListView') === 'table');
  const table = computed(() => wide.value && preferTable.value);
  let observer: ResizeObserver | undefined;
  onMounted(() => {
    if (isAndroid || !container.value || typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(([entry]) => { wide.value = entry.contentRect.width >= 760; });
    observer.observe(container.value);
  });
  onUnmounted(() => observer?.disconnect());
  watch(preferTable, value => localStorage.setItem('proxyListView', value ? 'table' : 'cards'));

  return {
    rows, filtered, search, protocol, protocolOptions, state, sort, descending, clearFilters,
    selected, selectedRows, selectAll, selectRow, container, wide, preferTable, table,
  };
}
