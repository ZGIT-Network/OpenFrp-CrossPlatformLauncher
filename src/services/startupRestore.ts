// 每次启动只恢复一次，用户关闭设置时也要停止等待中的恢复任务。
let cancelled = false;
export const startupRestoreCancelled = () => cancelled;

export function cancelStartupRestore() {
  cancelled = true;
}

const retryDelays = [3000, 8000, 15000, 30000];

export async function retryStartupRead<T>(
  read: () => Promise<T>,
  current: () => boolean,
): Promise<T | undefined> {
  for (let attempt = 0; current() && !cancelled; attempt++) {
    try {
      const result = await read();
      return current() && !cancelled ? result : undefined;
    } catch (error) {
      if (!current() || cancelled) return;
      if (attempt >= retryDelays.length) throw error;
      await new Promise(resolve => setTimeout(resolve, retryDelays[attempt]));
    }
  }
}

export function canRestore(proxy: Struct.UserProxy, ids: readonly string[]): boolean {
  return !cancelled && proxy.status === true && proxy.online === false && ids.includes(String(proxy.id));
}
