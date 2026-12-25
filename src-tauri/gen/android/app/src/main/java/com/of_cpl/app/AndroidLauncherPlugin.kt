package com.of_cpl.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Channel
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class TunnelForegroundArgs {
    var active: Boolean = false
    var stopped: Channel? = null
}

@TauriPlugin
class AndroidLauncherPlugin(private val activity: Activity) : Plugin(activity) {
    @Command
    fun bootEnabled(invoke: Invoke) = invoke.resolveObject(BootRestore.enabled(activity))

    @Command
    fun configureBoot(invoke: Invoke) {
        if (BootRestore.configure(activity, invoke.getArgs().getBoolean("enable"))) {
            invoke.resolve()
        } else {
            invoke.reject("无法读取设备启动次数")
        }
    }

    @Command
    fun takeBootRestore(invoke: Invoke) = activity.runOnUiThread {
        invoke.resolveObject(BootRestore.take(activity))
    }

    @Command
    fun executable(invoke: Invoke) {
        invoke.resolve(JSObject().put("path", File(activity.applicationInfo.nativeLibraryDir, "libofcpl_frpc.so").path))
    }

    @Command
    fun notificationSettings(invoke: Invoke) {
        try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${activity.packageName}"))
            }
            activity.startActivity(intent)
            invoke.resolve()
        } catch (error: Exception) {
            invoke.reject("无法打开系统通知设置")
        }
    }

    @Command
    fun foreground(invoke: Invoke) = activity.runOnUiThread {
        try {
            val args = invoke.parseArgs(TunnelForegroundArgs::class.java)
            val intent = Intent(activity, TunnelService::class.java)
            if (args.active && !TunnelService.requested) {
                ContextCompat.startForegroundService(activity, intent)
                TunnelService.requested = true
                TunnelService.onStop = args.stopped
            } else if (!args.active) {
                TunnelService.requested = false
                TunnelService.onStop = null
                if (TunnelService.running) activity.stopService(intent)
            }
            invoke.resolve()
        } catch (error: Exception) {
            invoke.reject(error.message ?: "无法管理隧道后台服务")
        }
    }

    @Command
    fun batterySettings(invoke: Invoke) {
        try {
            activity.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            invoke.resolve()
        } catch (error: Exception) {
            invoke.reject("无法打开系统电池设置")
        }
    }

    @Command
    fun checkInstallPermission(invoke: Invoke) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()) {
                activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}")))
                invoke.reject("请允许此应用安装更新，然后返回启动器重试")
                return
            }
            invoke.resolve()
        } catch (error: Exception) {
            invoke.reject("无法打开系统安装权限设置")
        }
    }

    @Command
    fun installUpdate(invoke: Invoke) {
        try {
            val packageManager = activity.packageManager
            val file = File(activity.cacheDir, "app-updates/update.apk")
            @Suppress("DEPRECATION")
            val update = packageManager.getPackageArchiveInfo(file.path, 0)
            @Suppress("DEPRECATION")
            val current = packageManager.getPackageInfo(activity.packageName, 0)
            @Suppress("DEPRECATION")
            if (update == null || update.packageName != activity.packageName || update.versionCode <= current.versionCode) {
                invoke.reject("APK 不适用于当前应用或版本")
                return
            }
            val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
            activity.startActivity(Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
            invoke.resolve()
        } catch (error: Exception) {
            invoke.reject(error.message ?: "无法打开系统安装器")
        }
    }
}
