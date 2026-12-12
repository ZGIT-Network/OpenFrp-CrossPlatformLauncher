# Details

Date : 2026-12-12 19:03:11

Directory d:\\OpenFrp-CrossPlatformLauncher

Total : 127 files,  21836 codes, 329 comments, 1836 blanks, all 24001 lines

[Summary](results.md) / Details / [Diff Summary](diff.md) / [Diff Details](diff-details.md)

## Files
| filename | language | code | comment | blank | total |
| :--- | :--- | ---: | ---: | ---: | ---: |
| [.github/workflows/android-build.yml](/.github/workflows/android-build.yml) | YAML | 88 | 0 | 8 | 96 |
| [.github/workflows/main.yml](/.github/workflows/main.yml) | YAML | 52 | 2 | 11 | 65 |
| [.github/workflows/release.yml](/.github/workflows/release.yml) | YAML | 386 | 21 | 49 | 456 |
| [CHANGELOG.md](/CHANGELOG.md) | Markdown | 46 | 0 | 16 | 62 |
| [OFAPI.md](/OFAPI.md) | Markdown | 601 | 0 | 178 | 779 |
| [README.md](/README.md) | Markdown | 46 | 0 | 31 | 77 |
| [auto-imports.d.ts](/auto-imports.d.ts) | TypeScript | 67 | 8 | 1 | 76 |
| [components.d.ts](/components.d.ts) | TypeScript | 82 | 6 | 2 | 90 |
| [index.html](/index.html) | HTML | 28 | 1 | 3 | 32 |
| [package-lock.json](/package-lock.json) | JSON | 3,946 | 0 | 1 | 3,947 |
| [package.json](/package.json) | JSON | 60 | 0 | 1 | 61 |
| [public/tauri.svg](/public/tauri.svg) | XML | 6 | 0 | 1 | 7 |
| [public/vite.svg](/public/vite.svg) | XML | 1 | 0 | 0 | 1 |
| [scripts/stage-android-frpc.py](/scripts/stage-android-frpc.py) | Python | 118 | 1 | 18 | 137 |
| [src-tauri/Cargo.lock](/src-tauri/Cargo.lock) | TOML | 6,178 | 2 | 632 | 6,812 |
| [src-tauri/Cargo.toml](/src-tauri/Cargo.toml) | TOML | 53 | 6 | 11 | 70 |
| [src-tauri/build.rs](/src-tauri/build.rs) | Rust | 19 | 4 | 5 | 28 |
| [src-tauri/capabilities/android.json](/src-tauri/capabilities/android.json) | JSON | 24 | 0 | 1 | 25 |
| [src-tauri/capabilities/default.json](/src-tauri/capabilities/default.json) | JSON | 48 | 0 | 0 | 48 |
| [src-tauri/gen/android/app/build.gradle.kts](/src-tauri/gen/android/app/build.gradle.kts) | Kotlin | 86 | 0 | 9 | 95 |
| [src-tauri/gen/android/app/src/main/AndroidManifest.xml](/src-tauri/gen/android/app/src/main/AndroidManifest.xml) | XML | 44 | 0 | 4 | 48 |
| [src-tauri/gen/android/app/src/main/java/com/of\_cpl/app/AndroidLauncherPlugin.kt](/src-tauri/gen/android/app/src/main/java/com/of_cpl/app/AndroidLauncherPlugin.kt) | Kotlin | 106 | 0 | 9 | 115 |
| [src-tauri/gen/android/app/src/main/java/com/of\_cpl/app/MainActivity.kt](/src-tauri/gen/android/app/src/main/java/com/of_cpl/app/MainActivity.kt) | Kotlin | 2 | 0 | 1 | 3 |
| [src-tauri/gen/android/app/src/main/java/com/of\_cpl/app/TunnelService.kt](/src-tauri/gen/android/app/src/main/java/com/of_cpl/app/TunnelService.kt) | Kotlin | 51 | 0 | 6 | 57 |
| [src-tauri/gen/android/app/src/main/res/drawable-v24/ic\_launcher\_foreground.xml](/src-tauri/gen/android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml) | XML | 30 | 0 | 0 | 30 |
| [src-tauri/gen/android/app/src/main/res/drawable/ic\_launcher\_background.xml](/src-tauri/gen/android/app/src/main/res/drawable/ic_launcher_background.xml) | XML | 170 | 0 | 1 | 171 |
| [src-tauri/gen/android/app/src/main/res/drawable/ic\_tunnel\_notification.xml](/src-tauri/gen/android/app/src/main/res/drawable/ic_tunnel_notification.xml) | XML | 7 | 0 | 1 | 8 |
| [src-tauri/gen/android/app/src/main/res/layout/activity\_main.xml](/src-tauri/gen/android/app/src/main/res/layout/activity_main.xml) | XML | 16 | 0 | 2 | 18 |
| [src-tauri/gen/android/app/src/main/res/values-night/themes.xml](/src-tauri/gen/android/app/src/main/res/values-night/themes.xml) | XML | 4 | 2 | 1 | 7 |
| [src-tauri/gen/android/app/src/main/res/values/colors.xml](/src-tauri/gen/android/app/src/main/res/values/colors.xml) | XML | 10 | 0 | 0 | 10 |
| [src-tauri/gen/android/app/src/main/res/values/strings.xml](/src-tauri/gen/android/app/src/main/res/values/strings.xml) | XML | 4 | 0 | 0 | 4 |
| [src-tauri/gen/android/app/src/main/res/values/themes.xml](/src-tauri/gen/android/app/src/main/res/values/themes.xml) | XML | 4 | 2 | 1 | 7 |
| [src-tauri/gen/android/app/src/main/res/xml/file\_paths.xml](/src-tauri/gen/android/app/src/main/res/xml/file_paths.xml) | XML | 4 | 0 | 1 | 5 |
| [src-tauri/gen/android/build.gradle.kts](/src-tauri/gen/android/build.gradle.kts) | Kotlin | 19 | 0 | 4 | 23 |
| [src-tauri/gen/android/buildSrc/build.gradle.kts](/src-tauri/gen/android/buildSrc/build.gradle.kts) | Kotlin | 19 | 0 | 5 | 24 |
| [src-tauri/gen/android/buildSrc/src/main/java/com/of\_cpl/app/kotlin/BuildTask.kt](/src-tauri/gen/android/buildSrc/src/main/java/com/of_cpl/app/kotlin/BuildTask.kt) | Kotlin | 48 | 0 | 4 | 52 |
| [src-tauri/gen/android/buildSrc/src/main/java/com/of\_cpl/app/kotlin/RustPlugin.kt](/src-tauri/gen/android/buildSrc/src/main/java/com/of_cpl/app/kotlin/RustPlugin.kt) | Kotlin | 73 | 0 | 12 | 85 |
| [src-tauri/gen/android/gradle.properties](/src-tauri/gen/android/gradle.properties) | Java Properties | 6 | 20 | 1 | 27 |
| [src-tauri/gen/android/gradle/wrapper/gradle-wrapper.properties](/src-tauri/gen/android/gradle/wrapper/gradle-wrapper.properties) | Java Properties | 5 | 1 | 1 | 7 |
| [src-tauri/gen/android/gradlew.bat](/src-tauri/gen/android/gradlew.bat) | Batch | 39 | 29 | 22 | 90 |
| [src-tauri/gen/android/settings.gradle](/src-tauri/gen/android/settings.gradle) | Gradle | 2 | 0 | 2 | 4 |
| [src-tauri/permissions/launcher.toml](/src-tauri/permissions/launcher.toml) | TOML | 79 | 0 | 2 | 81 |
| [src-tauri/src/android.rs](/src-tauri/src/android.rs) | Rust | 69 | 0 | 9 | 78 |
| [src-tauri/src/android\_update.rs](/src-tauri/src/android_update.rs) | Rust | 154 | 10 | 13 | 177 |
| [src-tauri/src/api\_proxy.rs](/src-tauri/src/api_proxy.rs) | Rust | 170 | 1 | 9 | 180 |
| [src-tauri/src/argo\_access.rs](/src-tauri/src/argo_access.rs) | Rust | 210 | 6 | 20 | 236 |
| [src-tauri/src/lib.rs](/src-tauri/src/lib.rs) | Rust | 1,902 | 48 | 176 | 2,126 |
| [src-tauri/src/local\_ports.rs](/src-tauri/src/local_ports.rs) | Rust | 287 | 2 | 20 | 309 |
| [src-tauri/src/main.rs](/src-tauri/src/main.rs) | Rust | 4 | 1 | 2 | 7 |
| [src-tauri/src/oauth.rs](/src-tauri/src/oauth.rs) | Rust | 320 | 0 | 24 | 344 |
| [src-tauri/src/update.rs](/src-tauri/src/update.rs) | Rust | 65 | 0 | 7 | 72 |
| [src-tauri/tauri.android.conf.json](/src-tauri/tauri.android.conf.json) | JSON | 10 | 0 | 1 | 11 |
| [src-tauri/tauri.conf.json](/src-tauri/tauri.conf.json) | JSON | 130 | 0 | 5 | 135 |
| [src/App.vue](/src/App.vue) | Vue | 301 | 0 | 14 | 315 |
| [src/assets/authhelpimage.vue](/src/assets/authhelpimage.vue) | Vue | 3 | 0 | 0 | 3 |
| [src/assets/vue.svg](/src/assets/vue.svg) | XML | 1 | 0 | 0 | 1 |
| [src/components/CreateProxies/Card.vue](/src/components/CreateProxies/Card.vue) | Vue | 171 | 1 | 3 | 175 |
| [src/components/CreateProxies/index.vue](/src/components/CreateProxies/index.vue) | Vue | 179 | 0 | 7 | 186 |
| [src/components/CreateProxies/style.less](/src/components/CreateProxies/style.less) | Less | 18 | 0 | 4 | 22 |
| [src/components/FrpcManager.vue](/src/components/FrpcManager.vue) | Vue | 119 | 0 | 7 | 126 |
| [src/components/Home.vue](/src/components/Home.vue) | Vue | 160 | 0 | 13 | 173 |
| [src/components/Info.vue](/src/components/Info.vue) | Vue | 131 | 1 | 10 | 142 |
| [src/components/Login.vue](/src/components/Login.vue) | Vue | 76 | 0 | 6 | 82 |
| [src/components/ManageProxies/Edit.vue](/src/components/ManageProxies/Edit.vue) | Vue | 341 | 0 | 11 | 352 |
| [src/components/ManageProxies/GetConf.vue](/src/components/ManageProxies/GetConf.vue) | Vue | 59 | 0 | 4 | 63 |
| [src/components/ManageProxies/Infomation.vue](/src/components/ManageProxies/Infomation.vue) | Vue | 173 | 14 | 13 | 200 |
| [src/components/ManageProxies/Menu.vue](/src/components/ManageProxies/Menu.vue) | Vue | 38 | 0 | 3 | 41 |
| [src/components/ManageProxies/style.less](/src/components/ManageProxies/style.less) | Less | 107 | 1 | 23 | 131 |
| [src/components/Network.vue](/src/components/Network.vue) | Vue | 310 | 1 | 14 | 325 |
| [src/components/ProxyList.vue](/src/components/ProxyList.vue) | Vue | 341 | 0 | 14 | 355 |
| [src/components/Settings.vue](/src/components/Settings.vue) | Vue | 759 | 0 | 25 | 784 |
| [src/layouts/Header/index.vue](/src/layouts/Header/index.vue) | Vue | 424 | 4 | 35 | 463 |
| [src/layouts/Header/style.less](/src/layouts/Header/style.less) | Less | 74 | 5 | 6 | 85 |
| [src/layouts/Sidebar/index.vue](/src/layouts/Sidebar/index.vue) | Vue | 78 | 0 | 7 | 85 |
| [src/login.html](/src/login.html) | HTML | 232 | 0 | 29 | 261 |
| [src/main.ts](/src/main.ts) | TypeScript | 23 | 1 | 4 | 28 |
| [src/requests/argoAccess/request.ts](/src/requests/argoAccess/request.ts) | TypeScript | 15 | 0 | 9 | 24 |
| [src/requests/frpApi/api2.ts](/src/requests/frpApi/api2.ts) | TypeScript | 64 | 6 | 12 | 82 |
| [src/requests/frpApi/frpApiChangeProxy.ts](/src/requests/frpApi/frpApiChangeProxy.ts) | TypeScript | 29 | 2 | 5 | 36 |
| [src/requests/frpApi/frpApiEditProxy.ts](/src/requests/frpApi/frpApiEditProxy.ts) | TypeScript | 25 | 2 | 4 | 31 |
| [src/requests/frpApi/frpApiForceOff.ts](/src/requests/frpApi/frpApiForceOff.ts) | TypeScript | 28 | 2 | 5 | 35 |
| [src/requests/frpApi/frpApiForceOffAll.ts](/src/requests/frpApi/frpApiForceOffAll.ts) | TypeScript | 25 | 2 | 4 | 31 |
| [src/requests/frpApi/frpApiGetAllGroups.ts](/src/requests/frpApi/frpApiGetAllGroups.ts) | TypeScript | 25 | 2 | 4 | 31 |
| [src/requests/frpApi/frpApiGetAvailableNode.ts](/src/requests/frpApi/frpApiGetAvailableNode.ts) | TypeScript | 25 | 2 | 4 | 31 |
| [src/requests/frpApi/frpApiGetNodeConf.ts](/src/requests/frpApi/frpApiGetNodeConf.ts) | TypeScript | 28 | 2 | 5 | 35 |
| [src/requests/frpApi/frpApiGetNodeList.ts](/src/requests/frpApi/frpApiGetNodeList.ts) | TypeScript | 25 | 2 | 6 | 33 |
| [src/requests/frpApi/frpApiGetNodeStatus.ts](/src/requests/frpApi/frpApiGetNodeStatus.ts) | TypeScript | 25 | 2 | 5 | 32 |
| [src/requests/frpApi/frpApiGetSignInfo.ts](/src/requests/frpApi/frpApiGetSignInfo.ts) | TypeScript | 25 | 2 | 4 | 31 |
| [src/requests/frpApi/frpApiGetTrafficHistory.ts](/src/requests/frpApi/frpApiGetTrafficHistory.ts) | TypeScript | 27 | 2 | 4 | 33 |
| [src/requests/frpApi/frpApiGetUserInfo.ts](/src/requests/frpApi/frpApiGetUserInfo.ts) | TypeScript | 33 | 5 | 7 | 45 |
| [src/requests/frpApi/frpApiGetUserProxies.ts](/src/requests/frpApi/frpApiGetUserProxies.ts) | TypeScript | 29 | 2 | 5 | 36 |
| [src/requests/frpApi/frpApiNewProxy.ts](/src/requests/frpApi/frpApiNewProxy.ts) | TypeScript | 26 | 2 | 4 | 32 |
| [src/requests/frpApi/frpApiRefreshProxyStatus.ts](/src/requests/frpApi/frpApiRefreshProxyStatus.ts) | TypeScript | 27 | 2 | 4 | 33 |
| [src/requests/frpApi/frpApiRemoveProxy.ts](/src/requests/frpApi/frpApiRemoveProxy.ts) | TypeScript | 28 | 2 | 5 | 35 |
| [src/requests/frpApi/frpApiResetToken.ts](/src/requests/frpApi/frpApiResetToken.ts) | TypeScript | 25 | 2 | 4 | 31 |
| [src/requests/frpApi/frpApiUseCode.ts](/src/requests/frpApi/frpApiUseCode.ts) | TypeScript | 29 | 2 | 5 | 36 |
| [src/requests/frpApi/frpApiUserSign.ts](/src/requests/frpApi/frpApiUserSign.ts) | TypeScript | 25 | 3 | 4 | 32 |
| [src/requests/hitokoto.ts](/src/requests/hitokoto.ts) | TypeScript | 7 | 0 | 2 | 9 |
| [src/requests/oauth/getLoginUrl.ts](/src/requests/oauth/getLoginUrl.ts) | TypeScript | 30 | 2 | 7 | 39 |
| [src/requests/oauth/oauthCallback.ts](/src/requests/oauth/oauthCallback.ts) | TypeScript | 21 | 1 | 2 | 24 |
| [src/router/index.ts](/src/router/index.ts) | TypeScript | 17 | 0 | 2 | 19 |
| [src/services/appUpdates.ts](/src/services/appUpdates.ts) | TypeScript | 35 | 0 | 4 | 39 |
| [src/services/logService.ts](/src/services/logService.ts) | TypeScript | 84 | 2 | 13 | 99 |
| [src/services/tunnelNotifications.ts](/src/services/tunnelNotifications.ts) | TypeScript | 24 | 0 | 3 | 27 |
| [src/services/tunnelRuntime.ts](/src/services/tunnelRuntime.ts) | TypeScript | 124 | 0 | 14 | 138 |
| [src/stores/linkTunnels.ts](/src/stores/linkTunnels.ts) | TypeScript | 20 | 0 | 5 | 25 |
| [src/stores/session.ts](/src/stores/session.ts) | TypeScript | 78 | 0 | 8 | 86 |
| [src/stores/theme.ts](/src/stores/theme.ts) | TypeScript | 23 | 7 | 5 | 35 |
| [src/types/api.ts](/src/types/api.ts) | TypeScript | 0 | 0 | 1 | 1 |
| [src/types/frpc.ts](/src/types/frpc.ts) | TypeScript | 23 | 0 | 3 | 26 |
| [src/types/index.d.ts](/src/types/index.d.ts) | TypeScript | 11 | 0 | 0 | 11 |
| [src/types/js-cookie.d.ts](/src/types/js-cookie.d.ts) | TypeScript | 5 | 0 | 0 | 5 |
| [src/types/update.ts](/src/types/update.ts) | TypeScript | 5 | 1 | 0 | 6 |
| [src/utils/accountFormat.ts](/src/utils/accountFormat.ts) | TypeScript | 4 | 0 | 2 | 6 |
| [src/utils/apiBase.ts](/src/utils/apiBase.ts) | TypeScript | 4 | 4 | 1 | 9 |
| [src/utils/apiClient.ts](/src/utils/apiClient.ts) | TypeScript | 69 | 1 | 10 | 80 |
| [src/utils/cookies.ts](/src/utils/cookies.ts) | TypeScript | 51 | 8 | 4 | 63 |
| [src/utils/linkHandler.ts](/src/utils/linkHandler.ts) | TypeScript | 24 | 0 | 2 | 26 |
| [src/utils/logger.ts](/src/utils/logger.ts) | TypeScript | 89 | 19 | 22 | 130 |
| [src/utils/platform.ts](/src/utils/platform.ts) | TypeScript | 1 | 0 | 1 | 2 |
| [src/utils/proxies.ts](/src/utils/proxies.ts) | TypeScript | 28 | 0 | 4 | 32 |
| [src/vite-env.d.ts](/src/vite-env.d.ts) | TypeScript | 5 | 1 | 2 | 8 |
| [tsconfig.json](/tsconfig.json) | JSON with Comments | 28 | 2 | 5 | 35 |
| [tsconfig.node.json](/tsconfig.node.json) | JSON | 10 | 0 | 1 | 11 |
| [typings/struct/index.d.ts](/typings/struct/index.d.ts) | TypeScript | 226 | 18 | 2 | 246 |
| [update-manifest.json](/update-manifest.json) | JSON | 23 | 0 | 0 | 23 |
| [vite.config.ts](/vite.config.ts) | TypeScript | 63 | 14 | 6 | 83 |

[Summary](results.md) / Details / [Diff Summary](diff.md) / [Diff Details](diff-details.md)