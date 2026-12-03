package com.mars.asistenciamina.ui.screens.trabajadores

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.mars.asistenciamina.data.local.db.AsistenciaRepository
import com.mars.asistenciamina.data.models.TrabajadorDto
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

sealed interface TrabajadoresUiState {
    data object Loading : TrabajadoresUiState
    data class Success(
        val trabajadores: List<TrabajadorDto>,
        val isOffline: Boolean = false,
        val offlineTimestamp: Long = 0L
    ) : TrabajadoresUiState
    data class Error(val message: String) : TrabajadoresUiState
}

class TrabajadoresViewModel : ViewModel() {

    private val _uiState = MutableStateFlow<TrabajadoresUiState>(TrabajadoresUiState.Loading)
    val uiState: StateFlow<TrabajadoresUiState> = _uiState.asStateFlow()

    init {
        cargarDesdeRoomYSincronizar()
    }

    private fun cargarDesdeRoomYSincronizar() {
        viewModelScope.launch {
            val local = AsistenciaRepository.getTrabajadoresLocal()
            if (local != null && local.trabajadores.isNotEmpty()) {
                _uiState.value = TrabajadoresUiState.Success(
                    trabajadores = local.trabajadores,
                    isOffline = false,
                    offlineTimestamp = local.lastSyncTimestamp
                )
            }
            cargarColaboradores()
        }
    }

    fun cargarColaboradores() {
        viewModelScope.launch {
            if (_uiState.value !is TrabajadoresUiState.Success) {
                val local = AsistenciaRepository.getTrabajadoresLocal()
                if (local != null && local.trabajadores.isNotEmpty()) {
                    _uiState.value = TrabajadoresUiState.Success(
                        trabajadores = local.trabajadores,
                        isOffline = false,
                        offlineTimestamp = local.lastSyncTimestamp
                    )
                } else {
                    _uiState.value = TrabajadoresUiState.Loading
                }
            }

            try {
                // Descargar desde API y persistir en Room SQLite
                val synced = AsistenciaRepository.syncTrabajadoresFromApi()
                _uiState.value = TrabajadoresUiState.Success(
                    trabajadores = synced.trabajadores,
                    isOffline = false,
                    offlineTimestamp = synced.lastSyncTimestamp
                )
            } catch (e: Exception) {
                // Sin conexión: leer directamente desde Room SQLite
                val local = AsistenciaRepository.getTrabajadoresLocal()
                if (local != null && local.trabajadores.isNotEmpty()) {
                    _uiState.value = TrabajadoresUiState.Success(
                        trabajadores = local.trabajadores,
                        isOffline = true,
                        offlineTimestamp = local.lastSyncTimestamp
                    )
                } else {
                    _uiState.value = TrabajadoresUiState.Error(
                        "Sin conexión y sin colaboradores guardados localmente aún. Conéctate una vez para descargar la información."
                    )
                }
            }
        }
    }
}
