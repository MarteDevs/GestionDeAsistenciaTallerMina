package com.mars.asistenciamina.data.local.db

import androidx.room.Embedded
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import androidx.room.Relation
import com.mars.asistenciamina.data.models.DescansoDto
import com.mars.asistenciamina.data.models.DetalleEventoDto
import com.mars.asistenciamina.data.models.EventoNotificacionDto
import com.mars.asistenciamina.data.models.TrabajadorDto

@Entity(tableName = "trabajadores")
data class TrabajadorEntity(
    @PrimaryKey val id: Int,
    val nombres: String,
    val area: String,
    val activo: Boolean,
    val fechaInicioTrabajo: String?
)

@Entity(
    tableName = "descansos_programados",
    indices = [Index(value = ["trabajadorId"])]
)
data class DescansoEntity(
    @PrimaryKey val id: Int,
    val trabajadorId: Int,
    val anio: Int,
    val cicloNro: Int,
    val fechaInicio: String,
    val fechaFin: String,
    val diasTotales: Int
)

data class TrabajadorConDescansos(
    @Embedded val trabajador: TrabajadorEntity,
    @Relation(
        parentColumn = "id",
        entityColumn = "trabajadorId"
    )
    val descansos: List<DescansoEntity>
)

@Entity(tableName = "eventos_turnos")
data class EventoTurnoEntity(
    @PrimaryKey val id: String,
    val tipo: String,
    val trabajadorId: Int,
    val trabajadorNombre: String,
    val area: String,
    val fecha: String,
    val diasRestantes: Int,
    val descripcion: String,
    val titulo: String,
    val esHoy: Boolean,
    val detalleFechaInicio: String?,
    val detalleFechaFin: String?,
    val detalleFechaRetorno: String?,
    val detalleCantidadDias: Int?,
    val detalleMotivo: String?,
    val orden: Int
)

@Entity(tableName = "sync_metadata")
data class SyncMetadataEntity(
    @PrimaryKey val key: String,
    val fechaReferencia: String = "",
    val diasVentana: Int = 7,
    val totalEventos: Int = 0,
    val hoy: Int = 0,
    val inicianDescansoProximos: Int = 0,
    val retornanTrabajoProximos: Int = 0,
    val ventasOPermisosActivos: Int = 0,
    val lastSyncTimestamp: Long = 0L
)

@Entity(tableName = "notificaciones_descartadas")
data class NotificacionDescartadaEntity(
    @PrimaryKey val notificacionId: String,
    val descartadaAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "pending_sync_actions",
    indices = [Index(value = ["tipo"])]
)
data class PendingSyncActionEntity(
    @PrimaryKey(autoGenerate = true) val localId: Long = 0,
    val tipo: String, // "DESCARTAR_NOTIF" | "RESTAURAR_NOTIF" | "VENTA_DESCANSO"
    val payloadJson: String,
    val createdAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "excepciones_locales",
    indices = [Index(value = ["trabajadorId"])]
)
data class ExcepcionLocalEntity(
    @PrimaryKey val key: String, // "${trabajadorId}_${fecha}"
    val trabajadorId: Int,
    val fecha: String,
    val tipo: String, // "VENTA_DESCANSO" | "PERMISO"
    val motivo: String? = null,
    val pendienteSync: Boolean = false
)

// --- Mappers Entity <-> DTO ---

fun TrabajadorDto.toEntity(): TrabajadorEntity = TrabajadorEntity(
    id = id,
    nombres = nombres,
    area = area,
    activo = activo,
    fechaInicioTrabajo = fechaInicioTrabajo
)

fun DescansoDto.toEntity(trabajadorId: Int): DescansoEntity = DescansoEntity(
    id = id,
    trabajadorId = trabajadorId,
    anio = anio,
    cicloNro = cicloNro,
    fechaInicio = fechaInicio,
    fechaFin = fechaFin,
    diasTotales = diasTotales
)

fun TrabajadorConDescansos.toDto(): TrabajadorDto = TrabajadorDto(
    id = trabajador.id,
    nombres = trabajador.nombres,
    area = trabajador.area,
    activo = trabajador.activo,
    fechaInicioTrabajo = trabajador.fechaInicioTrabajo,
    descansos = descansos
        .sortedBy { it.fechaInicio }
        .map {
            DescansoDto(
                id = it.id,
                anio = it.anio,
                cicloNro = it.cicloNro,
                fechaInicio = it.fechaInicio,
                fechaFin = it.fechaFin,
                diasTotales = it.diasTotales
            )
        }
)

fun EventoNotificacionDto.toEntity(orden: Int): EventoTurnoEntity = EventoTurnoEntity(
    id = id,
    tipo = tipo,
    trabajadorId = trabajadorId,
    trabajadorNombre = trabajadorNombre,
    area = area,
    fecha = fecha,
    diasRestantes = diasRestantes,
    descripcion = descripcion,
    titulo = titulo,
    esHoy = esHoy,
    detalleFechaInicio = detalle?.fechaInicio,
    detalleFechaFin = detalle?.fechaFin,
    detalleFechaRetorno = detalle?.fechaRetorno,
    detalleCantidadDias = detalle?.cantidadDias,
    detalleMotivo = detalle?.motivo,
    orden = orden
)

fun EventoTurnoEntity.toDto(): EventoNotificacionDto {
    val hasDetalle = detalleFechaInicio != null ||
        detalleFechaFin != null ||
        detalleFechaRetorno != null ||
        detalleCantidadDias != null ||
        detalleMotivo != null

    return EventoNotificacionDto(
        id = id,
        tipo = tipo,
        trabajadorId = trabajadorId,
        trabajadorNombre = trabajadorNombre,
        area = area,
        fecha = fecha,
        diasRestantes = diasRestantes,
        descripcion = descripcion,
        titulo = titulo,
        esHoy = esHoy,
        detalle = if (hasDetalle) {
            DetalleEventoDto(
                fechaInicio = detalleFechaInicio,
                fechaFin = detalleFechaFin,
                fechaRetorno = detalleFechaRetorno,
                cantidadDias = detalleCantidadDias,
                motivo = detalleMotivo
            )
        } else {
            null
        }
    )
}
