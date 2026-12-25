<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref, watch } from 'vue';
import { dateZhCN, darkTheme, lightTheme, useOsTheme, zhCN } from 'naive-ui';
import type { GlobalThemeOverrides } from 'naive-ui';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useRoute } from 'vue-router';
import Header from './layouts/Header/index.vue';
import Sidebar from './layouts/Sidebar/index.vue';
import { globalLogService } from '@/services/logService';
import { recordStoppedTunnels, refreshRunningTunnels } from '@/services/tunnelRuntime';
import type { TunnelInstance } from '@/services/tunnelRuntime';
import { useSessionStore } from '@/stores/session';

const session = useSessionStore();
const isDev = import.meta.env.DEV;
const route = useRoute();
const pageScroll = ref<HTMLElement | null>(null);
watch(() => route.path, () => pageScroll.value?.scrollTo(0, 0));

const osTheme = useOsTheme();
const savedScheme = localStorage.getItem('colorScheme');
const selectedScheme = ref<'light' | 'dark' | null>(
  savedScheme === 'dark' || savedScheme === 'light' ? savedScheme : null
);
const colorScheme = computed(() => selectedScheme.value ?? (osTheme.value === 'dark' ? 'dark' : 'light'));
const toggleColorScheme = () => {
  selectedScheme.value = colorScheme.value === 'dark' ? 'light' : 'dark';
  localStorage.setItem('colorScheme', selectedScheme.value);
};
provide('darkMode', { colorScheme, toggleColorScheme });
watch(colorScheme, (scheme) => {
  document.documentElement.classList.toggle('actual-dark', scheme === 'dark');
  document.documentElement.classList.toggle('actual-light', scheme === 'light');
}, { immediate: true });
const theme = computed(() => colorScheme.value === 'dark' ? darkTheme : lightTheme);

const narrowWindow = window.matchMedia('(max-width: 900px)');
const compactWindow = window.matchMedia('(max-width: 700px), (pointer: coarse) and (max-height: 500px) and (max-width: 1000px)');
const collapsed = ref(narrowWindow.matches);
const compact = ref(compactWindow.matches);
const navigationOpen = ref(false);
const updateSidebar = (event: MediaQueryListEvent) => { collapsed.value = event.matches; };
const updateNavigation = (event: MediaQueryListEvent) => {
  compact.value = event.matches;
  navigationOpen.value = false;
};

function settingNumber(key: string, fallback: number, minimum: number) {
  const value = Number(localStorage.getItem(key) ?? fallback);
  return Number.isFinite(value) ? Math.max(minimum, Math.min(100, value)) : fallback;
}
const backgroundImage = ref(localStorage.getItem('backgroundImage') || '');
const backgroundBlur = ref(settingNumber('backgroundBlur', 40, 20));
const backgroundOpacity = ref(settingNumber('backgroundOpacity', 100, 0));
const setBackgroundImage = (url: string) => {
  if (url) localStorage.setItem('backgroundImage', url);
  else localStorage.removeItem('backgroundImage');
  backgroundImage.value = url;
};
const setBackgroundBlur = (value: number) => {
  backgroundBlur.value = value;
  localStorage.setItem('backgroundBlur', String(value));
};
const setBackgroundOpacity = (value: number) => {
  backgroundOpacity.value = value;
  localStorage.setItem('backgroundOpacity', String(value));
};
provide('backgroundImageControl', {
  backgroundImage, setBackgroundImage, backgroundBlur, setBackgroundBlur, backgroundOpacity, setBackgroundOpacity,
});
const backgroundStyle = computed(() => ({
  backgroundImage: `url(${JSON.stringify(backgroundImage.value)})`,
  filter: `blur(${backgroundBlur.value / 5}px)`,
  opacity: backgroundOpacity.value / 100,
}));

const currentVersion = ref('');
const themeOverrides = computed<GlobalThemeOverrides>(() => {
  const dark = colorScheme.value === 'dark';
  return {
    common: {
      primaryColor: dark ? '#72a0c9' : '#3974a7',
      primaryColorHover: dark ? '#529bdb' : '#2c6495',
      primaryColorPressed: '#0F6FB8',
      primaryColorSuppl: '#529bdb',
      borderRadius: '5px',
    },
    Layout: {
      headerBorderColor: dark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(0, 0, 0, 0.18)',
      siderBorderColor: dark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(0, 0, 0, 0.18)',
    },
    Menu: {
      borderRadius: '6px',
      itemColorHover: dark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(0, 0, 0, 0.05)',
      itemColorActive: 'var(--launcher-selection)',
      itemColorActiveCollapsed: 'var(--launcher-selection)',
      itemColorActiveHover: dark ? 'rgba(114, 160, 201, 0.24)' : 'rgba(57, 116, 167, 0.17)',
    },
  };
});

let disposed = false;
const cleanups: (() => void)[] = [];
const start = (registration: Promise<() => void>) => {
  void registration.then((unlisten) => {
    if (disposed) unlisten();
    else cleanups.push(unlisten);
  }).catch(console.error);
};

onMounted(() => {
  void session.refreshProfile();
  const timer = setInterval(() => void session.refreshProfile(), 10 * 60 * 1000);
  narrowWindow.addEventListener('change', updateSidebar);
  compactWindow.addEventListener('change', updateNavigation);
  window.addEventListener('pagehide', flushLogs);
  cleanups.push(() => {
    clearInterval(timer);
    narrowWindow.removeEventListener('change', updateSidebar);
    compactWindow.removeEventListener('change', updateNavigation);
    window.removeEventListener('pagehide', flushLogs);
  });
  start(globalLogService.attach());
  start(listen<TunnelInstance[]>('tunnels-stopped', ({ payload }) => {
    recordStoppedTunnels(payload);
    void refreshRunningTunnels().catch(console.error);
  }));
  void refreshRunningTunnels().catch(console.error);
  void invoke<string>('get_cpl_version').then(version => { currentVersion.value = version; }).catch(console.error);
});

function flushLogs() {
  globalLogService.flush();
}

watch(() => route.fullPath, () => { navigationOpen.value = false; });

onUnmounted(() => {
  disposed = true;
  cleanups.forEach(cleanup => cleanup());
});
</script>

<template>
  <n-watermark v-if="isDev" content="OFCPL 开发模式 | 开发中功能，不代表最终效果"
    cross fullscreen :font-size="16" :line-height="80" :width="600" :height="800"
    :x-offset="12" :y-offset="60" :rotate="-12" style="z-index: 99999; pointer-events: none" />
  <div v-if="backgroundImage" class="app-background" :style="backgroundStyle" aria-hidden="true" />
  <n-config-provider :theme-overrides="themeOverrides" :locale="zhCN" :date-locale="dateZhCN" :theme="theme">
    <n-global-style />
    <n-message-provider>
      <n-dialog-provider>
        <n-loading-bar-provider>
          <n-notification-provider>
            <div class="app-shell" :class="{ 'with-background': backgroundImage }">
              <n-layout-header bordered class="app-header">
                <Header :compact="compact" :navigation-open="navigationOpen" @open-navigation="navigationOpen = true" />
              </n-layout-header>
              <n-drawer v-if="compact" v-model:show="navigationOpen" placement="left"
                :theme-overrides="{ borderRadius: '6px', headerBorderBottom: 'none' }"
                width="min(280px, calc(100vw - 48px))" class="app-navigation-drawer" aria-label="导航">
                <n-drawer-content title="导航" closable :native-scrollbar="true" body-content-style="padding: 0 0 12px;">
                  <Sidebar drawer :collapsed="false" @navigate="navigationOpen = false" />
                </n-drawer-content>
              </n-drawer>
              <n-layout has-sider class="app-main" content-style="height: 100%; overflow: hidden;">
                <Sidebar v-if="!compact" v-model:collapsed="collapsed" />
                <main ref="pageScroll" class="app-page-scroll">
                  <div class="app-page">
                    <router-view v-slot="{ Component, route: currentRoute }">
                      <Transition name="page-switch" mode="out-in">
                        <div v-if="Component" :key="currentRoute.path">
                          <component :is="Component" />
                        </div>
                      </Transition>
                    </router-view>
                  </div>
                  <n-text v-if="currentVersion" tag="footer" depth="3" class="app-version">
                    OpenFrp<span class="version-brand"> Cross Platform Launcher</span> · Beta v{{ currentVersion }} 预览体验计划
                  </n-text>
                </main>
              </n-layout>
            </div>
          </n-notification-provider>
        </n-loading-bar-provider>
      </n-dialog-provider>
    </n-message-provider>
  </n-config-provider>
</template>

<style>
html, body, #app {
  margin: 0;
  width: 100%;
  height: 100%;
}
html {
  overflow: hidden;
  color-scheme: light;
  --launcher-base: #f7f7f7;
  --launcher-surface: rgba(255, 255, 255, 0.4);
  --launcher-main: rgba(255, 255, 255, 0.2);
  --launcher-link: #3974a7;
  --launcher-selection: rgba(57, 116, 167, 0.12);
  --safe-top: env(safe-area-inset-top, 0px);
  --safe-right: env(safe-area-inset-right, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);
  --safe-left: env(safe-area-inset-left, 0px);
}
html.actual-dark {
  color-scheme: dark;
  --launcher-base: #202020;
  --launcher-surface: rgba(30, 30, 30, 0.4);
  --launcher-main: rgba(30, 30, 30, 0.3);
  --launcher-link: #72a0c9;
  --launcher-selection: rgba(114, 160, 201, 0.16);
}
#app {
  position: relative;
  isolation: isolate;
  background-color: var(--launcher-base);
}
.app-background {
  position: absolute;
  inset: -20px;
  z-index: -1;
  background-position: center;
  background-size: cover;
  pointer-events: none;
}
.app-shell {
  height: 100vh;
  height: 100dvh;
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left);
}
.app-header.n-layout-header {
  height: 48px;
  flex-shrink: 0;
  padding: 0;
  background-color: var(--launcher-surface);
}
.app-main.n-layout {
  flex: 1;
  min-height: 0;
  background-color: var(--launcher-main);
}
.app-page-scroll {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: auto;
  overscroll-behavior: contain;
}
.app-page {
  flex: 1 0 auto;
  padding: 20px 24px 24px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.app-page h2:first-child {
  margin-top: 0;
}
@media (prefers-reduced-motion: no-preference) {
  .page-switch-enter-active { transition: opacity 160ms ease-out, transform 160ms ease-out; }
  .page-switch-leave-active { transition: opacity 90ms ease-in; }
  .page-switch-enter-from { opacity: 0; transform: translateY(4px); }
  .page-switch-leave-to { opacity: 0; }
}
.app-version {
  align-self: flex-end;
  text-align: right;
  font-size: 12px;
  padding: 0 24px 16px;
}
@media (max-width: 420px) {
  .version-brand { display: none; }
}
@media (pointer: coarse) {
  .app-page .n-button:not(.n-button--circle-type, .n-button--text-type, .n-button--tiny-type) {
    min-height: 40px;
  }
  .app-page .n-collapse-item__header-main { min-height: 40px; }
}
.n-card {
  background-color: var(--launcher-surface) !important;
}
.with-background .n-card {
  backdrop-filter: blur(8px);
}
.app-navigation-drawer .n-drawer-content {
  box-sizing: border-box;
  padding: var(--safe-top) 0 var(--safe-bottom) var(--safe-left);
}
.app-navigation-drawer .n-drawer-header__close { min-width: 40px; min-height: 40px; }
a { text-decoration: none; color: var(--launcher-link); }
a:hover { color: #529bdb; }
::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-thumb { background: rgba(0, 0, 0, 0.18); border-radius: 999px; }
::-webkit-scrollbar-thumb:hover { background: rgba(0, 0, 0, 0.32); }
.actual-dark ::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.22); }
.actual-dark ::-webkit-scrollbar-thumb:hover { background: rgba(255, 255, 255, 0.36); }

@media (max-width: 900px) {
  .app-page { padding: 16px; }
  .app-version { padding-inline: 16px; }
}
@media (max-width: 700px) {
  .app-page { padding: 12px; }
  .app-version { padding-inline: 12px; }
  .n-card {
    --n-padding-left: 14px !important;
    --n-padding-right: 14px !important;
  }
  .n-dialog, .n-card.n-modal {
    max-width: calc(100vw - 24px - var(--safe-left) - var(--safe-right));
    overflow-wrap: anywhere;
  }
  .n-dialog .n-dialog__action { flex-wrap: wrap; row-gap: 8px; }
  .n-notification-container .n-notification {
    max-width: calc(100vw - 32px - var(--safe-left) - var(--safe-right));
    overflow-wrap: anywhere;
  }
}
</style>
