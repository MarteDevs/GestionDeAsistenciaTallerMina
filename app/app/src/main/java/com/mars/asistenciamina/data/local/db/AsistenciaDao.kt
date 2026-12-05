package com.mars.asistenciamina.data.local.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

@Dao
interface AsistenciaDao {

    // --- Trabajadores y Descansos ---

    @Transaction
    @Query("SELECT * FROM trabajadores ORDER BY nombres ASC")
    suspend fun getTrabajadoresConDescansos(): List<TrabajadorConDescansos>

    @Transaction
    @Query("SELECT * FROM trabajadores ORDER BY nombres ASC")
    fun observeTrabajadoresConDescansos(): Flow<List<TrabajadorConDescansos>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertTrabajadores(trabajadores: List<TrabajadorEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertDescansos(descansos: List<DescansoEntity>)

    @Query("DELETE FROM trabajadores")
    suspend fun deleteAllTrabajadores()

    @Query("DELETE FROM descansos_programados")
    suspend fun deleteAllDescansos()

    @Transaction
    suspend fun replaceAllTrabajadores(
        trabajadores: List<TrabajadorEntity>,
        descansos: List<DescansoEntity>,
        metadata: SyncMetadataEntity
    ) {
        deleteAllDescansos()
        deleteAllTrabajadores()
        if (trabajadores.isNotEmpty()) {
            insertTrabajadores(trabajadores)
        }
        if (descansos.isNotEmpty()) {
            insertDescansos(descansos)
        }
        upsertSyncMetadata(metadata)
    }

    // --- Eventos de Turnos / Dashboard ---

    @Query("SELECT * FROM eventos_turnos ORDER BY orden ASC")
    suspend fun getAllEventosTurnos(): List<EventoTurnoEntity>

    @Query("SELECT * FROM eventos_turnos ORDER BY orden ASC")
    fun observeEventosTurnos(): Flow<List<EventoTurnoEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertEventosTurnos(eventos: List<EventoTurnoEntity>)

    @Query("DELETE FROM eventos_turnos")
    suspend fun deleteAllEventosTurnos()

    @Transaction
    suspend fun replaceAllEventosTurnos(
        eventos: List<EventoTurnoEntity>,
        metadata: SyncMetadataEntity,
        reconcileDescartadas: Boolean,
        serverDescartadas: List<NotificacionDescartadaEntity>
    ) {
        deleteAllEventosTurnos()
        if (eventos.isNotEmpty()) {
            insertEventosTurnos(eventos)
        }
        upsertSyncMetadata(metadata)
        if (reconcileDescartadas) {
            clearDescartadas()
            if (serverDescartadas.isNotEmpty()) {
                insertDescartadas(serverDescartadas)
            }
        }
    }

    // --- Metadatos de Sincronización ---

    @Query("SELECT * FROM sync_metadata WHERE `key` = :key LIMIT 1")
    suspend fun getSyncMetadata(key: String): SyncMetadataEntity?

    @Query("SELECT * FROM sync_metadata WHERE `key` = :key LIMIT 1")
    fun observeSyncMetadata(key: String): Flow<SyncMetadataEntity?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSyncMetadata(metadata: SyncMetadataEntity)

    @Query("DELETE FROM sync_metadata")
    suspend fun deleteAllSyncMetadata()

    // --- Notificaciones Descartadas ---

    @Query("SELECT notificacionId FROM notificaciones_descartadas")
    suspend fun getDescartadasIds(): List<String>

    @Query("SELECT notificacionId FROM notificaciones_descartadas")
    fun observeDescartadasIds(): Flow<List<String>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertDescartadas(items: List<NotificacionDescartadaEntity>)

    @Query("DELETE FROM notificaciones_descartadas")
    suspend fun clearDescartadas()

    // --- Outbox de Acciones Pendientes (Offline -> Server) ---

    @Query("SELECT * FROM pending_sync_actions ORDER BY localId ASC")
    suspend fun getAllPendingActions(): List<PendingSyncActionEntity>

    @Query("SELECT COUNT(*) FROM pending_sync_actions")
    fun observePendingActionsCount(): Flow<Int>

    @Query("SELECT COUNT(*) FROM pending_sync_actions WHERE tipo IN ('DESCARTAR_NOTIF', 'RESTAURAR_NOTIF')")
    suspend fun getPendingNotifActionsCount(): Int

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertPendingAction(action: PendingSyncActionEntity): Long

    @Query("DELETE FROM pending_sync_actions WHERE localId = :localId")
    suspend fun deletePendingActionById(localId: Long)

    @Query("DELETE FROM pending_sync_actions WHERE tipo = 'DESCARTAR_NOTIF'")
    suspend fun deletePendingDescartarActions()

    @Query("DELETE FROM pending_sync_actions")
    suspend fun clearAllPendingActions()

    @Transaction
    suspend fun queueRestaurarNotificaciones(action: PendingSyncActionEntity) {
        clearDescartadas()
        deletePendingDescartarActions()
        insertPendingAction(action)
    }

    // --- Excepciones Locales (Ventas / Permisos para Detalle Trabajador) ---

    @Query("SELECT * FROM excepciones_locales WHERE trabajadorId = :trabajadorId")
    fun observeExcepcionesPorTrabajador(trabajadorId: Int): Flow<List<ExcepcionLocalEntity>>

    @Query("SELECT * FROM excepciones_locales")
    fun observeAllExcepciones(): Flow<List<ExcepcionLocalEntity>>

    @Query("SELECT * FROM excepciones_locales WHERE trabajadorId = :trabajadorId")
    suspend fun getExcepcionesPorTrabajador(trabajadorId: Int): List<ExcepcionLocalEntity>

    @Query("SELECT * FROM excepciones_locales")
    suspend fun getAllExcepciones(): List<ExcepcionLocalEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertExcepcionesLocales(items: List<ExcepcionLocalEntity>)

    @Query("DELETE FROM excepciones_locales WHERE trabajadorId = :trabajadorId AND fecha >= :desde AND fecha <= :hasta AND pendienteSync = 0")
    suspend fun clearSyncedExcepcionesEnRango(trabajadorId: Int, desde: String, hasta: String)

    @Query("DELETE FROM excepciones_locales WHERE trabajadorId = :trabajadorId AND fecha IN (:fechas) AND pendienteSync = 1")
    suspend fun deletePendingExcepciones(trabajadorId: Int, fechas: List<String>)

    @Query("SELECT COUNT(*) FROM pending_sync_actions WHERE tipo = 'VENTA_DESCANSO'")
    suspend fun getPendingVentasCount(): Int

    @Transaction
    suspend fun replaceSyncedExcepcionesEnRango(
        trabajadorId: Int,
        desde: String,
        hasta: String,
        items: List<ExcepcionLocalEntity>
    ) {
        clearSyncedExcepcionesEnRango(trabajadorId, desde, hasta)
        if (items.isNotEmpty()) {
            insertExcepcionesLocales(items)
        }
    }

    @Query("UPDATE excepciones_locales SET pendienteSync = 0 WHERE trabajadorId = :trabajadorId AND fecha IN (:fechas)")
    suspend fun markExcepcionesSynced(trabajadorId: Int, fechas: List<String>)

    @Query("DELETE FROM excepciones_locales")
    suspend fun clearAllExcepciones()

    // --- Limpieza Completa (Logout) ---

    @Transaction
    suspend fun clearAllData() {
        deleteAllDescansos()
        deleteAllTrabajadores()
        deleteAllEventosTurnos()
        deleteAllSyncMetadata()
        clearDescartadas()
        clearAllPendingActions()
        clearAllExcepciones()
    }
}
