import dotenv from 'dotenv';
dotenv.config();

import express, { Application } from 'express';
import cors from 'cors';
import { getDatabaseUrl } from './prisma';
import { ProgramacionController } from './controllers/programacionController';
import { AuthController } from './controllers/authController';
import { AdminController } from './controllers/adminController';
import { TrabajadorController } from './controllers/trabajadorController';
import { NotificacionesController } from './controllers/notificacionesController';
import { authMiddleware, requireAdmin, requireSupervisorOrAdmin } from './middlewares/authMiddleware';

getDatabaseUrl();

const app: Application = express();
const PORT = Number(process.env.PORT) || 9005;
const HOST = process.env.HOST || '127.0.0.1';

app.use(cors());
app.use(express.json());

// 1. Autenticación
app.post('/api/auth/registro', AuthController.registro);
app.post('/api/auth/login', AuthController.login);
app.get('/api/auth/perfil', authMiddleware, AuthController.perfil);

// 2. Programación y Excepciones
app.get('/api/programacion', ProgramacionController.getGrilla);
app.get('/api/programacion/bloque-descanso', ProgramacionController.getDetalleBloqueDescanso);
app.post('/api/excepciones', authMiddleware, requireSupervisorOrAdmin, ProgramacionController.crearExcepcion);
app.put('/api/excepciones', authMiddleware, requireSupervisorOrAdmin, ProgramacionController.actualizarExcepcion);
app.post('/api/excepciones/rango', authMiddleware, requireSupervisorOrAdmin, TrabajadorController.registrarExcepcionesRango);
app.delete('/api/excepciones', authMiddleware, requireSupervisorOrAdmin, ProgramacionController.eliminarExcepcion);

// 3. Gestión de Trabajadores y Proyección 30x10
app.get('/api/trabajadores', authMiddleware, TrabajadorController.listar);
app.post('/api/trabajadores', authMiddleware, requireAdmin, TrabajadorController.crear);
app.put('/api/trabajadores/:id', authMiddleware, requireAdmin, TrabajadorController.actualizar);
app.put('/api/trabajadores/:id/baja', authMiddleware, requireAdmin, TrabajadorController.toggleBaja);
app.post('/api/trabajadores/proyectar-anio', authMiddleware, requireAdmin, TrabajadorController.proyectarSiguienteAnio);

// 4. Administración de Usuarios
app.get('/api/admin/usuarios', authMiddleware, requireAdmin, AdminController.listarUsuarios);
app.post('/api/admin/usuarios', authMiddleware, requireAdmin, AdminController.crearUsuario);
app.put('/api/admin/usuarios/:id/estado', authMiddleware, requireAdmin, AdminController.cambiarEstadoUsuario);
app.delete('/api/admin/usuarios/:id', authMiddleware, requireAdmin, AdminController.eliminarUsuario);

// 5. Notificaciones y Próximos Turnos (Web & Android)
app.get('/api/notificaciones/proximos-turnos', authMiddleware, NotificacionesController.obtenerProximosTurnos);
app.post('/api/notificaciones/descartar', authMiddleware, NotificacionesController.descartarNotificaciones);
app.post('/api/notificaciones/restaurar', authMiddleware, NotificacionesController.restaurarNotificaciones);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'Taller Carpinteria Mina API',
    timestamp: new Date().toISOString(),
  });
});

app.listen(PORT, HOST, () => {
  console.log(`[BACKEND] Servidor corriendo en http://${HOST}:${PORT}`);
});
