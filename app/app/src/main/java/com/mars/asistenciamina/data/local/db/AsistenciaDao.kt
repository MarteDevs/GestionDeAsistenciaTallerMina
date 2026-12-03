package com.mars.asistenciamina.data.local.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction

@Dao
interface AsistenciaDao {

    // --- Trabajadores y Descansos ---

    @Transaction
    @Query("SELECT * FROM trabajadores ORDER BY nombres ASC")
    suspend fun getTrabajadoresConDescansos(): List<TrabajadorConDescansos>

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

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertEventosTurnos(eventos: List<EventoTurnoEntity>)

    @Query("DELETE FROM eventos_turnos")
    suspend fun deleteAllEventosTurnos()

    @Transaction
    suspend fun replaceAllEventosTurnos(
        eventos: List<EventoTurnoEntity>,
        metadata: SyncMetadataEntity
    ) {
        deleteAllEventosTurnos()
        if (eventos.isNotEmpty()) {
            insertEventosTurnos(eventos)
        }
        upsertSyncMetadata(metadata)
    }

    // --- Metadatos de Sincronización ---

    @Query("SELECT * FROM sync_metadata WHERE `key` = :key LIMIT 1")
    suspend fun getSyncMetadata(key: String): SyncMetadataEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSyncMetadata(metadata: SyncMetadataEntity)

    @Query("DELETE FROM sync_metadata")
    suspend fun deleteAllSyncMetadata()

    // --- Notificaciones Descartadas ---

    @Query("SELECT notificacionId FROM notificaciones_descartadas")
    suspend fun getDescartadasIds(): List<String>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertDescartadas(items: List<NotificacionDescartadaEntity>)

    @Query("DELETE FROM notificaciones_descartadas")
    suspend fun clearDescartadas()

    // --- Limpieza Completa (Logout) ---

    @Transaction
    suspend fun clearAllData() {
        deleteAllDescansos()
        deleteAllTrabajadores()
        deleteAllEventosTurnos()
        deleteAllSyncMetadata()
        clearDescartadas()
    }
}
