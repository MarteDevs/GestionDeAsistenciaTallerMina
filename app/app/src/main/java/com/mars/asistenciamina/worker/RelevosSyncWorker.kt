package com.mars.asistenciamina.worker

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.mars.asistenciamina.data.local.SessionManager
import com.mars.asistenciamina.data.local.db.AsistenciaRepository
import com.mars.asistenciamina.util.NotificationHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class RelevosSyncWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val context = applicationContext
        SessionManager.init(context)
        AsistenciaRepository.init(context)

        // Si el usuario no ha iniciado sesión, no hay token para consultar
        val token = SessionManager.getToken()
        if (token.isNullOrBlank()) {
            Log.d(TAG, "RelevosSyncWorker: Usuario no autenticado, omitiendo verificación de relevos.")
            return@withContext Result.success()
        }

        try {
            Log.d(TAG, "RelevosSyncWorker: Sincronizando relevos y colaboradores con Room SQLite...")
            val hoyIso = SimpleDateFormat("yyyy-MM-dd", Locale.getDefault()).format(Date())
            val turnosSynced = AsistenciaRepository.syncTurnosFromApi(fechaReferencia = hoyIso, diasVentana = 7)
            val eventos = turnosSynced.response.eventos

            // Actualizar también colaboradores y descansos en Room SQLite
            try {
                AsistenciaRepository.syncTrabajadoresFromApi()
            } catch (_: Exception) {
                // No fallar todo el worker si falla la descarga secundaria
            }

            if (eventos.isNotEmpty()) {
                NotificationHelper.notifyUpcomingShifts(context, eventos)
                Log.d(TAG, "RelevosSyncWorker: Se procesaron ${eventos.size} alertas y se guardaron en Room.")
            } else {
                Log.d(TAG, "RelevosSyncWorker: Sin novedades de relevo para los próximos días.")
            }

            Result.success()
        } catch (e: Exception) {
            Log.e(TAG, "RelevosSyncWorker: Error en sincronización en segundo plano: ${e.message}")
            if (runAttemptCount < 3) {
                Result.retry()
            } else {
                Result.success()
            }
        }
    }

    companion object {
        private const val TAG = "RelevosSyncWorker"
        const val WORK_NAME = "RelevosSyncWorkerPeriodic"
    }
}
