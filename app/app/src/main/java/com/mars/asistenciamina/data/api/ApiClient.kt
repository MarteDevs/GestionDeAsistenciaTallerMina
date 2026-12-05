package com.mars.asistenciamina.data.api

import com.mars.asistenciamina.BuildConfig
import com.mars.asistenciamina.data.local.SessionManager
import com.mars.asistenciamina.data.local.db.AsistenciaRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.util.concurrent.TimeUnit

object ApiClient {
    // Dominio en Producción HTTPS DuckDNS (o http://10.0.2.2:9000/api/ para emulador local)
    private const val BASE_URL = "https://asistenciamina.duckdns.org/api/"

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    private val loggingInterceptor = HttpLoggingInterceptor().apply {
        level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.BODY else HttpLoggingInterceptor.Level.NONE
    }

    private val authInterceptor = Interceptor { chain ->
        val original = chain.request()
        val token = SessionManager.getToken()
        val builder = original.newBuilder()
        if (!token.isNullOrBlank()) {
            builder.header("Authorization", "Bearer $token")
        }
        val response = chain.proceed(builder.build())
        val path = original.url.encodedPath
        val esRutaLecturaProtegida = path.contains("notificaciones") ||
            (original.method == "GET" && path.contains("trabajadores")) ||
            path.contains("auth/perfil")
        if (!path.endsWith("auth/login") && (response.code == 401 || (response.code == 403 && esRutaLecturaProtegida))) {
            SessionManager.clearSession()
            CoroutineScope(Dispatchers.IO).launch {
                AsistenciaRepository.clearAllLocalData()
            }
        }
        response
    }

    private val okHttpClient = OkHttpClient.Builder()
        .addInterceptor(authInterceptor)
        .addInterceptor(loggingInterceptor)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    val apiService: AsistenciaApiService by lazy {
        Retrofit.Builder()
            .baseUrl(BASE_URL)
            .client(okHttpClient)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(AsistenciaApiService::class.java)
    }
}
