package com.mars.asistenciamina

import android.Manifest
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.People
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.mars.asistenciamina.data.local.SessionManager
import com.mars.asistenciamina.data.local.db.AsistenciaRepository
import com.mars.asistenciamina.data.models.TrabajadorDto
import com.mars.asistenciamina.data.network.NetworkMonitor
import com.mars.asistenciamina.ui.screens.detalle.DetalleTrabajadorScreen
import com.mars.asistenciamina.ui.screens.home.HomeScreen
import com.mars.asistenciamina.ui.screens.login.LoginScreen
import com.mars.asistenciamina.ui.screens.trabajadores.TrabajadoresScreen
import com.mars.asistenciamina.ui.theme.Amber400
import com.mars.asistenciamina.ui.theme.Amber500
import com.mars.asistenciamina.ui.theme.AsistenciaMinaTheme
import com.mars.asistenciamina.ui.theme.Slate400
import com.mars.asistenciamina.ui.theme.Slate900
import com.mars.asistenciamina.ui.theme.Slate950
import com.mars.asistenciamina.util.NotificationHelper
import com.mars.asistenciamina.worker.RelevosSyncWorker
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.concurrent.TimeUnit

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SessionManager.init(this)
        AsistenciaRepository.init(this)
        NetworkMonitor.init(this)
        NotificationHelper.createNotificationChannel(this)
        if (SessionManager.isLoggedIn()) {
            scheduleBackgroundRelevosWorker(this)
        }
        enableEdgeToEdge()
        setContent {
            AsistenciaMinaTheme(darkTheme = true) {
                AsistenciaMinaApp()
            }
        }
    }

    companion object {
        fun scheduleBackgroundRelevosWorker(context: android.content.Context, triggerImmediate: Boolean = false) {
            try {
                val constraints = Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()

                val syncRequest = PeriodicWorkRequestBuilder<RelevosSyncWorker>(
                    repeatInterval = 6,
                    repeatIntervalTimeUnit = TimeUnit.HOURS
                )
                    .setConstraints(constraints)
                    .build()

                val wm = WorkManager.getInstance(context.applicationContext)
                wm.enqueueUniquePeriodicWork(
                    RelevosSyncWorker.WORK_NAME,
                    ExistingPeriodicWorkPolicy.KEEP,
                    syncRequest
                )

                if (triggerImmediate) {
                    val oneTime = OneTimeWorkRequestBuilder<RelevosSyncWorker>()
                        .setConstraints(constraints)
                        .build()
                    wm.enqueueUniqueWork(
                        "${RelevosSyncWorker.WORK_NAME}_Immediate",
                        ExistingWorkPolicy.REPLACE,
                        oneTime
                    )
                }
            } catch (e: Exception) {
                android.util.Log.e("MainActivity", "Error configurando WorkManager: ${e.message}")
            }
        }

        fun cancelBackgroundRelevosWorker(context: android.content.Context) {
            try {
                val wm = WorkManager.getInstance(context.applicationContext)
                wm.cancelUniqueWork(RelevosSyncWorker.WORK_NAME)
                wm.cancelUniqueWork("${RelevosSyncWorker.WORK_NAME}_Immediate")
            } catch (_: Exception) {
            }
        }
    }
}

enum class NavigationTab(
    val label: String,
    val icon: ImageVector
) {
    HOME("Turnos Hoy", Icons.Default.Home),
    EQUIPO("Colaboradores", Icons.Default.People)
}

private val appJson = Json {
    ignoreUnknownKeys = true
    coerceInputValues = true
}

@Composable
fun AsistenciaMinaApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val lifecycleOwner = LocalLifecycleOwner.current

    // Estado reactivo global de sesión (persiste sin red y reacciona ante 401/logout)
    val isAuthenticated by SessionManager.isAuthenticatedFlow.collectAsState()
    val isConnected by NetworkMonitor.isConnected.collectAsState()

    var currentTab by rememberSaveable { mutableStateOf(NavigationTab.HOME) }
    var selectedTrabajadorJson by rememberSaveable { mutableStateOf<String?>(null) }

    val selectedTrabajador = remember(selectedTrabajadorJson) {
        selectedTrabajadorJson?.let {
            try {
                appJson.decodeFromString<TrabajadorDto>(it)
            } catch (e: Exception) {
                null
            }
        }
    }

    // Solicitar permisos de notificación en Android 13+ (TIRAMISU)
    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { _ -> }

    LaunchedEffect(Unit) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    // Al autenticarse: reiniciar navegación a HOME y asegurar WorkManager periódico/inmediato
    LaunchedEffect(isAuthenticated) {
        if (isAuthenticated) {
            currentTab = NavigationTab.HOME
            selectedTrabajadorJson = null
            MainActivity.scheduleBackgroundRelevosWorker(context, triggerImmediate = true)
        }
    }

    // Auto-sincronización AUTOMÁTICA cada vez que vuelve la conexión a internet
    LaunchedEffect(isAuthenticated, isConnected) {
        if (isAuthenticated && isConnected) {
            delay(350) // Pequeño debounce al estabilizarse WiFi/4G
            AsistenciaRepository.syncAll()
        }
    }

    // Auto-sincronización al volver a primer plano (ON_RESUME) si hay conexión
    DisposableEffect(lifecycleOwner, isAuthenticated) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME && isAuthenticated) {
                if (NetworkMonitor.isCurrentlyConnected()) {
                    scope.launch {
                        AsistenciaRepository.syncAll()
                    }
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    if (!isAuthenticated) {
        LoginScreen(
            onLoginSuccess = { }
        )
    } else {
        // Scope de ViewModelStore por sesión autenticada: al cerrar sesión se limpian los ViewModels
        val userIdKey = SessionManager.getUser()?.id ?: -1
        val sessionViewModelStoreOwner = remember(userIdKey) {
            object : ViewModelStoreOwner {
                override val viewModelStore: ViewModelStore = ViewModelStore()
            }
        }
        DisposableEffect(sessionViewModelStoreOwner) {
            onDispose {
                sessionViewModelStoreOwner.viewModelStore.clear()
            }
        }

        CompositionLocalProvider(LocalViewModelStoreOwner provides sessionViewModelStoreOwner) {
            if (selectedTrabajador != null) {
                DetalleTrabajadorScreen(
                    trabajador = selectedTrabajador,
                    onBack = { selectedTrabajadorJson = null }
                )
            } else {
                Scaffold(
                    modifier = Modifier.fillMaxSize(),
                    containerColor = Slate950,
                    bottomBar = {
                        NavigationBar(
                            containerColor = Slate900,
                            tonalElevation = 8.dp
                        ) {
                            NavigationTab.entries.forEach { tab ->
                                val selected = tab == currentTab
                                NavigationBarItem(
                                    icon = {
                                        Icon(
                                            imageVector = tab.icon,
                                            contentDescription = tab.label
                                        )
                                    },
                                    label = {
                                        Text(
                                            text = tab.label,
                                            fontSize = 12.sp,
                                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium
                                        )
                                    },
                                    selected = selected,
                                    onClick = { currentTab = tab },
                                    colors = NavigationBarItemDefaults.colors(
                                        selectedIconColor = Slate950,
                                        selectedTextColor = Amber400,
                                        indicatorColor = Amber500,
                                        unselectedIconColor = Slate400,
                                        unselectedTextColor = Slate400
                                    )
                                )
                            }
                        }
                    }
                ) { innerPadding ->
                    AnimatedContent(
                        targetState = currentTab,
                        transitionSpec = { fadeIn() togetherWith fadeOut() },
                        modifier = Modifier.padding(innerPadding),
                        label = "tab_transition"
                    ) { tab ->
                        when (tab) {
                            NavigationTab.HOME -> {
                                HomeScreen(
                                    onNavigateToTrabajadores = { currentTab = NavigationTab.EQUIPO },
                                    onLogout = {
                                        selectedTrabajadorJson = null
                                        currentTab = NavigationTab.HOME
                                        MainActivity.cancelBackgroundRelevosWorker(context)
                                        SessionManager.clearSession()
                                        scope.launch {
                                            AsistenciaRepository.clearAllLocalData()
                                        }
                                    }
                                )
                            }
                            NavigationTab.EQUIPO -> {
                                TrabajadoresScreen(
                                    onSelectTrabajador = { trabajador ->
                                        selectedTrabajadorJson = appJson.encodeToString(trabajador)
                                    }
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
