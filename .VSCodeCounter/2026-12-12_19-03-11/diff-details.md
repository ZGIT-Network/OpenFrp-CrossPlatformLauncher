# Diff Details

Date : 2026-12-12 19:03:11

Directory d:\\OpenFrp-CrossPlatformLauncher

Total : 83 files,  4887 codes, -247 comments, 70 blanks, all 4710 lines

[Summary](results.md) / [Details](details.md) / [Diff Summary](diff.md) / Diff Details

## Files
| filename | language | code | comment | blank | total |
| :--- | :--- | ---: | ---: | ---: | ---: |
| [.github/workflows/android-build.yml](/.github/workflows/android-build.yml) | YAML | 88 | 0 | 8 | 96 |
| [.github/workflows/main.yml](/.github/workflows/main.yml) | YAML | 7 | 0 | 1 | 8 |
| [.github/workflows/release.yml](/.github/workflows/release.yml) | YAML | 19 | -17 | -23 | -21 |
| [CHANGELOG.md](/CHANGELOG.md) | Markdown | 46 | 0 | 16 | 62 |
| [README.md](/README.md) | Markdown | 14 | 0 | 8 | 22 |
| [components.d.ts](/components.d.ts) | TypeScript | 16 | 0 | 0 | 16 |
| [package-lock.json](/package-lock.json) | JSON | 7 | 0 | 0 | 7 |
| [package.json](/package.json) | JSON | 1 | 0 | 0 | 1 |
| [scripts/stage-android-frpc.py](/scripts/stage-android-frpc.py) | Python | 118 | 1 | 18 | 137 |
| [src-tauri/Cargo.lock](/src-tauri/Cargo.lock) | TOML | 6,178 | 2 | 632 | 6,812 |
| [src-tauri/Cargo.toml](/src-tauri/Cargo.toml) | TOML | 53 | 6 | 11 | 70 |
| [src-tauri/build.rs](/src-tauri/build.rs) | Rust | 2 | 0 | 0 | 2 |
| [src-tauri/capabilities/android.json](/src-tauri/capabilities/android.json) | JSON | 24 | 0 | 1 | 25 |
| [src-tauri/capabilities/default.json](/src-tauri/capabilities/default.json) | JSON | -51 | 0 | 0 | -51 |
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
| [src-tauri/src/api\_proxy.rs](/src-tauri/src/api_proxy.rs) | Rust | 100 | -18 | -6 | 76 |
| [src-tauri/src/argo\_access.rs](/src-tauri/src/argo_access.rs) | Rust | 0 | -7 | -7 | -14 |
| [src-tauri/src/lib.rs](/src-tauri/src/lib.rs) | Rust | 1,889 | 47 | 173 | 2,109 |
| [src-tauri/src/local\_ports.rs](/src-tauri/src/local_ports.rs) | Rust | 287 | 2 | 20 | 309 |
| [src-tauri/src/main.rs](/src-tauri/src/main.rs) | Rust | -1,797 | -127 | -260 | -2,184 |
| [src-tauri/src/oauth.rs](/src-tauri/src/oauth.rs) | Rust | 320 | 0 | 24 | 344 |
| [src-tauri/src/update.rs](/src-tauri/src/update.rs) | Rust | -75 | -24 | -19 | -118 |
| [src-tauri/tauri.android.conf.json](/src-tauri/tauri.android.conf.json) | JSON | 10 | 0 | 1 | 11 |
| [src-tauri/tauri.conf.json](/src-tauri/tauri.conf.json) | JSON | 7 | 0 | 1 | 8 |
| [src/App.vue](/src/App.vue) | Vue | 5 | -4 | -34 | -33 |
| [src/components/CreateProxies/Card.vue](/src/components/CreateProxies/Card.vue) | Vue | 7 | -39 | 0 | -32 |
| [src/components/CreateProxies/index.vue](/src/components/CreateProxies/index.vue) | Vue | -200 | -5 | -12 | -217 |
| [src/components/CreateProxies/style.less](/src/components/CreateProxies/style.less) | Less | -12 | 0 | 1 | -11 |
| [src/components/FrpcManager.vue](/src/components/FrpcManager.vue) | Vue | -202 | -10 | -50 | -262 |
| [src/components/Home.vue](/src/components/Home.vue) | Vue | -202 | -7 | -32 | -241 |
| [src/components/Info.vue](/src/components/Info.vue) | Vue | -17 | 0 | -2 | -19 |
| [src/components/Login.vue](/src/components/Login.vue) | Vue | -51 | 0 | -8 | -59 |
| [src/components/ManageProxies/Edit.vue](/src/components/ManageProxies/Edit.vue) | Vue | -452 | -16 | -31 | -499 |
| [src/components/ManageProxies/GetConf.vue](/src/components/ManageProxies/GetConf.vue) | Vue | -16 | -6 | -5 | -27 |
| [src/components/ManageProxies/Infomation.vue](/src/components/ManageProxies/Infomation.vue) | Vue | -9 | 2 | 0 | -7 |
| [src/components/ManageProxies/Menu.vue](/src/components/ManageProxies/Menu.vue) | Vue | -46 | 0 | -5 | -51 |
| [src/components/Network.vue](/src/components/Network.vue) | Vue | -327 | -1 | -78 | -406 |
| [src/components/ProxyList.vue](/src/components/ProxyList.vue) | Vue | -642 | -2 | -103 | -747 |
| [src/components/Settings.vue](/src/components/Settings.vue) | Vue | -710 | -7 | -152 | -869 |
| [src/layouts/Header/index.vue](/src/layouts/Header/index.vue) | Vue | -417 | 4 | -78 | -491 |
| [src/layouts/Sidebar/index.vue](/src/layouts/Sidebar/index.vue) | Vue | -88 | 0 | -11 | -99 |
| [src/login.html](/src/login.html) | HTML | -6 | 0 | -8 | -14 |
| [src/requests/oauth/getLoginUrl.ts](/src/requests/oauth/getLoginUrl.ts) | TypeScript | 17 | 2 | 4 | 23 |
| [src/requests/oauth/oauthCallback.ts](/src/requests/oauth/oauthCallback.ts) | TypeScript | 0 | 1 | 0 | 1 |
| [src/router/index.ts](/src/router/index.ts) | TypeScript | -47 | -7 | -1 | -55 |
| [src/services/appUpdates.ts](/src/services/appUpdates.ts) | TypeScript | 35 | 0 | 4 | 39 |
| [src/services/logService.ts](/src/services/logService.ts) | TypeScript | -297 | -54 | -58 | -409 |
| [src/services/tunnelNotifications.ts](/src/services/tunnelNotifications.ts) | TypeScript | 24 | 0 | 3 | 27 |
| [src/services/tunnelRuntime.ts](/src/services/tunnelRuntime.ts) | TypeScript | 124 | 0 | 14 | 138 |
| [src/stores/session.ts](/src/stores/session.ts) | TypeScript | 78 | 0 | 8 | 86 |
| [src/utils/accountFormat.ts](/src/utils/accountFormat.ts) | TypeScript | 4 | 0 | 2 | 6 |
| [src/utils/apiBase.ts](/src/utils/apiBase.ts) | TypeScript | 4 | 4 | 1 | 9 |
| [src/utils/apiClient.ts](/src/utils/apiClient.ts) | TypeScript | 2 | -9 | -2 | -9 |
| [src/utils/cookies.ts](/src/utils/cookies.ts) | TypeScript | 2 | 0 | 0 | 2 |
| [src/utils/linkHandler.ts](/src/utils/linkHandler.ts) | TypeScript | -28 | -25 | -11 | -64 |
| [src/utils/platform.ts](/src/utils/platform.ts) | TypeScript | 1 | 0 | 1 | 2 |
| [src/utils/proxies.ts](/src/utils/proxies.ts) | TypeScript | 28 | 0 | 4 | 32 |
| [src/vite-env.d.ts](/src/vite-env.d.ts) | TypeScript | -1 | 0 | -2 | -3 |
| [vite.config.ts](/vite.config.ts) | TypeScript | 12 | 3 | 1 | 16 |

[Summary](results.md) / [Details](details.md) / [Diff Summary](diff.md) / Diff Details