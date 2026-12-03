package com.mars.asistenciamina.data.local.db

import android.content.Context
import com.mars.asistenciamina.data.api.ApiClient
import com.mars.asistenciamina.data.local.SessionManager
import com.mars.asistenciamina.data.models.DescartarNotificacionesRequest
import com.mars.asistenciamina.data.models.ProximosTurnosResponse
import com.mars.asistenciamina.data.models.ResumenNotificacionesDto
import com.mars.asistenciamina.data.models.TrabajadorDto
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Repositorio Offline-First respaldado por Room SQLite.
 * - Siempre consulta y persiste localmente en SQLite.
 * - Cuando hay conexión, descarga de la API y actualiza la base de datos local.
 * - Sin conexión, sirve toda la información directamente desde Room.
 */
object AsistenciaRepository {

    private const val META_TURNOS = "turnos"
    private const val META_TRABAJADORES = "trabajadores"

    private var dao: AsistenciaDao? = null

    fun init(context: Context) {
        if (dao == null) {
            dao = AppDatabase.getInstance(context).asistenciaDao()
        }
    }

    private fun requireDao(): AsistenciaDao {
        return dao ?: throw IllegalStateException("AsistenciaRepository no inicializado. Llama a init(context) primero.")
    }

    // --- TURNOS Y NOTIFICACIONES (DASHBOARD) ---

    data class TurnosLocalData(
        val response: ProximosTurnosResponse,
        val lastSyncTimestamp: Long
    )

    suspend fun getTurnosLocal(): TurnosLocalData? = withContext(Dispatchers.IO) {
        val localDao = dao ?: return@withContext null
        val meta = localDao.getSyncMetadata(META_TURNOS)
        val eventos = localDao.getAllEventosTurnos().map { it.toDto() }

        // Si Room aún no tiene registros, intentar migrar desde SharedPreferences legado si existía
        if (meta == null && eventos.isEmpty()) {
            val legacy = SessionManager.getCachedTurnosResponse()
            if (legacy != null) {
                saveTurnosToRoom(legacy, SessionManager.getCacheTimestamp())
                val descartadas = (localDao.getDescartadasIds() + legacy.descartadas).distinct()
                return@withContext TurnosLocalData(
                    response = legacy.copy(descartadas = descartadas),
                    lastSyncTimestamp = SessionManager.getCacheTimestamp()
                )
            }
            return@withContext null
        }

        val descartadas = localDao.getDescartadasIds()
        val resumen = ResumenNotificacionesDto(
            total = meta?.totalEventos ?: eventos.size,
            hoy = meta?.hoy ?: eventos.count { it.esHoy || it.diasRestantes <= 0 },
            inicianDescansoProximos = meta?.inicianDescansoProximos ?: 0,
            retornanTrabajoProximos = meta?.retornanTrabajoProximos ?: 0,
            ventasOPermisosActivos = meta?.ventasOPermisosActivos ?: 0
        )

        TurnosLocalData(
            response = ProximosTurnosResponse(
                success = true,
                fechaReferencia = meta?.fechaReferencia ?: "",
                diasVentana = meta?.diasVentana ?: 7,
                resumen = resumen,
                descartadas = descartadas,
                eventos = eventos
            ),
            lastSyncTimestamp = meta?.lastSyncTimestamp ?: 0L
        )
    }

    suspend fun syncTurnosFromApi(fechaReferencia: String, diasVentana: Int = 7): TurnosLocalData =
        withContext(Dispatchers.IO) {
            val response = ApiClient.apiService.getProximosTurnos(
                fechaReferencia = fechaReferencia,
                diasVentana = diasVentana
            )
            val now = System.currentTimeMillis()
            saveTurnosToRoom(response, now)
            // Mantener respaldo compatible en SessionManager
            SessionManager.cacheTurnosResponse(response)
            if (response.descartadas.isNotEmpty()) {
                SessionManager.descartarNotificaciones(response.descartadas)
            }

            val descartadasCombinadas = (requireDao().getDescartadasIds() + response.descartadas).distinct()
            TurnosLocalData(
                response = response.copy(descartadas = descartadasCombinadas),
                lastSyncTimestamp = now
            )
        }

    suspend fun saveTurnosToRoom(response: ProximosTurnosResponse, timestamp: Long = System.currentTimeMillis()) =
        withContext(Dispatchers.IO) {
            val localDao = dao ?: return@withContext
            val entities = response.eventos.mapIndexed { index, dto -> dto.toEntity(index) }
            val meta = SyncMetadataEntity(
                key = META_TURNOS,
                fechaReferencia = response.fechaReferencia,
                diasVentana = response.diasVentana,
                totalEventos = response.resumen.total,
                hoy = response.resumen.hoy,
                inicianDescansoProximos = response.resumen.inicianDescansoProximos,
                retornanTrabajoProximos = response.resumen.retornanTrabajoProximos,
                ventasOPermisosActivos = response.resumen.ventasOPermisosActivos,
                lastSyncTimestamp = timestamp
            )
            localDao.replaceAllEventosTurnos(entities, meta)

            if (response.descartadas.isNotEmpty()) {
                localDao.insertDescartadas(
                    response.descartadas.map { NotificacionDescartadaEntity(notificacionId = it) }
                )
            }
        }

    // --- COLABORADORES / TRABAJADORES ---

    data class TrabajadoresLocalData(
        val trabajadores: List<TrabajadorDto>,
        val lastSyncTimestamp: Long
    )

    suspend fun getTrabajadoresLocal(): TrabajadoresLocalData? = withContext(Dispatchers.IO) {
        val localDao = dao ?: return@withContext null
        val meta = localDao.getSyncMetadata(META_TRABAJADORES)
        val rows = localDao.getTrabajadoresConDescansos()

        if (meta == null && rows.isEmpty()) {
            val legacy = SessionManager.getCachedTrabajadoresResponse()
            if (!legacy.isNullOrEmpty()) {
                saveTrabajadoresToRoom(legacy, SessionManager.getCacheTimestamp())
                return@withContext TrabajadoresLocalData(
                    trabajadores = legacy,
                    lastSyncTimestamp = SessionManager.getCacheTimestamp()
                )
            }
            return@withContext null
        }

        TrabajadoresLocalData(
            trabajadores = rows.map { it.toDto() },
            lastSyncTimestamp = meta?.lastSyncTimestamp ?: 0L
        )
    }

    suspend fun syncTrabajadoresFromApi(): TrabajadoresLocalData = withContext(Dispatchers.IO) {
        val response = ApiClient.apiService.getTrabajadores(incluirInactivos = false)
        val now = System.currentTimeMillis()
        saveTrabajadoresToRoom(response.data, now)
        SessionManager.cacheTrabajadoresResponse(response.data)

        TrabajadoresLocalData(
            trabajadores = response.data,
            lastSyncTimestamp = now
        )
    }

    suspend fun saveTrabajadoresToRoom(trabajadores: List<TrabajadorDto>, timestamp: Long = System.currentTimeMillis()) =
        withContext(Dispatchers.IO) {
            val localDao = dao ?: return@withContext
            val trabajadorEntities = trabajadores.map { it.toEntity() }
            val descansoEntities = trabajadores.flatMap { t ->
                t.descansos.map { d -> d.toEntity(t.id) }
            }
            val meta = SyncMetadataEntity(
                key = META_TRABAJADORES,
                totalEventos = trabajadores.size,
                lastSyncTimestamp = timestamp
            )
            localDao.replaceAllTrabajadores(trabajadorEntities, descansoEntities, meta)
        }

    // --- NOTIFICACIONES DESCARTADAS ---

    suspend fun getDescartadasIds(): Set<String> = withContext(Dispatchers.IO) {
        val localDao = dao ?: return@withContext SessionManager.getDescartadasIds()
        (localDao.getDescartadasIds() + SessionManager.getDescartadasIds()).toSet()
    }

    suspend fun descartarNotificaciones(ids: List<String>) = withContext(Dispatchers.IO) {
        SessionManager.descartarNotificaciones(ids)
        dao?.insertDescartadas(ids.map { NotificacionDescartadaEntity(notificacionId = it) })
        try {
            ApiClient.apiService.descartarNotificaciones(DescartarNotificacionesRequest(ids = ids))
        } catch (_: Exception) {
            // Sin red: queda persistido en Room SQLite
        }
    }

    suspend fun restaurarNotificaciones() = withContext(Dispatchers.IO) {
        SessionManager.restaurarNotificaciones()
        dao?.clearDescartadas()
        try {
            ApiClient.apiService.restaurarNotificaciones()
        } catch (_: Exception) {
            // Sin red: queda limpio en Room SQLite
        }
    }

    // --- LIMPIEZA AL CERRAR SESIÓN ---

    suspend fun clearAllLocalData() = withContext(Dispatchers.IO) {
        dao?.clearAllData()
    }
}
