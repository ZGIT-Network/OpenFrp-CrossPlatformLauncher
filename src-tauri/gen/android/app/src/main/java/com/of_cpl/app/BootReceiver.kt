package com.of_cpl.app

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings

// Only the opt-in and boot counter live here. Account and tunnel selection stay in the launcher.
object BootRestore {
    private const val NOTIFICATION = 1025
    private const val CHANNEL = "openfrp-boot"
    private const val LAST_BOOT = "lastBoot"

    private fun preferences(context: Context) =
        context.getSharedPreferences("bootRestore", Context.MODE_PRIVATE)

    private fun boot(context: Context) =
        Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)

    fun enabled(context: Context) = preferences(context).contains(LAST_BOOT)

    fun configure(context: Context, enable: Boolean): Boolean {
        val editor = preferences(context).edit()
        if (enable) {
            val current = boot(context)
            if (current < 0) return false
            editor.putInt(LAST_BOOT, current)
        } else {
            editor.remove(LAST_BOOT)
        }
        editor.apply()
        context.getSystemService(NotificationManager::class.java).cancel(NOTIFICATION)
        return true
    }

    private fun pending(context: Context): Boolean {
        val previous = preferences(context).getInt(LAST_BOOT, -1)
        return previous >= 0 && boot(context) > previous
    }

    fun take(context: Context) = pending(context) && configure(context, true)

    @Suppress("DEPRECATION")
    fun remind(context: Context) {
        if (!pending(context)) return
        if (Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        val manager = context.getSystemService(NotificationManager::class.java)
        if (!manager.areNotificationsEnabled()) return
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL, "开机恢复提醒", NotificationManager.IMPORTANCE_DEFAULT)
            )
            Notification.Builder(context, CHANNEL)
        } else {
            Notification.Builder(context)
        }
        val open = PendingIntent.getActivity(
            context, 2, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        manager.notify(NOTIFICATION, builder
            .setSmallIcon(R.drawable.ic_tunnel_notification)
            .setContentTitle("OpenFrp 开机恢复")
            .setContentText("打开启动器，尝试恢复上次运行的隧道")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build())
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) BootRestore.remind(context)
    }
}
