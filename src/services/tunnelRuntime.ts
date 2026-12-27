import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { reactive, ref, shallowRef } from 'vue';
import { v4 as uuid } from 'uuid';
import { globalLogService } from '@/services/logService';

interface RunningTunnel {
  id: string;
  instanceId: string;
  external: boolean;
  name: string;
  remote: string;
  startedAt: number;
}

interface TunnelStart {
  id: string;
  external: boolean;
  name: string;
  token: string;
  remote: string;
}

export interface TunnelInstance {
  tunnelId: string;
  instanceId: string;
}

export interface StoppedTunnel extends TunnelInstance {
  requested: boolean;
  external: boolean;
}

export const runningTunnels = shallowRef(new Map<string, RunningTunnel>());
export const frpcDownloading = ref(false);
const starts = reactive(new Map<string, { instanceId: string; cancel: () => void }>());
export const stoppingTunnels = reactive(new Set<string>());
export function isPending(id: string) {
  return starts.has(id) || stoppingTunnels.has(id);
}

// A real process can be stopped even while Frpc is waiting for the node.
export function canStop(id: string) {
  const instance = runningTunnels.value.get(id);
  const start = starts.get(id);
  return !!instance && !stoppingTunnels.has(id) && (!start || start.instanceId === instance.instanceId);
}

const tunnelInstances = new Map<string, string>();
const unconfirmed = reactive(new Map<string, string>());

export function isUnconfirmed(id: string) {
  return unconfirmed.has(id) && unconfirmed.get(id) === runningTunnels.value.get(id)?.instanceId;
}

export function confirmLateStart({ tunnelId, instanceId, message }: TunnelInstance & { message: string }) {
  if (unconfirmed.get(tunnelId) === instanceId && isReadyLog(message)) unconfirmed.delete(tunnelId);
}

let refreshSequence = 0;

export async function refreshRunningTunnels() {
  const sequence = ++refreshSequence;
  const tunnels = await invoke<RunningTunnel[]>('list_frpc_instances');
  if (sequence === refreshSequence) {
    runningTunnels.value = new Map(tunnels.map(tunnel => [tunnel.id, tunnel]));
  }
}

function readStates(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem('tunnelStates') || '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(Object.entries(value).filter(([id, status]) => /^\d+$/.test(id) && status === 'running'));
    }
  } catch { /* 兼容损坏的旧设置 */ }
  return {};
}

export function getSavedTunnelIds(owner: number): string[] {
  const storedOwner = localStorage.getItem('tunnelStatesOwner');
  return storedOwner && storedOwner !== String(owner) ? [] : Object.keys(readStates());
}

export function rememberTunnel(owner: number, id: string) {
  if (!tunnelInstances.has(id)) return;
  const states = Object.fromEntries(getSavedTunnelIds(owner).map(id => [id, 'running']));
  states[id] = 'running';
  localStorage.setItem('tunnelStatesOwner', String(owner));
  localStorage.setItem('tunnelStates', JSON.stringify(states));
}

export function recordStoppedTunnels(instances: readonly StoppedTunnel[]) {
  const stopped: string[] = [];
  for (const { tunnelId, instanceId, requested, external } of instances) {
    const current = tunnelInstances.get(tunnelId) ?? runningTunnels.value.get(tunnelId)?.instanceId;
    if (current && current !== instanceId) continue;
    tunnelInstances.delete(tunnelId);
    unconfirmed.delete(tunnelId);
    if (requested && !external) stopped.push(tunnelId);
  }
  forgetTunnels(stopped);
}

function forgetTunnels(ids: readonly string[]) {
  const states = readStates();
  if (!ids.some(id => id in states)) return;
  ids.forEach(id => delete states[id]);
  localStorage.setItem('tunnelStates', JSON.stringify(states));
}

const isReadyLog = (line: string) => /\bstart proxy success\b|启动成功|success for proxy/i.test(line);

export async function startManagedTunnel(tunnel: TunnelStart): Promise<'ready' | 'running' | 'already-running' | 'cancelled'> {
  const { id, name, remote, token, external } = tunnel;
  if (isPending(id)) throw new Error('隧道正在处理中');
  const instanceId = uuid();
  let cancelled = false;
  type StartResult = 'ready' | 'exited' | 'timeout' | 'cancelled';
  let finish!: (status: StartResult) => void;
  const started = new Promise<StartResult>(resolve => { finish = resolve; });
  function cancel() {
    cancelled = true;
    finish('cancelled');
  }
  starts.set(id, { instanceId, cancel });
  const cleanup: (() => void)[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (await invoke<boolean>('check_frpc_status', { id })) {
      await refreshRunningTunnels();
      return 'already-running';
    }
    cleanup.push(await listen<TunnelInstance & { message: string }>('frpc-instance-log', ({ payload }) => {
      if (payload.tunnelId === id && payload.instanceId === instanceId && isReadyLog(payload.message)) finish('ready');
    }));
    cleanup.push(await listen<StoppedTunnel[]>('tunnels-stopped', ({ payload }) => {
      const stopped = payload.find(item => item.tunnelId === id && item.instanceId === instanceId);
      if (stopped?.requested) cancel();
      else if (stopped) finish('exited');
    }));
    globalLogService.appendSystemLog(`开始启动隧道 #${id} ${name}`);
    unconfirmed.delete(id);
    tunnelInstances.set(id, instanceId);
    try {
      await invoke('start_frpc_instance', { id, tunnelId: id, instanceId, name, remote, token, external });
    } catch (error) {
      if (tunnelInstances.get(id) === instanceId) tunnelInstances.delete(id);
      throw error;
    }
    void refreshRunningTunnels().catch(console.error);
    timer = setTimeout(() => finish('timeout'), 25000);
    const result = await started;
    if (result === 'cancelled') return result;
    if (result === 'timeout') unconfirmed.set(id, instanceId);
    const alive = result !== 'exited' && await invoke<boolean>('check_frpc_status', { id });
    if (cancelled || stoppingTunnels.has(id)) return 'cancelled';
    if (!alive || tunnelInstances.get(id) !== instanceId) {
      if (tunnelInstances.get(id) === instanceId) tunnelInstances.delete(id);
      unconfirmed.delete(id);
      throw new Error('Frpc 进程已退出，请查看运行日志');
    }
    return unconfirmed.get(id) === instanceId ? 'running' : 'ready';
  } finally {
    if (timer) clearTimeout(timer);
    cleanup.forEach(unlisten => unlisten());
    starts.delete(id);
    void refreshRunningTunnels().catch(console.error);
  }
}

export async function stopManagedTunnel(id: string) {
  const instance = runningTunnels.value.get(id);
  if (!instance || !canStop(id)) throw new Error('隧道状态已变化，请刷新后重试');
  const { instanceId, external } = instance;
  stoppingTunnels.add(id);
  try {
    await invoke('stop_frpc_instance', { id, instanceId });
    const start = starts.get(id);
    if (start?.instanceId === instanceId) start.cancel();
    // The IPC reply and the stop event may arrive in either order.
    recordStoppedTunnels([{ tunnelId: id, instanceId, external, requested: true }]);
    globalLogService.appendSystemLog(`已停止隧道 #${id}`);
  } finally {
    stoppingTunnels.delete(id);
    void refreshRunningTunnels().catch(console.error);
  }
}
