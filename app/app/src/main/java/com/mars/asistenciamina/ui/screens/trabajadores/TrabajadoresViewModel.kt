package com.mars.asistenciamina.ui.screens.trabajadores

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.mars.asistenciamina.data.local.db.AsistenciaRepository
import com.mars.asistenciamina.data.local.db.SyncResult
import com.mars.asistenciamina.data.models.TrabajadorDto
import com.mars.asistenciamina.data.network.NetworkMonitor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch

sealed interface TrabajadoresUiState {
    data object Loading : TrabajadoresUiState
    data class Success(
        val trabajadores: List<TrabajadorDto>,
        val isOffline: Boolean = false,
        val isSyncing: Boolean = false,
        val offlineTimestamp: Long = 0L
    ) : TrabajadoresUiState
    data class Error(val message: String) : TrabajadoresUiState
}

class TrabajadoresViewModel : ViewModel() {

    private val _uiState = MutableStateFlow<TrabajadoresUiState>(TrabajadoresUiState.Loading)
    val uiState: StateFlow<TrabajadoresUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            AsistenciaRepository.migrateLegacyCacheIfNeeded()

            combine(
                AsistenciaRepository.observeTrabajadoresSnapshot(),
                NetworkMonitor.isConnected,
                AsistenciaRepository.isOfflineMode,
                AsistenciaRepository.isSyncing
            ) { snapshot, netConnected, offlineFlag, syncing ->
                val hasData = snapshot.trabajadores.isNotEmpty() || snapshot.lastSyncTimestamp > 0L
                when {
                    hasData -> TrabajadoresUiState.Success(
                        trabajadores = snapshot.trabajadores,
                        isOffline = !netConnected || offlineFlag,
                        isSyncing = syncing,
                        offlineTimestamp = snapshot.lastSyncTimestamp
                    )
                    syncing -> TrabajadoresUiState.Loading
                    !netConnected || offlineFlag -> TrabajadoresUiState.Error(
                        "Sin conexión y sin colaboradores guardados localmente aún. Conéctate una vez para descargar la información."
                    )
                    else -> TrabajadoresUiState.Loading
                }
            }.collect { newState ->
                _uiState.value = newState
            }
        }

        cargarColaboradores()
    }

    fun cargarColaboradores() {
        viewModelScope.launch {
            if (!NetworkMonitor.isCurrentlyConnected()) {
                if (_uiState.value !is TrabajadoresUiState.Success) {
                    _uiState.value = TrabajadoresUiState.Error(
                        "Sin conexión y sin colaboradores guardados localmente aún. Conéctate una vez para descargar la información."
                    )
                }
                return@launch
            }

            when (val res = AsistenciaRepository.syncAll()) {
                is SyncResult.Error -> {
                    if (_uiState.value !is TrabajadoresUiState.Success) {
                        _uiState.value = TrabajadoresUiState.Error(res.message)
                    }
                }
                SyncResult.Offline -> {
                    if (_uiState.value !is TrabajadoresUiState.Success) {
                        _uiState.value = TrabajadoresUiState.Error(
                            "No se pudo conectar con el servidor para obtener colaboradores."
                        )
                    }
                }
                SyncResult.Success, SyncResult.Unauthorized -> Unit
            }
        }
    }
}
