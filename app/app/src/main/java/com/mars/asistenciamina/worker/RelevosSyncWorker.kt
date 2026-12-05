package com.mars.asistenciamina.worker

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.mars.asistenciamina.data.local.SessionManager
import com.mars.asistenciamina.data.local.db.AsistenciaRepository
import com.mars.asistenciamina.data.local.db.SyncResult
import com.mars.asistenciamina.util.NotificationHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class RelevosSyncWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val context = applicationContext
        SessionManager.init(context)
        AsistenciaRepository.init(context)

        // Si el usuario no ha iniciado sesión, no hay token para consultar
        if (!SessionManager.isLoggedIn()) {
            Log.d(TAG, "RelevosSyncWorker: Usuario no autenticado, omitiendo verificación de relevos.")
            return@withContext Result.success()
        }

        return@withContext when (val syncResult = AsistenciaRepository.syncAll(diasVentana = 7)) {
            SyncResult.Success -> {
                val localTurnos = AsistenciaRepository.getTurnosLocal()
                val eventos = localTurnos?.eventos.orEmpty()
                val descartadas = localTurnos?.descartadas?.toSet().orEmpty()
                if (eventos.isNotEmpty()) {
                    NotificationHelper.notifyUpcomingShifts(context, eventos, descartadas)
                    Log.d(TAG, "RelevosSyncWorker: ${eventos.size} eventos sincronizados con Room SQLite.")
                }
                Result.success()
            }
            SyncResult.Unauthorized -> {
                Log.w(TAG, "RelevosSyncWorker: Sesión expirada/revocada (401), deteniendo reintentos.")
                Result.success()
            }
            SyncResult.Offline, is SyncResult.Error -> {
                Log.e(TAG, "RelevosSyncWorker: Falló sincronización en segundo plano ($syncResult).")
                if (runAttemptCount < 3) Result.retry() else Result.success()
            }
        }
    }

    companion object {
        private const val TAG = "RelevosSyncWorker"
        const val WORK_NAME = "RelevosSyncWorkerPeriodic"
    }
}
