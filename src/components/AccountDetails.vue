<script setup lang="ts">
import { formatBandwidth, formatTraffic } from '@/utils/accountFormat';

defineProps<{ user: Struct.UserInfo; showIdentity?: boolean }>();
</script>

<template>
  <dl class="account-details">
    <div v-if="showIdentity"><dt>主权限组</dt><dd>{{ user.friendlyGroup }}</dd></div>
    <div><dt>隧道数</dt><dd>{{ user.used }} / {{ user.proxies }}</dd></div>
    <div v-if="showIdentity"><dt>注册邮箱</dt><dd>{{ user.email }}</dd></div>
    <div><dt>带宽速率 (上 / 下)</dt><dd>{{ formatBandwidth(user.outLimit) }} / {{ formatBandwidth(user.inLimit) }}</dd></div>
    <div><dt>注册时间</dt><dd>{{ user.regTime }}</dd></div>
    <div><dt>剩余流量</dt><dd>{{ formatTraffic(user.traffic) }}</dd></div>
  </dl>
</template>

<style scoped>
.account-details {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 20px;
  margin: 0;
}
.account-details dt { font-weight: 500; }
.account-details dd { margin: 2px 0 0; overflow-wrap: anywhere; }
@media (max-width: 520px) {
  .account-details { grid-template-columns: 1fr; gap: 8px; }
  .account-details > div { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 12px; }
  .account-details dd { margin: 0; text-align: right; text-wrap: pretty; }
}
</style>
