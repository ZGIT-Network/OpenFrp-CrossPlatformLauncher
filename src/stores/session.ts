import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import {
  type Credential, currentCredential, forgetWebSession, callApi, errorMessage, getSessionVersion, requestApi, setAuthorization,
} from '@/utils/apiClient';

interface UserResponse {
  data?: Struct.UserInfo;
  flag: boolean;
  msg?: string;
}

export const useSessionStore = defineStore('session', () => {
  const userInfo = ref<Struct.UserInfo>();
  const loading = ref(false);
  const profileError = ref('');
  const signedIn = computed(() => !!currentCredential.value);
  let pending: Promise<void> | undefined;

  watch(signedIn, (active) => {
    if (!active) {
      userInfo.value = undefined;
      profileError.value = '';
      loading.value = false;
      pending = undefined;
    }
  }, { flush: 'sync' });

  function refreshProfile(): Promise<void> {
    if (!signedIn.value) return Promise.resolve();
    if (pending) return pending;
    const version = getSessionVersion();
    loading.value = true;
    profileError.value = '';
    pending = callApi<UserResponse>('getUserInfo', { method: 'POST', body: {} })
      .then((result) => {
        if (version !== getSessionVersion()) return;
        if (!result.flag || !result.data) throw new Error(result.msg || '获取用户信息失败');
        userInfo.value = result.data;
      })
      .catch((error) => {
        if (version === getSessionVersion()) profileError.value = errorMessage(error);
      })
      .finally(() => {
        if (version === getSessionVersion()) {
          loading.value = false;
          pending = undefined;
        }
      });
    return pending;
  }

  async function signIn(value: Credential, isCurrent = () => true) {
    const version = getSessionVersion();
    const credential = typeof value === 'string' ? value.trim() : value;
    if (!credential) throw new Error('请输入 Authorization');
    const result = await requestApi<UserResponse>('getUserInfo', credential, { method: 'POST', body: {} });
    if (!result.data.flag || !result.data.data || !(result.data.data.id > 0)) {
      throw new Error(result.data.msg || '登录失败，未获取到有效的用户信息');
    }
    if (version !== getSessionVersion() || !isCurrent()) {
      throw new Error('本次登录已取消');
    }
    setAuthorization(typeof credential === 'string' ? result.headers.authorization?.trim() || credential : credential);
    userInfo.value = result.data.data;
    loading.value = false;
    pending = undefined;
    profileError.value = '';
  }

  async function signOut() {
    const credential = currentCredential.value;
    setAuthorization('');
    if (!credential) return;
    try {
      const response = await requestApi<{ flag: boolean; msg?: string }>(
        'logout', credential, { method: 'POST', body: {} }
      );
      if (!response.data.flag && response.status !== 401) {
        throw new Error(response.data.msg || '服务端退出登录失败');
      }
    } finally {
      forgetWebSession(credential);
    }
  }

  return { userInfo, signedIn, loading, profileError, refreshProfile, signIn, signOut };
});
