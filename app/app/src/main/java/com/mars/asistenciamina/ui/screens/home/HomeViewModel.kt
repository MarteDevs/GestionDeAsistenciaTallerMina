package com.mars.asistenciamina.ui.screens.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.mars.asistenciamina.data.local.db.AsistenciaRepository
import com.mars.asistenciamina.data.models.EventoNotificacionDto
import com.mars.asistenciamina.data.models.ResumenNotificacionesDto
import com.mars.asistenciamina.data.models.TrabajadorDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

sealed interface HomeUiState {
    data object Loading : HomeUiState
    data class Success(
        val resumen: ResumenNotificacionesDto,
        val eventos: List<EventoNotificacionDto>,
        val trabajadores: List<TrabajadorDto> = emptyList(),
        val fechaReferencia: String,
        val isOffline: Boolean = false,
        val offlineTimestamp: Long = 0L,
        val descartadas: Set<String> = emptySet()
    ) : HomeUiState
    data class Error(val message: String) : HomeUiState
}

class HomeViewModel : ViewModel() {

    private val _uiState = MutableStateFlow<HomeUiState>(HomeUiState.Loading)
    val uiState: StateFlow<HomeUiState> = _uiState.asStateFlow()

    var yaNotificadoEstaSesion: Boolean = false
        private set

    fun marcarNotificado() {
        yaNotificadoEstaSesion = true
    }

    private fun getFechaHoyIso(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.getDefault())
        return sdf.format(Date())
    }

    init {
        cargarDesdeRoomYSincronizar()
    }

    private fun cargarDesdeRoomYSincronizar() {
        viewModelScope.launch {
            val localTurnos = AsistenciaRepository.getTurnosLocal()
            val localTrabajadores = AsistenciaRepository.getTrabajadoresLocal()
            if (localTurnos != null) {
                _uiState.value = HomeUiState.Success(
                    resumen = localTurnos.response.resumen,
                    eventos = localTurnos.response.eventos,
                    trabajadores = localTrabajadores?.trabajadores ?: emptyList(),
                    fechaReferencia = localTurnos.response.fechaReferencia,
                    isOffline = false,
                    offlineTimestamp = localTurnos.lastSyncTimestamp,
                    descartadas = localTurnos.response.descartadas.toSet()
                )
            }
            cargarTurnos()
        }
    }

    fun cargarTurnos(fecha: String? = null) {
        val fechaConsulta = fecha ?: getFechaHoyIso()
        viewModelScope.launch {
            if (_uiState.value !is HomeUiState.Success) {
                val localTurnos = AsistenciaRepository.getTurnosLocal()
                val localTrabajadores = AsistenciaRepository.getTrabajadoresLocal()
                if (localTurnos != null) {
                    _uiState.value = HomeUiState.Success(
                        resumen = localTurnos.response.resumen,
                        eventos = localTurnos.response.eventos,
                        trabajadores = localTrabajadores?.trabajadores ?: emptyList(),
                        fechaReferencia = localTurnos.response.fechaReferencia,
                        isOffline = false,
                        offlineTimestamp = localTurnos.lastSyncTimestamp,
                        descartadas = localTurnos.response.descartadas.toSet()
                    )
                } else {
                    _uiState.value = HomeUiState.Loading
                }
            }

            try {
                // 1. Descargar turnos desde la API y persistir en Room SQLite
                val syncedTurnos = AsistenciaRepository.syncTurnosFromApi(
                    fechaReferencia = fechaConsulta,
                    diasVentana = 7
                )

                // 2. Descargar colaboradores y descansos desde la API y persistir en Room SQLite
                val trabajadoresLista = try {
                    AsistenciaRepository.syncTrabajadoresFromApi().trabajadores
                } catch (_: Exception) {
                    AsistenciaRepository.getTrabajadoresLocal()?.trabajadores ?: emptyList()
                }

                _uiState.value = HomeUiState.Success(
                    resumen = syncedTurnos.response.resumen,
                    eventos = syncedTurnos.response.eventos,
                    trabajadores = trabajadoresLista,
                    fechaReferencia = syncedTurnos.response.fechaReferencia,
                    isOffline = false,
                    offlineTimestamp = syncedTurnos.lastSyncTimestamp,
                    descartadas = syncedTurnos.response.descartadas.toSet()
                )
            } catch (e: Exception) {
                // Sin conexión: servir turnos + colaboradores desde Room SQLite
                val localTurnos = AsistenciaRepository.getTurnosLocal()
                val localTrabajadores = AsistenciaRepository.getTrabajadoresLocal()
                if (localTurnos != null || (localTrabajadores != null && localTrabajadores.trabajadores.isNotEmpty())) {
                    val turnosResp = localTurnos?.response
                    _uiState.value = HomeUiState.Success(
                        resumen = turnosResp?.resumen ?: ResumenNotificacionesDto(),
                        eventos = turnosResp?.eventos ?: emptyList(),
                        trabajadores = localTrabajadores?.trabajadores ?: emptyList(),
                        fechaReferencia = turnosResp?.fechaReferencia ?: fechaConsulta,
                        isOffline = true,
                        offlineTimestamp = localTurnos?.lastSyncTimestamp
                            ?: localTrabajadores?.lastSyncTimestamp
                            ?: 0L,
                        descartadas = turnosResp?.descartadas?.toSet() ?: AsistenciaRepository.getDescartadasIds()
                    )
                } else {
                    _uiState.value = HomeUiState.Error(
                        "Sin conexión y sin datos guardados localmente aún. Conéctate una vez para descargar la información."
                    )
                }
            }
        }
    }

    fun descartarNotificaciones(ids: List<String>) {
        val current = _uiState.value
        if (current is HomeUiState.Success) {
            _uiState.value = current.copy(descartadas = current.descartadas + ids)
        }
        viewModelScope.launch {
            AsistenciaRepository.descartarNotificaciones(ids)
        }
    }

    fun descartarNotificacion(id: String) {
        descartarNotificaciones(listOf(id))
    }

    fun restaurarNotificaciones() {
        val current = _uiState.value
        if (current is HomeUiState.Success) {
            _uiState.value = current.copy(descartadas = emptySet())
        }
        viewModelScope.launch {
            AsistenciaRepository.restaurarNotificaciones()
        }
    }
}
