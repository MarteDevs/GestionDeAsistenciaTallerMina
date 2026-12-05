package com.mars.asistenciamina

import android.app.Application
import com.mars.asistenciamina.data.local.SessionManager
import com.mars.asistenciamina.data.local.db.AsistenciaRepository
import com.mars.asistenciamina.data.network.NetworkMonitor
import com.mars.asistenciamina.util.NotificationHelper

class AsistenciaApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        SessionManager.init(this)
        AsistenciaRepository.init(this)
        NetworkMonitor.init(this)
        NotificationHelper.createNotificationChannel(this)
    }
}
