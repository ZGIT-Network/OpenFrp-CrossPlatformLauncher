<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NAutoComplete, NPopselect, useMessage } from 'naive-ui';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FunnelOutline, RefreshOutline } from '@vicons/ionicons5';
import frpApiGetNodeList from '@/requests/frpApi/frpApiGetNodeList';
import frpApiNewProxy from '@/requests/frpApi/frpApiNewProxy';
import { useSessionStore } from '@/stores/session';
import { errorMessage } from '@/utils/apiClient';
import { groupAllowsNode, editorButtonProps, nodePlainText, nodeTitle } from '@/utils/proxies';
import Edit from '../ManageProxies/Edit.vue';
import Card from './Card.vue';
import './style.less';

const router = useRouter();
const message = useMessage();
const session = useSessionStore();
const nodes = ref<Struct.Node[]>([]);
const loading = ref(false);
const failure = ref('');
const search = ref('');
const expanded = ref(['1']);
const filter = ref('all');
const showFull = ref(true);
const showRestricted = ref(true);
const selectedNode = ref<Struct.Node>();
const showEditor = ref(false);
const submitting = ref(false);
let requestId = 0;
let active = true;

const carriers = [
  { label: 'BGP 多线', value: 'bgp' },
  { label: '电信', value: '电信' },
  { label: '联通', value: '联通' },
  { label: '移动', value: '移动' },
];
const filterOptions = [
  { label: '全部', value: 'all' },
  { type: 'group', key: 'carrier', label: '运营商（中国大陆）', children: carriers },
  { type: 'group', key: 'protocol', label: '支持的协议', children: [
    { label: 'UDP', value: 'udp' },
    { label: 'HTTP(S)', value: 'web' },
  ] },
  { type: 'group', key: 'feature', label: '特性', children: [
    { label: '大带宽（≥ 50 Mbps）', value: 'bandwidth' },
    { label: '大水管（≥ 100 Mbps）', value: 'big' },
  ] },
];
const areas = [
  { id: 1, title: '中国大陆', note: '均需实名', tone: 'info' },
  { id: 2, title: '中国香港 / 中国台湾 / 中国澳门', note: '免备建站', tone: 'success' },
  { id: 3, title: '海外', note: '不建议中国大陆使用', tone: 'warning' },
] as const;

function restriction(node: Struct.Node) {
  const user = session.userInfo;
  if (node.allowCreateProxy === false) return '该节点已关闭隧道创建';
  if (node.status !== 200) return '节点暂不可用';
  if (node.fullyLoaded) return '节点已满载';
  if (!user) return '正在获取用户信息';
  if (user.monthlyPremiumTrafficLimit === -1 && node.allowNormalTraffic === false) return '该节点仅支持高级流量';
  if (!groupAllowsNode(user.group, node)) return '当前用户组无权限';
  if ((node.classify === 1 || node.needRealname) && !user.realname) return '待实名认证';
  if (!node.protocolSupport || !Object.values(node.protocolSupport).some(Boolean)) return '节点暂不支持可用协议';
  return '';
}
const searchable = computed(() => nodes.value.map(node => {
  const name = nodeTitle(node).toLowerCase();
  const text = [name, node.name, nodePlainText(node.style_comments ?? node.comments), node.comments].join(' ').toLowerCase();
  return { node, name, text };
}));
const filtered = computed(() => {
  const query = search.value.trim().toLowerCase();
  const account = session.userInfo;
  const carrier = carriers.find(item => item.value === filter.value);
  return searchable.value.filter(({ node, name, text }) => {
    if (!showFull.value && node.fullyLoaded) return false;
    if (!showRestricted.value && account && !groupAllowsNode(account.group, node)) return false;
    if (query.startsWith('#') ? !String(node.id).startsWith(query.slice(1))
      : !text.includes(query) && !String(node.id).includes(query)) return false;
    if (carrier) return node.classify === 1 && name.includes(carrier.value);
    switch (filter.value) {
      case 'udp': return node.protocolSupport?.udp;
      case 'web': return node.protocolSupport?.http || node.protocolSupport?.https;
      case 'bandwidth': return node.bandwidth >= 50;
      case 'big': return node.bandwidth >= 100;
      default: return true;
    }
  }).map(item => item.node);
});
const areasWithNodes = computed(() => {
  const groups = areas.map(area => ({
    ...area, nodes: filtered.value.filter(node => node.classify === area.id),
  }));
  const other = filtered.value.filter(node => !areas.some(area => area.id === node.classify));
  return other.length ? [...groups, { id: 0, title: '其他', note: '', tone: 'info' as const, nodes: other }] : groups;
});

const searchOptions = computed(() => areasWithNodes.value.filter(area => area.nodes.length).map(area => ({
  type: 'group' as const, key: String(area.id), label: area.title,
  children: area.nodes.map(node => ({
    value: String(node.id),
    label: ['#' + node.id, nodeTitle(node), node.fullyLoaded ? '（满载）' : '', nodePlainText(node.style_comments ?? node.comments)]
      .filter(Boolean).join(' '),
  })),
})));

function selectSearchResult(id: string) {
  const node = nodes.value.find(item => String(item.id) === id);
  if (node) selectNode(node);
}

watch([search, filter, areasWithNodes], () => {
  const matches = areasWithNodes.value.filter(area => area.nodes.length).map(area => String(area.id));
  expanded.value = search.value.trim() || filter.value !== 'all' ? matches : matches.slice(0, 1);
});

async function getNodeList() {
  if (loading.value || !session.signedIn) return;
  const id = ++requestId;
  loading.value = true;
  failure.value = '';
  try {
    const response = await frpApiGetNodeList();
    if (id !== requestId || !active) return;
    if (!response.flag) throw new Error(response.msg);
    if (!Array.isArray(response.data.list)) throw new Error('节点列表格式异常');
    nodes.value = response.data.list.filter((node: Struct.Node) => node.allowCreateProxy !== false);
  } catch (error) {
    if (id === requestId && active) failure.value = errorMessage(error, '获取节点列表失败');
  } finally {
    if (id === requestId) loading.value = false;
  }
}
watch(() => session.signedIn, (signedIn) => {
  if (signedIn) void getNodeList();
  else {
    requestId++;
    nodes.value = [];
    loading.value = false;
    showEditor.value = false;
  }
}, { immediate: true });
onUnmounted(() => { active = false; });

function selectNode(node: Struct.Node) {
  const reason = restriction(node);
  if (reason) {
    message.warning(reason);
    return;
  }
  selectedNode.value = node;
  showEditor.value = true;
}
async function save(valid: boolean, body?: Struct.EditOrNewUserProxy) {
  try {
    if (!valid || !body) return;
    const response = await frpApiNewProxy(body);
    if (!response.flag) throw new Error(response.msg);
    message.success(response.msg || '创建成功');
    showEditor.value = false;
    void session.refreshProfile();
    if (active) await router.push('/proxylist');
  } catch (error) {
    message.error(errorMessage(error, '创建隧道失败'));
  } finally {
    submitting.value = false;
  }
}
function openUsercenter() {
  void openUrl('https://console.openfrp.net/usercenter').catch(() => message.error('打开个人中心失败'));
}
</script>

<template>
  <div class="createchannel">
    <n-h2 style="margin-bottom: 3px;">创建隧道</n-h2>
    <n-card v-if="!session.signedIn">
      <n-empty description="登录后可创建隧道">
        <template #extra><n-button type="primary" @click="router.push('/settings')">立即登录</n-button></template>
      </n-empty>
    </n-card>
    <template v-else>
      <n-alert v-if="session.userInfo && !session.userInfo.realname" type="warning" title="中国大陆节点需要实名认证">
        <n-button text type="primary" @click="openUsercenter">前往个人中心实名认证</n-button>
      </n-alert>
      <n-alert v-else-if="!session.userInfo && session.profileError" type="warning" title="获取用户信息失败">
        <n-space align="center">
          {{ session.profileError }}
          <n-button size="small" :loading="session.loading" @click="session.refreshProfile">重试</n-button>
        </n-space>
      </n-alert>
      <div class="node-tools">
        <n-auto-complete :value="search" :options="searchOptions" clearable clear-after-select blur-after-select show-empty
          placeholder="搜索节点..." :input-props="{ 'aria-label': '搜索节点', autocomplete: 'off' }"
          :menu-props="{ style: 'min-width: min(300px, calc(100vw - 32px))' }"
          @update:value="search = $event ?? ''" @select="selectSearchResult" />
        <n-popselect v-model:value="filter" trigger="click" :options="filterOptions" :width="210" scrollable>
          <template #header>
            <n-space vertical :size="6">
              <n-checkbox v-model:checked="showFull">显示满载节点</n-checkbox>
              <n-checkbox v-model:checked="showRestricted">显示无权限节点</n-checkbox>
            </n-space>
          </template>
          <n-button secondary aria-label="筛选" :type="filter !== 'all' || !showFull || !showRestricted ? 'primary' : 'default'">
            <template #icon><n-icon :component="FunnelOutline" /></template>
            <span class="tool-label">筛选</span>
          </n-button>
        </n-popselect>
        <n-button secondary aria-label="刷新列表" :loading="loading" @click="getNodeList">
          <template #icon><n-icon :component="RefreshOutline" /></template>
          <span class="tool-label">刷新列表</span>
        </n-button>
      </div>
      <n-alert v-if="failure" type="error" title="获取节点列表失败">{{ failure }}</n-alert>
      <n-skeleton v-if="loading && !nodes.length" :height="120" />
      <n-card v-else-if="!filtered.length && !failure">
        <n-empty :description="nodes.length ? '没有符合条件的节点' : '暂无节点'" />
      </n-card>
      <n-collapse v-if="filtered.length" v-model:expanded-names="expanded">
        <n-collapse-item v-for="area in areasWithNodes" :key="area.id" :name="String(area.id)">
          <template #header>
            <div class="area-heading">
              <n-text>{{ area.title }}</n-text>
              <n-text v-if="area.id === 3" depth="3">{{ area.note }}</n-text>
              <n-gradient-text v-else-if="area.note" :type="area.tone">{{ area.note }}</n-gradient-text>
            </div>
          </template>
          <template #header-extra>
            <n-text depth="3">{{ area.nodes.filter(node => !restriction(node)).length }} 个可用</n-text>
          </template>
          <div v-if="area.nodes.length" class="node-grid">
            <Card v-for="node in area.nodes" :key="node.id" :node="node" :reason="restriction(node)" @select="selectNode" />
          </div>
          <n-empty v-else description="没有符合条件的节点" />
        </n-collapse-item>
      </n-collapse>
    </template>
  </div>
  <n-modal v-model:show="showEditor" preset="dialog" :show-icon="false" title="创建隧道" style="width: min(610px, calc(100vw - 32px));"
    :mask-closable="!submitting" :close-on-esc="!submitting" :closable="!submitting"
    :positive-button-props="{ loading: submitting, disabled: submitting, ...editorButtonProps }"
    :negative-button-props="{ disabled: submitting, ...editorButtonProps }" positive-text="创建" negative-text="取消"
    :on-positive-click="() => { submitting = true; return false }">
    <Edit v-if="showEditor && selectedNode" :key="selectedNode.id" :node-config="selectedNode" :watch-dog="submitting" :fallback="save" />
  </n-modal>
</template>
