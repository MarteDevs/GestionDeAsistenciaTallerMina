package com.mars.asistenciamina.data.local.db

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        TrabajadorEntity::class,
        DescansoEntity::class,
        EventoTurnoEntity::class,
        SyncMetadataEntity::class,
        NotificacionDescartadaEntity::class,
        PendingSyncActionEntity::class,
        ExcepcionLocalEntity::class
    ],
    version = 2,
    exportSchema = false
)
abstract class AppDatabase : RoomDatabase() {

    abstract fun asistenciaDao(): AsistenciaDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getInstance(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                val instance = Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "asistencia_mina_room.db"
                )
                    .fallbackToDestructiveMigration(true)
                    .build()
                INSTANCE = instance
                instance
            }
        }

        fun getInstanceOrNull(): AppDatabase? = INSTANCE
    }
}
