<script setup lang="ts">
import Menu from './Menu.vue';
import { runningTunnels, pendingTunnels } from '@/services/tunnelRuntime';
import type { Row } from './useTunnelList';

defineProps<{ row: Row; busy: boolean; disabledReason: string }>();
const emit = defineEmits<{ action: [key: string]; toggle: [] }>();
</script>

<template>
  <n-space align="center" :wrap="false" :size="12">
    <Menu :proxy="row.proxy" :local-running="runningTunnels.has(row.id)"
      :busy="busy || pendingTunnels.has(row.id)" :fallback="key => emit('action', key)" />
    <n-switch :value="runningTunnels.has(row.id)" :loading="pendingTunnels.has(row.id)"
      :disabled="!!disabledReason || busy" :aria-label="'启动或停止隧道 ' + row.proxy.proxyName"
      :title="disabledReason || undefined" @update:value="emit('toggle')" />
  </n-space>
</template>
