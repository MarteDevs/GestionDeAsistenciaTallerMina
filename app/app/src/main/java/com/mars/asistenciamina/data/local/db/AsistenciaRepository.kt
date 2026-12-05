package com.mars.asistenciamina.data.local.db

import android.content.Context
import com.mars.asistenciamina.data.api.ApiClient
import com.mars.asistenciamina.data.local.SessionManager
import com.mars.asistenciamina.data.models.DescartarNotificacionesRequest
import com.mars.asistenciamina.data.models.DetalleEventoDto
import com.mars.asistenciamina.data.models.EventoNotificacionDto
import com.mars.asistenciamina.data.models.ExcepcionRangoRequest
import com.mars.asistenciamina.data.models.ProximosTurnosResponse
import com.mars.asistenciamina.data.models.ResumenNotificacionesDto
import com.mars.asistenciamina.data.models.TrabajadorDto
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import retrofit2.HttpException
import java.io.IOException
import java.time.LocalDate
import java.time.temporal.ChronoUnit

sealed interface SyncResult {
    data object Success : SyncResult
    data object Offline : SyncResult
    data object Unauthorized : SyncResult
    data class Error(val message: String) : SyncResult
}

sealed interface VentaResult {
    data class SyncedOnline(val message: String) : VentaResult
    data class QueuedOffline(val message: String) : VentaResult
    data class Failed(val message: String) : VentaResult
}

data class DashboardRoomSnapshot(
    val hasData: Boolean,
    val resumen: ResumenNotificacionesDto,
    val eventos: List<EventoNotificacionDto>,
    val trabajadores: List<TrabajadorDto>,
    val fechaReferencia: String,
    val descartadas: Set<String>,
    val lastSyncTimestamp: Long,
    val pendingActionsCount: Int
)

data class TrabajadoresRoomSnapshot(
    val trabajadores: List<TrabajadorDto>,
    val lastSyncTimestamp: Long
)

/**
 * Repositorio único Offline-First respaldado por Room SQLite.
 * - La UI observa Flows de Room directamente (siempre actualizada en vivo).
 * - Cuando hay red, sincroniza primero la cola de acciones pendientes (outbox) y luego descarga datos frescos.
 * - Cuando pasan los días sin conexión, recalcula dinámicamente los eventos del dashboard contra LocalDate.now().
 */
object AsistenciaRepository {

    private const val META_TURNOS = "turnos"
    private const val META_TRABAJADORES = "trabajadores"

    const val ACTION_DESCARTAR_NOTIF = "DESCARTAR_NOTIF"
    const val ACTION_RESTAURAR_NOTIF = "RESTAURAR_NOTIF"
    const val ACTION_VENTA_DESCANSO = "VENTA_DESCANSO"

    @Volatile
    private var dao: AsistenciaDao? = null

    private val syncAllMutex = Mutex()
    private val outboxMutex = Mutex()

    private val _isSyncing = MutableStateFlow(false)
    val isSyncing: StateFlow<Boolean> = _isSyncing.asStateFlow()

    private val _isOfflineMode = MutableStateFlow(false)
    val isOfflineMode: StateFlow<Boolean> = _isOfflineMode.asStateFlow()

    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    @Synchronized
    fun init(context: Context) {
        if (dao == null) {
            dao = AppDatabase.getInstance(context.applicationContext).asistenciaDao()
        }
    }

    private fun requireDao(): AsistenciaDao {
        return dao ?: throw IllegalStateException("AsistenciaRepository no inicializado. Llama a init(context) primero.")
    }

    // --- FLOWS REACTIVOS DESDE ROOM SQLITE ---

    fun observeDashboardSnapshot(): Flow<DashboardRoomSnapshot> {
        val localDao = dao ?: return emptyFlow()
        val baseFlow = combine(
            localDao.observeSyncMetadata(META_TURNOS),
            localDao.observeEventosTurnos(),
            localDao.observeTrabajadoresConDescansos(),
            localDao.observeDescartadasIds(),
            localDao.observePendingActionsCount()
        ) { meta, eventosEntities, trabajadoresRel, descartadasList, pendingCount ->
            DashboardBaseData(meta, eventosEntities, trabajadoresRel, descartadasList, pendingCount)
        }

        return combine(baseFlow, localDao.observeAllExcepciones()) { base, excepcionesLocales ->
            buildDashboardSnapshot(
                meta = base.meta,
                eventosEntities = base.eventosEntities,
                trabajadoresRel = base.trabajadoresRel,
                descartadasList = base.descartadasList,
                pendingCount = base.pendingCount,
                excepcionesLocales = excepcionesLocales
            )
        }
            .flowOn(Dispatchers.Default)
            .distinctUntilChanged()
    }

    private data class DashboardBaseData(
        val meta: SyncMetadataEntity?,
        val eventosEntities: List<EventoTurnoEntity>,
        val trabajadoresRel: List<TrabajadorConDescansos>,
        val descartadasList: List<String>,
        val pendingCount: Int
    )

    private fun buildDashboardSnapshot(
        meta: SyncMetadataEntity?,
        eventosEntities: List<EventoTurnoEntity>,
        trabajadoresRel: List<TrabajadorConDescansos>,
        descartadasList: List<String>,
        pendingCount: Int,
        excepcionesLocales: List<ExcepcionLocalEntity>
    ): DashboardRoomSnapshot {
        val trabajadores = trabajadoresRel.map { it.toDto() }
        val eventosBase = eventosEntities.map { it.toDto() }
        val hasData = meta != null || eventosBase.isNotEmpty() || trabajadores.isNotEmpty()

        val hoy = LocalDate.now()
        val hoyStr = hoy.toString()
        val hayCambioDeDia = hasData && trabajadores.isNotEmpty() && meta?.fechaReferencia?.take(10) != hoyStr
        val hayVentasOfflineHoy = hasData && trabajadores.isNotEmpty() && excepcionesLocales.any { it.pendienteSync }

        val (eventosFinales, resumenFinal, fechaRefFinal) = if (hayCambioDeDia || hayVentasOfflineHoy) {
            recalcularEventosOffline(
                hoy = hoy,
                diasVentana = meta?.diasVentana ?: 7,
                trabajadores = trabajadores,
                eventosGuardados = eventosBase,
                excepcionesLocales = excepcionesLocales
            )
        } else {
            val res = ResumenNotificacionesDto(
                total = meta?.totalEventos ?: eventosBase.size,
                hoy = meta?.hoy ?: eventosBase.count { it.esHoy || it.diasRestantes <= 0 },
                inicianDescansoProximos = meta?.inicianDescansoProximos ?: eventosBase.count { it.tipo == "INICIO_DESCANSO" },
                retornanTrabajoProximos = meta?.retornanTrabajoProximos ?: eventosBase.count {
                    it.tipo == "EN_DESCANSO" || it.tipo == "RETORNO_HOY" || it.tipo == "FIN_DESCANSO"
                },
                ventasOPermisosActivos = meta?.ventasOPermisosActivos ?: eventosBase.count { it.tipo == "VENTA_ACTIVA" }
            )
            Triple(eventosBase, res, meta?.fechaReferencia?.ifBlank { hoyStr } ?: hoyStr)
        }

        return DashboardRoomSnapshot(
            hasData = hasData,
            resumen = resumenFinal,
            eventos = eventosFinales,
            trabajadores = trabajadores,
            fechaReferencia = fechaRefFinal,
            descartadas = (descartadasList + SessionManager.getDescartadasIds()).toSet(),
            lastSyncTimestamp = meta?.lastSyncTimestamp ?: 0L,
            pendingActionsCount = pendingCount
        )
    }

    fun observeTrabajadoresSnapshot(): Flow<TrabajadoresRoomSnapshot> {
        val localDao = dao ?: return emptyFlow()
        return combine(
            localDao.observeTrabajadoresConDescansos(),
            localDao.observeSyncMetadata(META_TRABAJADORES)
        ) { rows, meta ->
            TrabajadoresRoomSnapshot(
                trabajadores = rows.map { it.toDto() },
                lastSyncTimestamp = meta?.lastSyncTimestamp ?: 0L
            )
        }
            .flowOn(Dispatchers.Default)
            .distinctUntilChanged()
    }

    fun observeExcepcionesTrabajador(trabajadorId: Int): Flow<List<ExcepcionLocalEntity>> {
        val localDao = dao ?: return emptyFlow()
        return localDao.observeExcepcionesPorTrabajador(trabajadorId)
    }

    // --- MIGRACIÓN DESDE LEGADO SHARED PREFERENCES (si existiera antes de Room) ---

    suspend fun migrateLegacyCacheIfNeeded() = withContext(Dispatchers.IO) {
        val localDao = dao ?: return@withContext
        val metaTurnos = localDao.getSyncMetadata(META_TURNOS)
        if (metaTurnos == null && localDao.getAllEventosTurnos().isEmpty()) {
            SessionManager.getCachedTurnosResponse()?.let { legacy ->
                saveTurnosToRoom(legacy, SessionManager.getCacheTimestamp(), reconcileDescartadas = false)
            }
        }
        val metaTrab = localDao.getSyncMetadata(META_TRABAJADORES)
        if (metaTrab == null && localDao.getTrabajadoresConDescansos().isEmpty()) {
            SessionManager.getCachedTrabajadoresResponse()?.let { legacy ->
                if (legacy.isNotEmpty()) {
                    saveTrabajadoresToRoom(legacy, SessionManager.getCacheTimestamp())
                }
            }
        }
        SessionManager.clearLegacyDataCache()
    }

    // --- SINCRONIZACIÓN UNIFICADA (OUTBOX + DESCARGA API -> ROOM) ---

    suspend fun syncAll(diasVentana: Int = 7): SyncResult = withContext(Dispatchers.IO) {
        if (!SessionManager.isLoggedIn()) {
            return@withContext SyncResult.Unauthorized
        }

        syncAllMutex.withLock {
            if (!SessionManager.isLoggedIn()) {
                return@withContext SyncResult.Unauthorized
            }
            _isSyncing.value = true
            try {
                // 1. Subir acciones pendientes realizadas offline (descartes, restauraciones, ventas)
                val outboxResult = flushPendingActionsInternal()
                if (outboxResult is SyncResult.Unauthorized) {
                    SessionManager.clearSession()
                    clearAllLocalDataLocked()
                    return@withContext SyncResult.Unauthorized
                }

                // 2. Descargar colaboradores y sus descansos 30x10
                val trabResp = ApiClient.apiService.getTrabajadores(incluirInactivos = false)
                val now = System.currentTimeMillis()
                saveTrabajadoresToRoom(trabResp.data, now)

                // 3. Descargar eventos/turnos próximos desde el servidor
                val hoyIso = LocalDate.now().toString()
                val turnosResp = ApiClient.apiService.getProximosTurnos(
                    fechaReferencia = hoyIso,
                    diasVentana = diasVentana
                )

                // Guardado + reconciliación atómica respecto al outbox de notificaciones
                outboxMutex.withLock {
                    val pendingNotif = requireDao().getPendingNotifActionsCount()
                    val shouldReconcile = pendingNotif == 0
                    saveTurnosToRoom(
                        response = turnosResp,
                        timestamp = now,
                        reconcileDescartadas = shouldReconcile
                    )
                    if (shouldReconcile) {
                        SessionManager.replaceDescartadasIds(turnosResp.descartadas)
                    }
                }

                _isOfflineMode.value = false
                SyncResult.Success
            } catch (e: CancellationException) {
                throw e
            } catch (e: HttpException) {
                when (e.code()) {
                    401, 403 -> {
                        SessionManager.clearSession()
                        clearAllLocalDataLocked()
                        SyncResult.Unauthorized
                    }
                    in 500..599 -> {
                        _isOfflineMode.value = true
                        SyncResult.Offline
                    }
                    else -> SyncResult.Error("Error del servidor (HTTP ${e.code()})")
                }
            } catch (_: IOException) {
                _isOfflineMode.value = true
                SyncResult.Offline
            } catch (_: Exception) {
                _isOfflineMode.value = true
                SyncResult.Offline
            } finally {
                _isSyncing.value = false
            }
        }
    }

    private suspend fun flushPendingActionsInternal(): SyncResult = outboxMutex.withLock {
        val localDao = dao ?: return@withLock SyncResult.Success
        val actions = localDao.getAllPendingActions()
        for (action in actions) {
            try {
                when (action.tipo) {
                    ACTION_RESTAURAR_NOTIF -> {
                        ApiClient.apiService.restaurarNotificaciones()
                        localDao.deletePendingActionById(action.localId)
                    }
                    ACTION_DESCARTAR_NOTIF -> {
                        val ids = json.decodeFromString<List<String>>(action.payloadJson)
                        if (ids.isNotEmpty()) {
                            ApiClient.apiService.descartarNotificaciones(
                                DescartarNotificacionesRequest(ids = ids)
                            )
                        }
                        localDao.deletePendingActionById(action.localId)
                    }
                    ACTION_VENTA_DESCANSO -> {
                        val req = json.decodeFromString<ExcepcionRangoRequest>(action.payloadJson)
                        ApiClient.apiService.registrarExcepcionRango(req)
                        localDao.markExcepcionesSynced(req.trabajadorId, req.fechas)
                        localDao.deletePendingActionById(action.localId)
                    }
                    else -> localDao.deletePendingActionById(action.localId)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: HttpException) {
                when (e.code()) {
                    401 -> return@withLock SyncResult.Unauthorized
                    // Error de regla de negocio definitiva: revertir si era venta optimista y retirar de cola
                    400, 403, 404, 409 -> {
                        if (action.tipo == ACTION_VENTA_DESCANSO) {
                            runCatching {
                                val req = json.decodeFromString<ExcepcionRangoRequest>(action.payloadJson)
                                localDao.deletePendingExcepciones(req.trabajadorId, req.fechas)
                            }
                        }
                        localDao.deletePendingActionById(action.localId)
                    }
                    else -> return@withLock SyncResult.Offline
                }
            } catch (_: IOException) {
                return@withLock SyncResult.Offline
            } catch (_: Exception) {
                // Error inesperado de deserialización u otro: no dejar cola atascada pero respetar ventas válidas
                if (action.tipo == ACTION_VENTA_DESCANSO) {
                    runCatching {
                        val req = json.decodeFromString<ExcepcionRangoRequest>(action.payloadJson)
                        localDao.deletePendingExcepciones(req.trabajadorId, req.fechas)
                    }
                }
                localDao.deletePendingActionById(action.localId)
            }
        }
        SyncResult.Success
    }

    suspend fun saveTurnosToRoom(
        response: ProximosTurnosResponse,
        timestamp: Long = System.currentTimeMillis(),
        reconcileDescartadas: Boolean = false
    ) = withContext(Dispatchers.IO) {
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
        val serverDescartadas = response.descartadas.map { NotificacionDescartadaEntity(notificacionId = it) }
        localDao.replaceAllEventosTurnos(
            eventos = entities,
            metadata = meta,
            reconcileDescartadas = reconcileDescartadas,
            serverDescartadas = serverDescartadas
        )
    }

    suspend fun saveTrabajadoresToRoom(
        trabajadores: List<TrabajadorDto>,
        timestamp: Long = System.currentTimeMillis()
    ) = withContext(Dispatchers.IO) {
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

    // --- LECTURAS PUNTUALES (WORKER / FALLBACK) ---

    suspend fun getTurnosLocal(): ProximosTurnosResponse? = withContext(Dispatchers.IO) {
        val localDao = dao ?: return@withContext null
        val meta = localDao.getSyncMetadata(META_TURNOS)
        val eventosBase = localDao.getAllEventosTurnos().map { it.toDto() }
        val trabajadores = localDao.getTrabajadoresConDescansos().map { it.toDto() }
        if (meta == null && eventosBase.isEmpty() && trabajadores.isEmpty()) {
            return@withContext null
        }

        val excepcionesLoc = localDao.getAllExcepciones()
        val hoy = LocalDate.now()
        val hoyStr = hoy.toString()
        val recalcular = trabajadores.isNotEmpty() &&
            (meta?.fechaReferencia?.take(10) != hoyStr || excepcionesLoc.any { it.pendienteSync })

        val (eventosFinales, resumenFinal, fechaRefFinal) = if (recalcular) {
            recalcularEventosOffline(
                hoy = hoy,
                diasVentana = meta?.diasVentana ?: 7,
                trabajadores = trabajadores,
                eventosGuardados = eventosBase,
                excepcionesLocales = excepcionesLoc
            )
        } else {
            val res = ResumenNotificacionesDto(
                total = meta?.totalEventos ?: eventosBase.size,
                hoy = meta?.hoy ?: eventosBase.count { it.esHoy || it.diasRestantes <= 0 },
                inicianDescansoProximos = meta?.inicianDescansoProximos ?: 0,
                retornanTrabajoProximos = meta?.retornanTrabajoProximos ?: 0,
                ventasOPermisosActivos = meta?.ventasOPermisosActivos ?: 0
            )
            Triple(eventosBase, res, meta?.fechaReferencia?.ifBlank { hoyStr } ?: hoyStr)
        }

        ProximosTurnosResponse(
            success = true,
            fechaReferencia = fechaRefFinal,
            diasVentana = meta?.diasVentana ?: 7,
            resumen = resumenFinal,
            descartadas = (localDao.getDescartadasIds() + SessionManager.getDescartadasIds()).distinct(),
            eventos = eventosFinales
        )
    }

    // --- NOTIFICACIONES DESCARTADAS / RESTAURADAS (CON OUTBOX OFFLINE) ---

    suspend fun getDescartadasIds(): Set<String> = withContext(Dispatchers.IO) {
        val localDao = dao ?: return@withContext SessionManager.getDescartadasIds()
        (localDao.getDescartadasIds() + SessionManager.getDescartadasIds()).toSet()
    }

    suspend fun descartarNotificaciones(ids: List<String>) = withContext(Dispatchers.IO + NonCancellable) {
        if (ids.isEmpty()) return@withContext
        outboxMutex.withLock {
            SessionManager.descartarNotificaciones(ids)
            val localDao = dao
            localDao?.insertDescartadas(ids.map { NotificacionDescartadaEntity(notificacionId = it) })
            localDao?.insertPendingAction(
                PendingSyncActionEntity(
                    tipo = ACTION_DESCARTAR_NOTIF,
                    payloadJson = json.encodeToString(ids)
                )
            )
        }
        flushPendingActionsInternal()
    }

    suspend fun restaurarNotificaciones() = withContext(Dispatchers.IO + NonCancellable) {
        outboxMutex.withLock {
            SessionManager.restaurarNotificaciones()
            dao?.queueRestaurarNotificaciones(
                PendingSyncActionEntity(
                    tipo = ACTION_RESTAURAR_NOTIF,
                    payloadJson = "{}"
                )
            )
        }
        flushPendingActionsInternal()
    }

    // --- DETALLE DE BLOQUE Y VENTA DE DESCANSO (ONLINE + OFFLINE) ---

    suspend fun refreshBloqueDescanso(
        trabajadorId: Int,
        fechaInicioBloque: String,
        fechaFinBloque: String
    ) = withContext(Dispatchers.IO) {
        val localDao = dao ?: return@withContext
        syncAllMutex.withLock {
            try {
                // Subir antes cualquier venta offline pendiente para no pisarla con caché vieja
                if (localDao.getPendingVentasCount() > 0) {
                    flushPendingActionsInternal()
                }
                val resp = ApiClient.apiService.getDetalleBloqueDescanso(
                    trabajadorId = trabajadorId,
                    fecha = fechaInicioBloque
                )
                if (resp.esDescansoBase) {
                    val nuevas = resp.dias
                        .filter { it.estado == "VD" || it.estado == "P" }
                        .map { d ->
                            ExcepcionLocalEntity(
                                key = "${trabajadorId}_${d.fecha}",
                                trabajadorId = trabajadorId,
                                fecha = d.fecha,
                                tipo = if (d.estado == "VD") "VENTA_DESCANSO" else "PERMISO",
                                motivo = d.motivo,
                                pendienteSync = false
                            )
                        }
                    localDao.replaceSyncedExcepcionesEnRango(
                        trabajadorId = trabajadorId,
                        desde = fechaInicioBloque,
                        hasta = fechaFinBloque,
                        items = nuevas
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // Sin red: las excepciones cacheadas en Room permanecen intactas
            }
        }
    }

    suspend fun registrarVentaDescanso(request: ExcepcionRangoRequest): VentaResult =
        withContext(Dispatchers.IO + NonCancellable) {
            val localDao = dao
            val locales = request.fechas.map { f ->
                ExcepcionLocalEntity(
                    key = "${request.trabajadorId}_$f",
                    trabajadorId = request.trabajadorId,
                    fecha = f,
                    tipo = request.tipo,
                    motivo = request.motivo,
                    pendienteSync = true
                )
            }
            localDao?.insertExcepcionesLocales(locales)

            try {
                val res = ApiClient.apiService.registrarExcepcionRango(request)
                localDao?.markExcepcionesSynced(request.trabajadorId, request.fechas)
                syncAll()
                VentaResult.SyncedOnline(
                    res.message.ifBlank { "¡${request.fechas.size} días guardados como Venta (VD)!" }
                )
            } catch (e: HttpException) {
                val errMsg = parseHttpErrorMessage(e) ?: "No se pudo registrar la venta (HTTP ${e.code()})."
                if (e.code() in 400..499) {
                    // Error de validación o permiso real: revertir marcado optimista de Room
                    localDao?.deletePendingExcepciones(request.trabajadorId, request.fechas)
                    if (e.code() == 401) {
                        SessionManager.clearSession()
                        clearAllLocalData()
                    }
                    VentaResult.Failed(errMsg)
                } else {
                    // Error 5xx: encolar para reintento automático
                    localDao?.insertPendingAction(
                        PendingSyncActionEntity(
                            tipo = ACTION_VENTA_DESCANSO,
                            payloadJson = json.encodeToString(request)
                        )
                    )
                    VentaResult.QueuedOffline("Servidor ocupado. Guardado localmente para sincronizar automático.")
                }
            } catch (_: IOException) {
                // Sin conexión: encolar en Room para sincronizar al volver internet
                localDao?.insertPendingAction(
                    PendingSyncActionEntity(
                        tipo = ACTION_VENTA_DESCANSO,
                        payloadJson = json.encodeToString(request)
                    )
                )
                VentaResult.QueuedOffline("Sin conexión: guardado en SQLite local y se enviará al recuperar señal.")
            } catch (e: Exception) {
                localDao?.deletePendingExcepciones(request.trabajadorId, request.fechas)
                VentaResult.Failed(e.localizedMessage ?: "Error inesperado al registrar venta.")
            }
        }

    private fun parseHttpErrorMessage(e: HttpException): String? {
        return try {
            val body = e.response()?.errorBody()?.string() ?: return null
            Regex(""""error"\s*:\s*"([^"]+)"""").find(body)?.groupValues?.getOrNull(1)
        } catch (_: Exception) {
            null
        }
    }

    // --- RECÁLCULO DINÁMICO OFFLINE CUANDO CAMBIA EL DÍA O HAY VENTAS OFFLINE ---

    private fun recalcularEventosOffline(
        hoy: LocalDate,
        diasVentana: Int,
        trabajadores: List<TrabajadorDto>,
        eventosGuardados: List<EventoNotificacionDto>,
        excepcionesLocales: List<ExcepcionLocalEntity>
    ): Triple<List<EventoNotificacionDto>, ResumenNotificacionesDto, String> {
        val hoyStr = hoy.toString()
        val limite = hoy.plusDays(diasVentana.toLong())

        val ventasHoyPorTrabajador = mutableSetOf<Int>()
        val eventosEspecialesVigentes = mutableListOf<EventoNotificacionDto>()

        eventosGuardados
            .filter { it.tipo == "VENTA_ACTIVA" || it.tipo == "PERMISO_ACTIVO" }
            .forEach { ev ->
                val f = runCatching { LocalDate.parse(ev.fecha.take(10)) }.getOrNull() ?: return@forEach
                if (!f.isBefore(hoy) && !f.isAfter(limite)) {
                    val diff = ChronoUnit.DAYS.between(hoy, f).toInt()
                    if (ev.tipo == "VENTA_ACTIVA" && diff == 0) {
                        ventasHoyPorTrabajador.add(ev.trabajadorId)
                    }
                    val nuevaDesc = if (ev.tipo == "VENTA_ACTIVA") {
                        if (diff == 0) "${ev.trabajadorNombre} tiene venta de descanso activa hoy (${ev.fecha})."
                        else "${ev.trabajadorNombre} tiene venta de descanso en $diff días (${ev.fecha})."
                    } else {
                        if (diff == 0) "${ev.trabajadorNombre} tiene permiso programado hoy (${ev.fecha})."
                        else "${ev.trabajadorNombre} tiene permiso en $diff días (${ev.fecha})."
                    }
                    eventosEspecialesVigentes.add(
                        ev.copy(
                            diasRestantes = diff,
                            esHoy = diff == 0,
                            descripcion = nuevaDesc
                        )
                    )
                }
            }

        val trabajadoresById = trabajadores.associateBy { it.id }
        excepcionesLocales.forEach { exc ->
            val f = runCatching { LocalDate.parse(exc.fecha.take(10)) }.getOrNull() ?: return@forEach
            if (!f.isBefore(hoy) && !f.isAfter(limite) && exc.tipo == "VENTA_DESCANSO") {
                val diff = ChronoUnit.DAYS.between(hoy, f).toInt()
                if (diff == 0) ventasHoyPorTrabajador.add(exc.trabajadorId)
                val trab = trabajadoresById[exc.trabajadorId]
                val idEsperado = "venta-${exc.trabajadorId}-${exc.fecha}"
                if (trab != null && eventosEspecialesVigentes.none { it.id == idEsperado }) {
                    eventosEspecialesVigentes.add(
                        EventoNotificacionDto(
                            id = idEsperado,
                            tipo = "VENTA_ACTIVA",
                            trabajadorId = trab.id,
                            trabajadorNombre = trab.nombres,
                            area = trab.area,
                            fecha = exc.fecha,
                            diasRestantes = diff,
                            descripcion = if (diff == 0) {
                                "${trab.nombres} tiene venta de descanso activa hoy (${exc.fecha})."
                            } else {
                                "${trab.nombres} tiene venta de descanso en $diff días (${exc.fecha})."
                            },
                            esHoy = diff == 0,
                            detalle = DetalleEventoDto(
                                fechaInicio = exc.fecha,
                                motivo = exc.motivo
                            )
                        )
                    )
                }
            }
        }

        val eventosCalculados = mutableListOf<EventoNotificacionDto>()

        for (t in trabajadores) {
            if (!t.activo) continue
            for (dp in t.descansos) {
                val fi = runCatching { LocalDate.parse(dp.fechaInicio.take(10)) }.getOrNull() ?: continue
                val ff = runCatching { LocalDate.parse(dp.fechaFin.take(10)) }.getOrNull() ?: continue
                val fiStr = fi.toString()
                val ffStr = ff.toString()
                val subida = ff.plusDays(1)
                val subidaStr = subida.toString()

                // CASO 0: Terminó ayer, ingresa hoy a trabajar en mina
                if (subida == hoy) {
                    eventosCalculados.add(
                        EventoNotificacionDto(
                            id = "retorno-hoy-${t.id}-$subidaStr",
                            tipo = "RETORNO_HOY",
                            trabajadorId = t.id,
                            trabajadorNombre = t.nombres,
                            area = t.area,
                            fecha = subidaStr,
                            diasRestantes = 0,
                            descripcion = "${t.nombres} ya está en mina trabajando hoy ($subidaStr).",
                            esHoy = true,
                            detalle = DetalleEventoDto(
                                fechaInicio = fiStr,
                                fechaFin = ffStr,
                                fechaRetorno = subidaStr,
                                cantidadDias = dp.diasTotales
                            )
                        )
                    )
                    continue
                }

                // CASO 1: Actualmente en descanso
                if (!hoy.isBefore(fi) && !hoy.isAfter(ff)) {
                    if (ventasHoyPorTrabajador.contains(t.id)) continue
                    val diasParaFin = ChronoUnit.DAYS.between(hoy, ff).toInt()
                    eventosCalculados.add(
                        EventoNotificacionDto(
                            id = "descanso-activo-${t.id}-$fiStr",
                            tipo = "EN_DESCANSO",
                            trabajadorId = t.id,
                            trabajadorNombre = t.nombres,
                            area = t.area,
                            fecha = subidaStr,
                            diasRestantes = diasParaFin,
                            descripcion = if (diasParaFin == 0) {
                                "${t.nombres} retorna a mina mañana ($subidaStr)."
                            } else {
                                "${t.nombres} retorna a mina el $subidaStr (en ${diasParaFin + 1} días)."
                            },
                            esHoy = diasParaFin == 0,
                            detalle = DetalleEventoDto(
                                fechaInicio = fiStr,
                                fechaFin = ffStr,
                                fechaRetorno = subidaStr,
                                cantidadDias = dp.diasTotales
                            )
                        )
                    )
                    continue
                }

                // CASO 2: Próxima salida a descanso dentro de la ventana
                if (fi.isAfter(hoy) && !fi.isAfter(limite)) {
                    val diffDias = ChronoUnit.DAYS.between(hoy, fi).toInt()
                    eventosCalculados.add(
                        EventoNotificacionDto(
                            id = "descanso-inicio-${t.id}-$fiStr",
                            tipo = "INICIO_DESCANSO",
                            trabajadorId = t.id,
                            trabajadorNombre = t.nombres,
                            area = t.area,
                            fecha = fiStr,
                            diasRestantes = diffDias,
                            descripcion = when (diffDias) {
                                0 -> "${t.nombres} sale a descanso hoy ($fiStr)."
                                1 -> "${t.nombres} sale a descanso mañana ($fiStr)."
                                else -> "${t.nombres} sale a descanso el $fiStr (en $diffDias días)."
                            },
                            esHoy = diffDias == 0,
                            detalle = DetalleEventoDto(
                                fechaInicio = fiStr,
                                fechaFin = ffStr,
                                cantidadDias = dp.diasTotales
                            )
                        )
                    )
                }
            }
        }

        val todos = (eventosCalculados + eventosEspecialesVigentes)
            .sortedWith(compareBy<EventoNotificacionDto> { it.diasRestantes }.thenBy { it.trabajadorNombre })

        val resumen = ResumenNotificacionesDto(
            total = todos.size,
            hoy = todos.count { it.diasRestantes == 0 },
            inicianDescansoProximos = todos.count { it.tipo == "INICIO_DESCANSO" },
            retornanTrabajoProximos = todos.count { it.tipo == "EN_DESCANSO" || it.tipo == "RETORNO_HOY" },
            ventasOPermisosActivos = todos.count { it.tipo == "VENTA_ACTIVA" }
        )
        return Triple(todos, resumen, hoyStr)
    }

    // --- LIMPIEZA AL CERRAR SESIÓN ---

    private suspend fun clearAllLocalDataLocked() {
        _isOfflineMode.value = false
        dao?.clearAllData()
    }

    suspend fun clearAllLocalData() = withContext(Dispatchers.IO + NonCancellable) {
        syncAllMutex.withLock {
            outboxMutex.withLock {
                clearAllLocalDataLocked()
            }
        }
    }
}
