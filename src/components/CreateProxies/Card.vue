<script setup lang="ts">
import { computed } from 'vue';
import { AlertOutline, CheckmarkOutline, PersonCircleOutline, Warning } from '@vicons/ionicons5';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { nodePlainText, nodeTitle } from '@/utils/proxies';

const props = defineProps<{
  node: Struct.Node;
  reason?: string;
  compact?: boolean;
}>();
const emit = defineEmits<{ select: [node: Struct.Node] }>();
const statuses: Record<number, string> = { 401: '禁用', 500: '离线', 501: '维护', 503: '异常', 504: '超时' };
const groups = computed(() => props.node.group.split(';').map(group => group.trim()));
const description = computed(() => props.node.style_comments ?? props.node.comments ?? '');
const webLabel = computed(() => {
  const protocols = props.node.protocolSupport;
  return protocols?.http ? (protocols.https ? 'HTTP(S)' : 'HTTP') : protocols?.https ? 'HTTPS' : '';
});

function markup(value: string, inline = false) {
  const render = inline ? marked.parseInline : marked.parse;
  return DOMPurify.sanitize(render(value, { async: false }), {
    ALLOWED_TAGS: ['span', 'strong', 'em', 'b', 'i', 'u', 's', 'del', 'code', 'br', 'p', 'ul', 'ol', 'li'],
    ALLOWED_ATTR: [],
  });
}
const titleHtml = computed(() => markup(props.node.style_name ?? props.node.name, true));
const descriptionHtml = computed(() => markup(description.value));
function select() {
  if (!props.compact) emit('select', props.node);
}
function activate(event: KeyboardEvent) {
  if (props.compact) return;
  event.preventDefault();
  if (!event.repeat) select();
}
</script>

<template>
  <n-card
    :class="['node-card', { 'node-selector': !compact, 'node-disabled': reason, 'node-full': node.fullyLoaded }]"
    :role="compact ? undefined : 'button'" :tabindex="compact ? undefined : 0"
    :aria-disabled="compact ? undefined : !!reason" :aria-description="reason || undefined"
    header-style="padding: 14px 14px 0" content-style="padding: 4px 14px 8px" footer-style="padding: 0 14px 12px"
    @click="select" @keydown.enter="activate" @keydown.space="activate"
  >
    <template #header>
      <div class="node-heading" :title="'#' + node.id + ' ' + nodeTitle(node)">
        #{{ node.id }} <span v-html="titleHtml" />
      </div>
    </template>
    <template #header-extra>
      <div class="node-tags node-status">
        <n-tag v-if="!compact && !groups.includes('normal')" :bordered="false" size="small"
          :type="groups.includes('vip') ? 'warning' : 'error'">{{ groups.includes('vip') ? 'VIP' : 'SVIP' }}</n-tag>
        <n-tag v-if="node.fullyLoaded" round :bordered="false" type="error" size="small">
          <template #icon><n-icon :component="AlertOutline" /></template>满载
        </n-tag>
        <n-tag v-if="node.status !== 200" round :bordered="false" :type="node.status === 501 ? 'warning' : 'error'" size="small">
          <template #icon><n-icon :component="AlertOutline" /></template>{{ statuses[node.status] ?? '不可用' }}
        </n-tag>
      </div>
    </template>
    <div v-if="description" class="node-description" :title="nodePlainText(description)" v-html="descriptionHtml" />
    <n-text v-if="reason && !node.fullyLoaded && node.status === 200" type="warning" style="font-size: 12px;">{{ reason }}</n-text>
    <template #footer>
      <div class="node-tags">
        <n-tag size="small" round :bordered="false" type="success">
          {{ node.bandwidth === 1024 ? '1 Gbps' : node.bandwidth + ' Mbps' }}
          <template v-if="node.bandwidthMagnification != null && node.bandwidthMagnification !== 1"> × {{ node.bandwidthMagnification }}</template>
        </n-tag>
        <n-tag v-if="node.needRealname && node.classify !== 1" round :bordered="false" type="warning" size="small">
          <template #icon><n-icon :component="PersonCircleOutline" /></template>实名
        </n-tag>
        <n-tag v-if="node.protocolSupport?.udp" round :bordered="false" type="primary" size="small">
          <template #icon><n-icon :component="CheckmarkOutline" /></template>UDP
        </n-tag>
        <n-tag v-if="webLabel" round :bordered="false" type="info" size="small">
          <template #icon><n-icon :component="CheckmarkOutline" /></template>{{ webLabel }}
        </n-tag>
      </div>
      <div v-if="node.allowNormalTraffic || node.allowPremiumTraffic || node.hostnameExt" class="node-tags node-traffic">
        <span v-if="node.allowNormalTraffic && node.allowPremiumTraffic" class="traffic-pair" title="优先抵扣普通流量">
          <n-tag type="info" :bordered="false" size="small">普通 × {{ node.normalTrafficMultiplier ?? 1 }}</n-tag>
          <n-tag type="warning" :bordered="false" size="small">高级 × {{ node.premiumTrafficMultiplier ?? 1 }}</n-tag>
        </span>
        <n-tag v-else-if="node.allowNormalTraffic" type="info" :bordered="false" size="small">
          普通流量 × {{ node.normalTrafficMultiplier ?? 1 }}
        </n-tag>
        <n-tag v-else-if="node.allowPremiumTraffic" type="warning" :bordered="false" size="small">
          高级流量 × {{ node.premiumTrafficMultiplier ?? 1 }}
        </n-tag>
        <n-tag v-if="node.hostnameExt" round :bordered="false" type="warning" size="small">
          <template #icon><n-icon :component="Warning" /></template>扩展地址
        </n-tag>
      </div>
    </template>
  </n-card>
</template>

<style scoped>
.node-card { min-width: 0; overflow-wrap: anywhere; }
.node-card :deep(.n-card-header) { align-items: flex-start; gap: 6px; }
.node-card :deep(.n-card-header__main) { min-width: 0; }
.node-heading { font-size: 1.1rem; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.node-tags { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.node-status { justify-content: flex-end; }
.node-traffic { margin-top: 6px; }
.traffic-pair { display: inline-flex; flex-wrap: wrap; }
.node-description { font-size: 0.95em; line-height: 1.5; }
.node-description :deep(p) { margin: 0; }
.node-description :deep(ul), .node-description :deep(ol) { padding-left: 1.5em; margin: 0; }
.node-selector { min-height: 158px; cursor: pointer; }
.node-selector:focus-visible, .node-selector:not(.node-disabled):hover { outline: 1px solid var(--launcher-link); }
.node-selector :deep(.n-tag) { cursor: inherit; }
.node-disabled { cursor: not-allowed; }
.node-full { filter: grayscale(.8); }
</style>
