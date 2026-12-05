package com.mars.asistenciamina.data.network

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Observador en tiempo real del estado de conectividad del dispositivo.
 * Permite detectar automáticamente cuando vuelve la señal (WiFi / 4G)
 * para auto-sincronizar los datos de Room SQLite sin intervención del usuario.
 */
object NetworkMonitor {

    private var connectivityManager: ConnectivityManager? = null
    private var registered = false

    private val _isConnected = MutableStateFlow(false)
    val isConnected: StateFlow<Boolean> = _isConnected.asStateFlow()

    @Synchronized
    fun init(context: Context) {
        if (connectivityManager == null) {
            connectivityManager = context.applicationContext
                .getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        }

        _isConnected.value = checkCurrentNetwork()

        if (!registered) {
            val cm = connectivityManager ?: return
            try {
                val request = NetworkRequest.Builder()
                    .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    .build()

                cm.registerNetworkCallback(
                    request,
                    object : ConnectivityManager.NetworkCallback() {
                        override fun onAvailable(network: Network) {
                            _isConnected.value = checkCurrentNetwork()
                        }

                        override fun onCapabilitiesChanged(
                            network: Network,
                            networkCapabilities: NetworkCapabilities
                        ) {
                            val valid = networkCapabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                                networkCapabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
                            if (valid) {
                                _isConnected.value = true
                            } else {
                                _isConnected.value = checkCurrentNetwork()
                            }
                        }

                        override fun onLost(network: Network) {
                            _isConnected.value = checkCurrentNetwork()
                        }

                        override fun onUnavailable() {
                            _isConnected.value = false
                        }
                    }
                )
                registered = true
            } catch (_: Exception) {
                // Fallback seguro si el sistema restringe callbacks
            }
        }
    }

    fun isCurrentlyConnected(): Boolean {
        val current = checkCurrentNetwork()
        _isConnected.value = current
        return current
    }

    private fun checkCurrentNetwork(): Boolean {
        val cm = connectivityManager ?: return false
        val activeNetwork = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }
}
