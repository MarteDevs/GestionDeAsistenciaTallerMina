package com.mars.asistenciamina.ui.screens.login

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.mars.asistenciamina.data.api.ApiClient
import com.mars.asistenciamina.data.local.SessionManager
import com.mars.asistenciamina.data.models.LoginRequest
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import retrofit2.HttpException
import java.io.IOException

data class LoginUiState(
    val identificador: String = "",
    val password: String = "",
    val isLoading: Boolean = false,
    val errorMessage: String? = null,
    val isSuccess: Boolean = false
)

class LoginViewModel : ViewModel() {

    private val _uiState = MutableStateFlow(LoginUiState())
    val uiState: StateFlow<LoginUiState> = _uiState.asStateFlow()

    fun onIdentificadorChange(nuevo: String) {
        _uiState.update { it.copy(identificador = nuevo, errorMessage = null) }
    }

    fun onPasswordChange(nuevo: String) {
        _uiState.update { it.copy(password = nuevo, errorMessage = null) }
    }

    fun consumeSuccess() {
        _uiState.update { it.copy(isSuccess = false) }
    }

    fun login() {
        val ident = _uiState.value.identificador.trim()
        val pass = _uiState.value.password.trim()

        if (ident.isBlank() || pass.isBlank()) {
            _uiState.update { it.copy(errorMessage = "Por favor ingresa tu usuario o correo y contraseña.") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            try {
                val res = ApiClient.apiService.login(LoginRequest(identificador = ident, password = pass))
                if (res.success && res.data != null) {
                    // Guardar sesión persistente (permanecerá activa incluso sin conexión a internet)
                    SessionManager.saveSession(res.data.token, res.data.usuario)
                    _uiState.update { LoginUiState() }
                } else {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            errorMessage = res.error ?: "Credenciales inválidas."
                        )
                    }
                }
            } catch (e: HttpException) {
                val serverError = try {
                    val body = e.response()?.errorBody()?.string()
                    Regex(""""error"\s*:\s*"([^"]+)"""").find(body ?: "")?.groupValues?.getOrNull(1)
                } catch (_: Exception) {
                    null
                }
                val msg = when (e.code()) {
                    401 -> serverError ?: "Usuario o contraseña incorrectos."
                    403 -> serverError ?: "Tu cuenta está pendiente de aprobación o desactivada."
                    400 -> serverError ?: "Completa usuario y contraseña."
                    else -> serverError ?: "Error del servidor (HTTP ${e.code()})."
                }
                _uiState.update { it.copy(isLoading = false, errorMessage = msg) }
            } catch (_: IOException) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        errorMessage = "Sin conexión a internet. Necesitas red la primera vez para iniciar sesión."
                    )
                }
            } catch (_: Exception) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        errorMessage = "No se pudo conectar con https://asistenciamina.duckdns.org"
                    )
                }
            }
        }
    }
}
