# OpenFrp Cross Platform Launcher

OpenFrp CPL 跨平台启动器

使用 rust + tauri2 + typescript 开发。

已配置 Github Action ，代码在 push 后会自动构建可执行文件。

## 安卓

安卓端支持账号登录、创建和管理隧道、启动和停止 Frpc、运行日志及节点连通性测试。默认使用 Argo 登录，也可以切换到 Natayark ID。安卓端请在系统浏览器中完成授权，再返回启动器查看登录结果。

锁屏或切到后台前，可在启动器的「设置 → 启动器设置」打开系统电池设置，把 OpenFrp 的电池使用设为「不受限制」或加入电池优化的例外列表。部分厂商还需在应用管理中允许后台活动。Android 13 及以上可在同一页申请通知权限，授权后可从常驻通知查看或停止隧道。参见 [Android 后台电量管理](https://developer.android.com/training/monitoring-device-state/doze-standby)。

构建 ARM64 调试包需要 Python 3、JDK 17 或 21、Android SDK Platform 34、NDK 28.2.13676358 和 Rust 的 Android 目标。先设置 `JAVA_HOME`、`ANDROID_HOME` 和 `NDK_HOME`。具体配置参见 [Tauri 安卓环境要求](https://v2.tauri.app/start/prerequisites/#android)。

```sh
npm ci
rustup target add aarch64-linux-android
npm run tauri -- android build --debug --apk --target aarch64
```

APK 生成在 `src-tauri/gen/android/app/build/outputs/apk/` 下。Gradle 从 OpenFrp 软件接口读取最新版本及官方镜像，默认选择 `frpc_android_arm64.tar.gz`。Android 限制从应用的可写目录执行下载的二进制文件，因此客户端通过更新 APK 升级 Frpc。参见 [Android 执行限制](https://developer.android.com/privacy-and-security/security-best-practices#native-code)。

- `OFCPL_ANDROID_FRPC_URL` 可指定备用压缩包。使用非 OpenFrp 镜像时需同时设置 `OFCPL_ANDROID_FRPC_SHA256`。
- `OFCPL_ANDROID_FRPC_FLAVOR=linux` 可选用静态 Linux ARM64 包。构建会拒绝依赖 Linux 动态加载器的文件，实际使用前应在 ARM64 设备上验证进程启动和 DNS。
- 本机离线构建可用 `OFCPL_ANDROID_FRPC_ARCHIVE` 指定本地归档。

GitHub 普通构建上传调试 APK。标签发布使用 `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS` 和 `ANDROID_KEY_PASSWORD` 签名，再使用现有 Tauri 签名密钥生成更新签名。所有安卓发布版本使用相同的 Android 签名密钥。客户端检查已发布版本的更新清单，验证 APK 后交由系统安装器确认。

# 开源协议

本项目以 **Apache-2.0 WITH Commons-Clause** 协议开源，携带附加条款。

### 允许

个人非商业使用

修改、分发（但必须保留许可证）

学术研究、非盈利项目

**禁止任何形式的商业使用**

# 贡献

欢迎各位大佬为本项目贡献代码，由于我个人代码能力有限，所以你会看到：

- ~~屎山代码~~
- ~~逆天函数~~
- ~~一个文件一千多行~~
- ~~忽略报错继续运行 (能跑就行)~~
- ~~警告一堆懒得管~~
- ~~被干掉的 ESLint(~~
- 重复函数
- 引入但未使用的变量或代码
- 我的一些奇怪小癖好（？

  还请各位大佬多多包涵！

# Tauri + Vue + TypeScript

This template should help get you started developing with Vue 3 and TypeScript in Vite. The template uses Vue 3 `<script setup>` SFCs, check out the [script setup docs](https://v3.vuejs.org/api/sfc-script-setup.html#sfc-script-setup) to learn more.

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)

## Type Support For `.vue` Imports in TS

Since TypeScript cannot handle type information for `.vue` imports, they are shimmed to be a generic Vue component type by default. In most cases this is fine if you don't really care about component prop types outside of templates. However, if you wish to get actual prop types in `.vue` imports (for example to get props validation when using manual `h(...)` calls), you can enable Volar's Take Over mode by following these steps:

1. Run `Extensions: Show Built-in Extensions` from VS Code's command palette, look for `TypeScript and JavaScript Language Features`, then right click and select `Disable (Workspace)`. By default, Take Over mode will enable itself if the default TypeScript extension is disabled.
2. Reload the VS Code window by running `Developer: Reload Window` from the command palette.

You can learn more about Take Over mode [here](https://github.com/johnsoncodehk/volar/discussions/471).
