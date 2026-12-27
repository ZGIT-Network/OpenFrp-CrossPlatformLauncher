<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { isAndroid } from '@/utils/platform';
import { useMessage } from 'naive-ui';
import type { FormInst, FormItemInst, FormRules } from 'naive-ui';
import { CheckmarkOutline, HelpOutline, ShuffleOutline } from '@vicons/ionicons5';
import { errorMessage } from '@/utils/apiClient';
import NodeCard from '../CreateProxies/Card.vue';
import { normalizeDomains, tunnelDomains } from '@/utils/proxies';
import { parseAllowedPortRanges, randomAllowedPort } from '@/utils/portRanges';

const props = defineProps<{
  isEditMode?: boolean;
  editConfig?: Struct.UserProxy;
  nodeConfig?: Struct.Node;
  watchDog: boolean;
  fallback: (success: boolean, body?: Struct.EditOrNewUserProxy) => void;
}>();

const protocols = ['tcp', 'udp', 'http', 'https'] as const;
const initial = props.editConfig;
const message = useMessage();
const form = ref<FormInst | null>(null);
const data = ref({
  name: initial?.proxyName || '',
  local_addr: initial?.localIp || '127.0.0.1',
  local_port: initial?.localPort ?? null as number | null,
  remote_port: initial?.remotePort ?? null as number | null,
  domains: initial ? tunnelDomains(initial) : [] as string[],
  type: initial?.proxyType || protocols.find(type => props.nodeConfig?.protocolSupport?.[type]) || 'tcp',
  dataGzip: initial?.useCompression || false,
  dataEncrypt: initial?.useEncryption || false,
  autoTls: initial?.autoTls || 'false',
  forceHttps: initial?.forceHttps || false,
  proxyProtocolVersion: initial?.proxyProtocolVersion || false,
  custom: initial?.custom || '',
});
const typeOptions = computed(() => {
  if (props.isEditMode) return [{ value: data.value.type, label: data.value.type.toUpperCase() }];
  return protocols.map(type => ({
    value: type, label: type.toUpperCase(), disabled: !props.nodeConfig?.protocolSupport?.[type],
  }));
});
const web = computed(() => ['http', 'https'].includes(data.value.type));
const tlsOptions = [{ label: '关闭', value: 'false' }, { label: '开启', value: 'true' }];
const tlsOptionsWithSelected = computed(() =>
  tlsOptions.some(option => option.value === data.value.autoTls) ? tlsOptions
    : [...tlsOptions, { value: data.value.autoTls, label: data.value.autoTls }]
);
const ranges = computed(() => {
  const spec = props.nodeConfig?.allowPort;
  if (!spec) return null;
  try { return parseAllowedPortRanges(spec); }
  catch { return null; } // 自定义区间交给服务端校验
});
const portHint = computed(() => ranges.value?.map(({ start, end }) =>
  start === end ? String(start) : start + '–' + end).join('、'));

const domainInput = ref('');
const domainField = ref<FormItemInst>();
const scrollArea = ref<HTMLElement>();
function updateDomains(values: string[]) {
  data.value.domains = normalizeDomains(values);
  domainInput.value = '';
  if (data.value.domains.length) domainField.value?.restoreValidation();
}
function confirmDomainInput() {
  if (domainInput.value) updateDomains([...data.value.domains, domainInput.value]);
}
function pasteDomains(event: ClipboardEvent) {
  const input = event.target;
  const text = event.clipboardData?.getData('text/plain');
  if (!text || !/[,，\r\n]/.test(text) || !(input instanceof HTMLInputElement)) return;
  event.preventDefault();
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  updateDomains([...data.value.domains, input.value.slice(0, start) + text + input.value.slice(end)]);
  input.value = '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function parsePairs(text: string) {
  const pairs = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const separator = line.indexOf('=');
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (separator < 1 || !key || !value || /^[#;]/.test(key)) return null;
    pairs.push({ key, value });
  }
  return pairs;
}
const originalPairs = parsePairs(data.value.custom);
const pairs = ref(originalPairs ?? []);
const rawMode = ref(!originalPairs);
function syncCustom() {
  if (rawMode.value) return true;
  const rows = pairs.value.filter(row => row.key.trim() || row.value.trim());
  if (rows.some(row => !row.key.trim() || row.key.includes('=') || !row.value.trim())) {
    message.warning('请填写完整的键名称和键值，或删除这一项。');
    return false;
  }
  if (JSON.stringify(rows) !== JSON.stringify(parsePairs(data.value.custom))) {
    data.value.custom = rows.map(row => row.key.trim() + ' = ' + row.value.trim()).join('\n');
  }
  return true;
}
function toggleCustom() {
  if (rawMode.value) {
    const parsed = parsePairs(data.value.custom);
    if (!parsed) {
      message.warning('有些配置无法转成键值对，请继续使用文本编辑。');
      return;
    }
    pairs.value = parsed;
  } else if (!syncCustom()) return;
  rawMode.value = !rawMode.value;
}

const isPort = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 65535;

const rules: FormRules = {
  name: {
    required: !!initial, trigger: 'blur',
    validator: (_, value: string) => {
      if ((!initial && !value.trim()) || value === initial?.proxyName) return true;
      return /^[\w.-]{3,23}$/.test(value.trim()) || new Error('请输入 3–23 位字母、数字、下划线、点或连字符');
    },
  },
  local_addr: {
    required: true, trigger: 'blur',
    validator: (_, value: string) => {
      const host = value.trim();
      return (!!host && !/[\s/]/.test(host)) || new Error('请输入有效的本地地址');
    },
  },
  local_port: { required: true, trigger: 'blur', validator: (_, value) =>
    isPort(value) || new Error('请输入 1–65535 之间的本地端口') },
  remote_port: { trigger: 'blur', validator: (_, value: number | null) => {
    if (initial || value == null) return true;
    if (!isPort(value)) return new Error('请输入 1–65535 之间的远程端口');
    return !ranges.value || ranges.value.some(({ start, end }) => start <= value && value <= end)
      || new Error('该节点允许的端口范围为 ' + (portHint.value || props.nodeConfig?.allowPort));
  } },
  domains: { required: true, type: 'array', trigger: 'change', validator: () =>
    (data.value.domains.length > 0 && data.value.domains.every(domain => !/[\s/:?#]/.test(domain)))
      || new Error('请填写绑定域名，无需带协议和端口。') },
};

if (!initial) {
  watch(() => data.value.type, (type, previous) => {
    if (type === 'http' && (data.value.local_port === null || (previous === 'https' && data.value.local_port === 443))) {
      data.value.local_port = 80;
    } else if (type === 'https' && (data.value.local_port === null || (previous === 'http' && data.value.local_port === 80))) {
      data.value.local_port = 443;
    }
  }, { immediate: true });
}

function randomName() {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const suffix = Array.from({ length: 7 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  data.value.name = `CPL_${suffix}`;
}
function randomPort() {
  try {
    data.value.remote_port = randomAllowedPort(props.nodeConfig?.allowPort ?? '', [25565, 19132, 8233, 80, 443]);
    return true;
  } catch (error) {
    message.warning(errorMessage(error, '请手动填写远程端口'));
    return false;
  }
}

watch(() => props.watchDog, async (submit) => {
  if (!submit) return;
  if (!props.isEditMode && !props.nodeConfig?.protocolSupport?.[data.value.type as typeof protocols[number]]) {
    message.warning('请选择节点支持的隧道类型');
    props.fallback(false);
    return;
  }
  const currentForm = form.value;
  if (!currentForm) { props.fallback(false); return; }
  if (!initial && !data.value.name.trim()) randomName();
  if (web.value) confirmDomainInput();
  if ((!web.value && !initial && data.value.remote_port == null && !randomPort()) || !syncCustom()) {
    props.fallback(false);
    return;
  }
  try {
    await nextTick();
    await currentForm.validate();
  } catch {
    await nextTick();
    scrollArea.value?.querySelector('.n-form-item-feedback--error')?.closest('.n-form-item')?.scrollIntoView({ block: 'nearest' });
    props.fallback(false);
    return;
  }
  const { domains, remote_port, ...values } = data.value;
  const local = values.local_addr.trim();
  props.fallback(true, {
    ...values,
    proxy_id: initial?.id,
    node_id: initial?.nid ?? props.nodeConfig?.id ?? -1,
    name: values.name.trim(),
    local_addr: local.toLowerCase() === 'localhost' ? '127.0.0.1' : local.replace(/^\[(.*)\]$/, '$1'),
    ...(!web.value || initial ? { remote_port: remote_port ?? undefined } : {}),
    domain_bind: web.value ? domains : [],
    autoTls: ['tcp', 'https'].includes(values.type) || initial ? values.autoTls : 'false',
    forceHttps: (values.type === 'https' || !!initial) && values.forceHttps,
  });
});

interface LocalPort { port: number; pid?: number; process?: string }
const portDialog = ref(false);
const portLoading = ref(false);
const portError = ref('');
const ports = ref<(LocalPort & { type: 'TCP' | 'UDP' })[]>([]);
const portSearch = ref('');
const portFilter = ref<'all' | 'TCP' | 'UDP'>('all');
const hideSystemPorts = ref(true);
const selectedPort = ref<string>();
const systemProcess = /^(?:system|svchost|services|idle|init|systemd|launchd|spoolsv|lsass|kernel_task|kthreadd|kworker[^ ]*|cpuhp\/\d+)(?:\.exe)?$/i;
const visiblePorts = computed(() => {
  const query = portSearch.value.trim().toLowerCase();
  const seen = new Set<string>();
  return ports.value.flatMap(entry => {
    const { type, port, pid, process } = entry;
    if (portFilter.value !== 'all' && portFilter.value !== type) return [];
    if (hideSystemPorts.value && process && systemProcess.test(process)) return [];
    if (query && !`${port} ${pid ?? ''} ${process ?? ''} ${type}`.toLowerCase().includes(query)) return [];
    const key = `${type}-${port}-${pid ?? ''}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ ...entry, key }];
  }).sort((a, b) => a.port - b.port);
});
const portChoice = computed(() => visiblePorts.value.find(entry => entry.key === selectedPort.value));

async function loadPorts() {
  if (portLoading.value) return;
  portLoading.value = true;
  portError.value = '';
  selectedPort.value = undefined;
  try {
    const entries = await invoke<{ tcp: LocalPort[]; udp: LocalPort[] }>('get_local_ports');
    ports.value = [
      ...entries.tcp.map(entry => ({ ...entry, type: 'TCP' as const })),
      ...entries.udp.map(entry => ({ ...entry, type: 'UDP' as const })),
    ];
  } catch (error) {
    portError.value = errorMessage(error, '获取本地端口失败');
  } finally {
    portLoading.value = false;
  }
}
function openPortDialog() {
  portSearch.value = '';
  portFilter.value = data.value.type === 'udp' ? 'UDP' : 'TCP';
  portDialog.value = true;
  void loadPorts();
}
function selectPort() {
  if (!portChoice.value) return;
  data.value.local_port = portChoice.value.port;
  portDialog.value = false;
  message.success(`已选择本地端口: ${portChoice.value.port}`);
}
</script>

<template>
  <div class="proxy-editor">
    <div ref="scrollArea" class="proxy-editor-scroll">
      <n-form ref="form" :model="data" :rules="rules" :disabled="watchDog">
        <n-alert v-if="data.local_port === 25565 || data.local_port === 19132" :show-icon="false"
          title="对广大 Minecraft 玩家的温馨提示" type="warning" style="margin-bottom: 12px;">
          <div v-if="data.local_port === 25565">Java 版单人世界对局域网开放后，请以聊天栏本次显示的端口为准。</div>
          公开服务器时，请启用正版验证、登录插件或白名单，保护服务器与玩家账户。
        </n-alert>
        <NodeCard v-if="nodeConfig" :node="nodeConfig" compact style="margin-bottom: 14px;" />
        <div v-else-if="initial" class="selected-node">
          <n-text depth="3">节点</n-text>
          <n-text strong>#{{ initial.nid }} {{ initial.friendlyNode }}</n-text>
        </div>
        <div class="proxy-fields">
          <n-form-item path="name" label="隧道名称">
            <n-input v-model:value="data.name" show-count :maxlength="23" :placeholder="isEditMode ? '隧道名称' : '留空随机生成'">
              <template #suffix>
                <n-button text aria-label="随机隧道名" @click="randomName"><n-icon :component="ShuffleOutline" /></n-button>
              </template>
            </n-input>
          </n-form-item>
          <n-form-item label="隧道类型">
            <n-select v-model:value="data.type" :options="typeOptions" :disabled="isEditMode || watchDog" />
          </n-form-item>
          <n-form-item path="local_addr" label="本地地址">
            <n-input v-model:value="data.local_addr" placeholder="127.0.0.1">
              <template #suffix>
                <n-tooltip><template #trigger><n-icon :component="HelpOutline" /></template>映射本机服务时可填 127.0.0.1。</n-tooltip>
              </template>
            </n-input>
          </n-form-item>
          <n-form-item path="local_port" label="本地端口">
            <!-- 输入时更新端口，避免失焦时 Minecraft 提示改变弹窗高度，导致保存按钮移位。 -->
            <n-input-number v-model:value="data.local_port" :min="1" :max="65535" :input-props="{ inputmode: 'numeric' }" :show-button="false" placeholder="本地端口">
              <template v-if="!isAndroid" #suffix><n-button size="tiny" @click="openPortDialog">选择本地端口</n-button></template>
            </n-input-number>
          </n-form-item>
        </div>
        <n-form-item v-if="web" ref="domainField" class="domain-field" key="domains" path="domains" label="绑定域名">
          <n-select :value="data.domains" multiple clearable filterable tag :show="false" :show-arrow="false"
            :input-props="{ onPaste: pasteDomains }" placeholder="输入域名后按回车，可粘贴多个"
            @search="domainInput = $event" @update:value="updateDomains" @blur="confirmDomainInput" />
        </n-form-item>
        <n-form-item v-else key="remote" path="remote_port" label="远程端口">
          <n-input-number v-model:value="data.remote_port" :disabled="isEditMode || watchDog" :min="1" :max="65535"
            :precision="0" :show-button="false" placeholder="留空随机分配">
            <template v-if="!isEditMode" #suffix>
              <n-button text aria-label="随机远程端口" @click="randomPort"><n-icon :component="ShuffleOutline" /></n-button>
            </template>
          </n-input-number>
          <template v-if="portHint" #label>远程端口　<n-text depth="3">{{ portHint }}</n-text></template>
        </n-form-item>
        <n-collapse>
          <n-collapse-item title="高级设置">
            <n-text depth="3">如果您不知道这些功能是干什么的，请不要更改以下配置。</n-text>
            <div class="proxy-fields advanced-fields">
              <n-form-item label="数据加密"><n-switch v-model:value="data.dataEncrypt" aria-label="数据加密" /></n-form-item>
              <n-form-item label="数据压缩"><n-switch v-model:value="data.dataGzip" aria-label="数据压缩" /></n-form-item>
              <n-form-item v-if="data.type === 'tcp' || data.type === 'https'" label="自动 TLS">
                <n-select v-model:value="data.autoTls" :options="tlsOptionsWithSelected" filterable tag placeholder="选择或输入证书文件名" />
              </n-form-item>
              <n-form-item v-if="data.type === 'https'" label="强制 HTTPS"><n-switch v-model:value="data.forceHttps" aria-label="强制 HTTPS" /></n-form-item>
              <n-form-item label="Proxy Protocol V2"><n-switch v-model:value="data.proxyProtocolVersion" aria-label="Proxy Protocol V2" /></n-form-item>
            </div>
            <n-text v-if="data.type === 'udp'" depth="3">UDP 隧道的 Proxy Protocol V2 仅 OpenFrp 节点支持。</n-text>
            <div class="custom-title">
              <n-text strong>自定义配置</n-text>
              <n-button text type="primary" @click="toggleCustom">{{ rawMode ? '键值对编辑' : '文本编辑' }}</n-button>
            </div>
            <n-input v-if="rawMode" v-model:value="data.custom" :autosize="{ minRows: 4, maxRows: 12 }"
              type="textarea" placeholder="一行一项。错误的配置可能会导致隧道无法启动。" />
            <n-dynamic-input v-else v-model:value="pairs" preset="pair" key-placeholder="键名称" value-placeholder="键值"
              :on-create="() => ({ key: '', value: '' })" />
          </n-collapse-item>
        </n-collapse>
      </n-form>
    </div>
    <n-modal v-model:show="portDialog" title="选择本地端口" preset="dialog" class="port-dialog"
      style="width: min(720px, calc(100vw - 32px));">
      <n-space vertical>
        <n-space align="center" :size="8">
          <n-input v-model:value="portSearch" clearable placeholder="搜索端口、进程名或 PID" size="small" />
          <n-radio-group v-model:value="portFilter" size="small">
            <n-radio-button value="all">全部</n-radio-button>
            <n-radio-button value="TCP">TCP</n-radio-button>
            <n-radio-button value="UDP">UDP</n-radio-button>
          </n-radio-group>
          <n-switch v-model:value="hideSystemPorts" aria-label="隐藏系统服务" size="small">
            <template #checked>隐藏系统服务</template>
            <template #unchecked>显示全部端口</template>
          </n-switch>
        </n-space>
        <n-skeleton v-if="portLoading" :height="100" />
        <n-space v-else-if="portError" align="center">
          <n-text type="error">{{ portError }}</n-text>
          <n-button size="small" @click="loadPorts">重试</n-button>
        </n-space>
        <n-empty v-else-if="!visiblePorts.length" description="没有符合条件的监听端口" />
        <n-scrollbar v-else style="max-height: min(340px, 42vh);">
          <div class="port-grid">
            <button v-for="port in visiblePorts" :key="port.key" type="button" class="port-option"
              :aria-pressed="selectedPort === port.key" @click="selectedPort = port.key" @dblclick="selectPort">
              <n-space justify="space-between" :size="4">
                <strong class="port-option-number">
                  {{ port.port }}
                  <n-icon v-if="selectedPort === port.key" :component="CheckmarkOutline" class="port-option-check" aria-hidden="true" />
                </strong>
                <n-tag :type="port.type === 'TCP' ? 'success' : 'warning'" size="small">{{ port.type }}</n-tag>
              </n-space>
              <n-ellipsis>{{ port.process || '未知进程' }}</n-ellipsis>
              <n-text depth="3">PID {{ port.pid ?? '—' }}</n-text>
            </button>
          </div>
        </n-scrollbar>
      </n-space>
      <template #action>
        <n-button @click="portDialog = false">取消</n-button>
        <n-button type="primary" :disabled="!portChoice" @click="selectPort">确定</n-button>
      </template>
    </n-modal>
  </div>
</template>

<style scoped>
.proxy-editor-scroll {
  max-height: calc(100vh - 170px);
  max-height: min(680px, calc(100dvh - 170px - var(--safe-top, 0px) - var(--safe-bottom, 0px)));
  overflow: auto;
  overscroll-behavior: contain;
  padding: 2px 4px;
}
.advanced-fields.proxy-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
@media (max-width: 400px) {
  .advanced-fields.proxy-fields { column-gap: 8px; }
  .advanced-fields :deep(.n-form-item-label) { font-size: 13px; }
  .proxy-editor :deep(.n-dynamic-input-item) { flex-wrap: wrap; }
  .proxy-editor :deep(.n-dynamic-input-item__input) { flex-basis: 100%; }
}
.proxy-editor :deep(.n-input-number) { width: 100%; }
.selected-node, .custom-title { display: flex; gap: 8px; align-items: baseline; margin-bottom: 14px; overflow-wrap: anywhere; }
.selected-node { padding: 8px 12px; background: var(--launcher-surface); border-radius: 4px; }
.custom-title { justify-content: space-between; }
.advanced-fields { margin-top: 12px; }
.proxy-fields > * { min-width: 0; }
.proxy-editor :deep(.n-form-item-feedback-wrapper) { overflow-wrap: anywhere; }
.proxy-editor :deep(.n-dynamic-input-item__input) { min-width: 0; }
.proxy-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
  column-gap: 16px;
}
.port-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 140px), 1fr));
  gap: 8px;
  padding: 3px;
}
.port-option {
  min-width: 0;
  display: grid;
  gap: 4px;
  padding: 8px 10px;
  color: inherit;
  background: var(--launcher-surface);
  border: 1px solid transparent;
  border-radius: 5px;
  cursor: pointer;
  text-align: left;
}
.port-option:hover { border-color: var(--launcher-link); }
.port-option[aria-pressed="true"] {
  border-color: var(--launcher-link);
  background: var(--launcher-selection);
}
.port-option:focus-visible { outline: 2px solid var(--launcher-link); outline-offset: 1px; }
.port-option-number { display: inline-flex; align-items: center; gap: 5px; }
.port-option-check { color: var(--launcher-link); }
</style>
