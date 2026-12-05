package com.mars.asistenciamina.ui.screens.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.mars.asistenciamina.data.local.db.AsistenciaRepository
import com.mars.asistenciamina.data.local.db.SyncResult
import com.mars.asistenciamina.data.models.EventoNotificacionDto
import com.mars.asistenciamina.data.models.ResumenNotificacionesDto
import com.mars.asistenciamina.data.models.TrabajadorDto
import com.mars.asistenciamina.data.network.NetworkMonitor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch

sealed interface HomeUiState {
    data object Loading : HomeUiState
    data class Success(
        val resumen: ResumenNotificacionesDto,
        val eventos: List<EventoNotificacionDto>,
        val trabajadores: List<TrabajadorDto> = emptyList(),
        val fechaReferencia: String,
        val isOffline: Boolean = false,
        val isSyncing: Boolean = false,
        val offlineTimestamp: Long = 0L,
        val descartadas: Set<String> = emptySet(),
        val pendingActionsCount: Int = 0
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

    init {
        viewModelScope.launch {
            AsistenciaRepository.migrateLegacyCacheIfNeeded()

            combine(
                AsistenciaRepository.observeDashboardSnapshot(),
                NetworkMonitor.isConnected,
                AsistenciaRepository.isOfflineMode,
                AsistenciaRepository.isSyncing
            ) { snapshot, netConnected, offlineFlag, syncing ->
                when {
                    snapshot.hasData -> HomeUiState.Success(
                        resumen = snapshot.resumen,
                        eventos = snapshot.eventos,
                        trabajadores = snapshot.trabajadores,
                        fechaReferencia = snapshot.fechaReferencia,
                        isOffline = !netConnected || offlineFlag,
                        isSyncing = syncing,
                        offlineTimestamp = snapshot.lastSyncTimestamp,
                        descartadas = snapshot.descartadas,
                        pendingActionsCount = snapshot.pendingActionsCount
                    )
                    syncing -> HomeUiState.Loading
                    !netConnected || offlineFlag -> HomeUiState.Error(
                        "Sin conexión y sin datos guardados localmente aún. Conéctate una vez para descargar la información."
                    )
                    else -> HomeUiState.Loading
                }
            }.collect { newState ->
                _uiState.value = newState
            }
        }

        cargarTurnos()
    }

    fun cargarTurnos(@Suppress("UNUSED_PARAMETER") fecha: String? = null) {
        viewModelScope.launch {
            if (!NetworkMonitor.isCurrentlyConnected()) {
                // Sin conexión: no esperar timeout; Room SQLite ya muestra los datos locales
                val local = AsistenciaRepository.getTurnosLocal()
                if (local == null && _uiState.value !is HomeUiState.Success) {
                    _uiState.value = HomeUiState.Error(
                        "Sin conexión y sin datos guardados localmente aún. Conéctate una vez para descargar la información."
                    )
                }
                return@launch
            }

            when (val res = AsistenciaRepository.syncAll()) {
                is SyncResult.Error -> {
                    if (_uiState.value !is HomeUiState.Success) {
                        _uiState.value = HomeUiState.Error(res.message)
                    }
                }
                SyncResult.Offline -> {
                    if (_uiState.value !is HomeUiState.Success) {
                        _uiState.value = HomeUiState.Error(
                            "No se pudo conectar con el servidor. Verifica tu internet e intenta nuevamente."
                        )
                    }
                }
                SyncResult.Success, SyncResult.Unauthorized -> Unit
            }
        }
    }

    fun descartarNotificaciones(ids: List<String>) {
        viewModelScope.launch {
            AsistenciaRepository.descartarNotificaciones(ids)
        }
    }

    fun descartarNotificacion(id: String) {
        descartarNotificaciones(listOf(id))
    }

    fun restaurarNotificaciones() {
        viewModelScope.launch {
            AsistenciaRepository.restaurarNotificaciones()
        }
    }
}
