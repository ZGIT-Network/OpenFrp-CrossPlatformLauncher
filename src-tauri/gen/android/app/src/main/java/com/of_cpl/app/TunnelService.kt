package com.of_cpl.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import app.tauri.plugin.Channel
import app.tauri.plugin.JSObject

class TunnelService : Service() {
    companion object {
        var requested = false
        var running = false
        var onStop: Channel? = null
        private const val CHANNEL = "openfrp-tunnels"
        private const val STOP = "com.of_cpl.app.STOP_TUNNELS"
    }

    private var stopChannel: Channel? = null
    private var stoppedByUser = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(CHANNEL, "隧道后台运行", NotificationManager.IMPORTANCE_LOW),
            )
        }
        val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), pendingFlags)
        val stop = PendingIntent.getService(
            this, 1, Intent(this, TunnelService::class.java).setAction(STOP), pendingFlags,
        )
        startForeground(1024, NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_tunnel_notification)
            .setContentTitle("OpenFrp 隧道运行中")
            .setContentText("打开启动器查看隧道和日志")
            .setContentIntent(open)
            .setOngoing(true)
            .addAction(0, "停止所有隧道", stop)
            .build())
        running = true
        stopChannel = onStop
        stoppedByUser = intent?.action == STOP
        if (!requested || stoppedByUser) stopSelf(startId)
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        running = false
        // An idle service can be destroyed after another tunnel requested a new one.
        if (stopChannel === onStop) {
            requested = false
            onStop = null
            stopChannel?.send(JSObject().apply { put("requested", stoppedByUser) })
        }
        super.onDestroy()
    }
}
