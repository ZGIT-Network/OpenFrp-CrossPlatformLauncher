<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useThemeVars } from 'naive-ui';
import type { LogEntry } from '@/services/logService';

const props = withDefaults(defineProps<{
  entries: LogEntry[];
  rows: number;
  autoScroll?: boolean;
}>(), { autoScroll: true });

const panel = ref<HTMLElement>();
const theme = useThemeVars();
const lines = computed(() => props.entries.map(({ text, level }) => {
  const match = /^(\[[^\]]+\]) (\[(?:系统|隧道 [^\]]+)\]) (.*)$/s.exec(text);
  const body = match?.[3] ?? text;
  const tone = level ?? (
    /\[(E|ERROR|F|FATAL)\]|\b(error|fatal|failed|failure|panic)\b|失败|错误|异常|无法执行/i.test(body) ? 'error'
    : /\[(W|WARN|WARNING)\]|\bwarn(ing)?\b|警告|未找到|超时|已断开|不存在/i.test(body) ? 'warning'
    : /\bsuccess(ful(ly)?)?\b|成功|完成|已经是最新|已启动|本地 Frpc 版本/i.test(body) ? 'success'
    : /\[(D|T|DEBUG|TRACE)\]/i.test(body) ? 'debug'
    : 'info'
  );
  return { time: match?.[1], source: match?.[2], body, tone };
}));

function scrollToEnd() {
  if (panel.value && props.autoScroll) panel.value.scrollTop = panel.value.scrollHeight;
}
onMounted(scrollToEnd);
watch([lines, () => props.autoScroll, () => props.rows], scrollToEnd, { flush: 'post' });
</script>

<template>
  <div ref="panel" class="colored-log" :style="{ height: rows * 19 + 'px' }" role="log"
    aria-label="运行日志" tabindex="0">
    <div v-for="(line, i) in lines" :key="i" v-memo="[entries[i]]" class="log-line" :class="line.tone">
      <template v-if="line.time">
        <span class="time">{{ line.time + ' ' }}</span><span class="source">{{ line.source + ' ' }}</span>
      </template>{{ line.body }}
    </div>
  </div>
</template>

<style scoped>
.colored-log {
  overflow: auto;
  font-family: v-bind('theme.fontFamilyMono');
  font-size: 14px;
  line-height: 19px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
  scrollbar-width: thin;
  scrollbar-color: rgba(128, 128, 128, 0.35) transparent;
}
.colored-log::-webkit-scrollbar { width: 6px; height: 6px; }
.colored-log::-webkit-scrollbar-track { background: transparent; }
.colored-log::-webkit-scrollbar-thumb { background: rgba(128, 128, 128, 0.35); }
.log-line { min-height: 19px; }
.time, .debug { color: v-bind('theme.textColor3'); }
.source { color: v-bind('theme.primaryColor'); }
.error { color: v-bind('theme.errorColor'); }
.warning { color: v-bind('theme.warningColor'); }
.success { color: v-bind('theme.successColor'); }
</style>
