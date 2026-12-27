# OpenFrp Cross Platform Launcher

OpenFrp CPL 跨平台启动器

使用 rust + tauri2 + typescript 开发。

## CI 与发布

- 推送到 `main` 或提交 PR 时，CI 检查项目版本、发布文件、前端构建、浏览器回归测试和 Rust 测试，并构建 Android ARM64 调试包。
- 推送到 `stable` 或在分支上手动运行 Release 时，构建所有平台的预览包，仅上传到 Actions。预览构建不使用正式签名，不生成自动更新清单。
- 推送 `v<版本>` 标签，或在该标签上重新运行 Release 时，版本必须与 `package.json`、`src-tauri/Cargo.toml` 和 `src-tauri/tauri.conf.json` 一致，且 `CHANGELOG.md` 里必须有对应的版本说明。全部检查、构建和签名校验通过后，统一创建或更新 GitHub Release 草稿。核对文件后再手动发布。流程会拒绝覆盖已发布版本。

如果 Release 只有一项任务因 GitHub 托管运行器分配失败而未启动，`Retry Release runner` 会自动重试该任务和依赖它的后续任务。每次运行最多尝试 3 次（含首次和手动重试）。macOS 任务按运行次数依次选择 `macos-26`、`macos-26-intel` 和 `xcode-27`，均构建 Universal 通用版。主动取消、编译、测试或签名失败不会触发重试。对已有失败记录，可在 `main` 上手动运行此工作流，填写原 Release 的运行 ID，同样受上述条件限制。

### Release 文件名

文件名以 `OpenFrp-CPL_<版本>_` 开头，版本不带 `v`。例如 `OpenFrp-CPL_0.10.1_windows-x64-setup.exe`。下表列出前缀之后的部分。

| 平台 | 文件名后半部分 |
| --- | --- |
| Windows x64 和 ARM64 | `windows-<架构>-setup.exe`、`windows-<架构>.msi`、`windows-<架构>-portable.exe`，架构为 `x64` 或 `arm64` |
| Linux x64 | `linux-x64.AppImage`、`linux-x64.deb`、`linux-x64.rpm` |
| macOS 通用版 | `macos-universal.dmg`（安装包）、`macos-universal.app.tar.gz`（自动更新） |
| Android ARM64 | `android-arm64.apk`，调试包为 `android-arm64-debug.apk` |

自动更新包保留同名 `.sig`。发布任务用启动器内置公钥验证签名，生成相同的 `latest.json`、`update.json` 和单独的校验文件 `SHA256SUMS`，上传后核对 GitHub 返回的摘要。镜像需保留文件名和 `v<版本>/` 目录。默认镜像根地址为 `https://staticassets.naids.com/ofcpl`，可通过仓库变量 `OFCPL_MIRROR_BASE` 指定 HTTPS 地址。

在仓库根目录用 Python 3.11 或以上执行 `python scripts/release.py check` 和 `python -m unittest discover -s tests -p 'test_*.py'`，可在本地检查版本和打包逻辑。

### 桌面端更新与安装

- Windows 安装版根据当前程序所在目录和安装记录选择对应的 MSI 或 NSIS 更新包。便携版提示下载同架构的单文件，退出后手动替换原文件即可。
- Linux 的 DEB 和 AppImage 分别使用对应格式的更新包。RPM 需要手动下载安装。无法确认安装方式时，会引导前往下载页。
- 从 0.10.1 及更早版本升级时，旧客户端仍可能选错更新包。遇到此问题请手动下载与当前安装方式一致的新版本。
- Linux 的 DEB 包推荐安装 AppIndicator 运行库，RPM 包仍依赖该库。系统缺少该库或桌面没有可用托盘时，关闭窗口可以选择最小化到任务栏。

## 隧道管理

- 可以按名称、隧道 ID、节点名称或 ID、协议、地址和端口搜索，再按协议和状态筛选。排序支持隧道 ID、名称、节点 ID、协议和运行状态，点击箭头切换升降序。
- 桌面端右上角可以切换卡片和表格。启动器会记住选择，窗口变窄时自动使用卡片，恢复宽度后切回原视图。Android 始终使用卡片。
- 点击「批量操作」可勾选隧道或全选当前结果，复制地址时每行一个。筛选后隐藏的隧道会取消勾选。启动和停止按钮显示可操作的条数，批量停止只影响本机。执行期间可取消剩余任务，当前操作会继续完成。

## 开机自启动与隧道恢复

- Windows、macOS 和 Linux 用户可以在「设置 → 启动器设置」开启「开机自启动」，并单独选择是否恢复隧道。移动程序位置后，或旧版在带空格的安装路径下无法自启动时，请关闭再打开自启动开关，重新写入启动项。手动打开桌面启动器不会触发恢复。
- Android 用户可以在同一页开启「重启后首次打开时恢复隧道」，默认关闭。允许通知后，系统开机广播会触发一条提醒。点击提醒或手动打开应用即可尝试恢复。系统禁止通知或厂商限制开机广播时，仍可手动打开。应用不会在重启后自行弹出界面或静默运行 Frpc。
- 安卓端重启后首次打开时若未登录，重新登录原账号后可确认恢复。主动停止隧道会从恢复列表中移除该隧道，Frpc 意外退出会保留记录。
- 恢复需要登录仍然有效且 Frpc 可用。启动器会核对当前账号的隧道列表，跳过已禁用或已在线的隧道。快速启动链接不会写入恢复列表。开机时网络不可用，读取账户和隧道列表会分别最多重试 4 次。退出登录或关闭恢复开关可取消后续尝试。

## 安卓

安卓端支持账号登录、创建和管理隧道、启动和停止 Frpc、运行日志及节点连通性测试。默认使用 Argo 登录，也可以切换到 Natayark ID。安卓端请在系统浏览器中完成授权，再返回启动器查看登录结果。Argo 授权链接有效期为 5 分钟，浏览器打开失败时可重新打开或复制链接，无需重复申请。请勿将授权链接分享给他人。

在同一台安卓手机上玩 Minecraft Java 版时，单人世界「对局域网开放」后，创建 TCP 隧道，本地地址填 `127.0.0.1`，本地端口填本次游戏聊天栏显示的端口。重新开放时端口可能变化。好友使用启动器显示的公网连接地址和远程端口直连。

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

## 回归测试

在项目根目录执行以下命令。前端测试使用 Chromium 打开生产构建，模拟 Tauri 命令和接口响应，无需登录真实账户。已有 Chromium 时可设置 `CHROMIUM_PATH` 指向可执行文件，跳过浏览器安装。Rust 测试需要当前平台的 Tauri 开发依赖。

```sh
npm ci
npx playwright install chromium
npm test
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib
```

Android 真机验证时，开启恢复和通知权限，启动一条隧道后重启设备。点击通知，确认只恢复一次。停止隧道后再次打开应用，确认不会重新启动该隧道。另需验证 Argo 切换浏览器后授权返回、取消再登录及超时提示。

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
