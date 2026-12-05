import { Request, Response } from 'express';
import { EstadoUsuario, RolUsuario } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { prisma } from '../prisma';

export class AdminController {
  public static async listarUsuarios(req: Request, res: Response): Promise<void> {
    try {
      const usuarios = await prisma.usuario.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          username: true,
          nombres: true,
          rol: true,
          estado: true,
          aprobadoEn: true,
          createdAt: true,
        },
      });

      res.json({
        success: true,
        data: usuarios,
      });
    } catch (error: any) {
      console.error('Error al listar usuarios:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  }

  public static async crearUsuario(req: Request, res: Response): Promise<void> {
    try {
      const { nombres, email, username, password, rol, estado } = req.body;

      if (!nombres || !email || !password) {
        res.status(400).json({
          success: false,
          error: 'Nombres, correo electrónico y contraseña son obligatorios.',
        });
        return;
      }

      const emailNorm = String(email).toLowerCase().trim();
      const nombresTrim = String(nombres).trim();
      const usernameNorm = username && String(username).trim() ? String(username).trim().toUpperCase() : null;

      if (!emailNorm.includes('@') || nombresTrim.length < 2) {
        res.status(400).json({
          success: false,
          error: 'Ingresa un nombre y correo electrónico válidos.',
        });
        return;
      }

      if (String(password).length < 6) {
        res.status(400).json({
          success: false,
          error: 'La contraseña debe tener al menos 6 caracteres.',
        });
        return;
      }

      const rolAsignado: RolUsuario =
        rol && Object.values(RolUsuario).includes(rol) ? (rol as RolUsuario) : RolUsuario.SUPERVISOR;
      const estadoAsignado: EstadoUsuario =
        estado && Object.values(EstadoUsuario).includes(estado) ? (estado as EstadoUsuario) : EstadoUsuario.ACTIVO;

      const existe = await prisma.usuario.findFirst({
        where: {
          OR: [
            { email: emailNorm },
            ...(usernameNorm ? [{ username: usernameNorm }] : []),
          ],
        },
      });

      if (existe) {
        res.status(409).json({
          success: false,
          error: 'Ya existe un usuario con ese correo electrónico o nombre de usuario.',
        });
        return;
      }

      const passwordHash = await bcrypt.hash(String(password), 10);

      const nuevo = await prisma.usuario.create({
        data: {
          nombres: nombresTrim,
          email: emailNorm,
          username: usernameNorm,
          password: passwordHash,
          rol: rolAsignado,
          estado: estadoAsignado,
          aprobadoEn: estadoAsignado === EstadoUsuario.ACTIVO ? new Date() : null,
        },
        select: {
          id: true,
          email: true,
          username: true,
          nombres: true,
          rol: true,
          estado: true,
          aprobadoEn: true,
          createdAt: true,
        },
      });

      res.status(201).json({
        success: true,
        data: nuevo,
        message: `Usuario ${nuevo.nombres} creado y activado correctamente.`,
      });
    } catch (error: any) {
      console.error('Error al crear usuario desde Admin:', error);
      res.status(500).json({ success: false, error: error.message || 'Error interno al crear usuario.' });
    }
  }

  public static async cambiarEstadoUsuario(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id);
      const { estado, rol } = req.body;

      if (!id || (!estado && !rol)) {
        res.status(400).json({
          success: false,
          error: 'Parámetros inválidos. Se requiere estado o rol.',
        });
        return;
      }

      if (estado && !Object.values(EstadoUsuario).includes(estado)) {
        res.status(400).json({
          success: false,
          error: 'Estado inválido (ACTIVO, PENDIENTE, RECHAZADO).',
        });
        return;
      }

      if (rol && !Object.values(RolUsuario).includes(rol)) {
        res.status(400).json({
          success: false,
          error: 'Rol inválido (ADMIN, SUPERVISOR, SECRETARIA, TRABAJADOR).',
        });
        return;
      }

      // Evitar que el administrador logueado se desactive o degrade a sí mismo
      if (req.usuario?.id === id) {
        if (estado && estado !== EstadoUsuario.ACTIVO) {
          res.status(400).json({
            success: false,
            error: 'No puedes desactivar o rechazar tu propia cuenta de administrador.',
          });
          return;
        }
        if (rol && rol !== RolUsuario.ADMIN) {
          res.status(400).json({
            success: false,
            error: 'No puedes quitar el rol Administrador a tu propia cuenta.',
          });
          return;
        }
      }

      const dataUpdate: any = {};
      if (rol) dataUpdate.rol = rol;
      if (estado) {
        dataUpdate.estado = estado;
        dataUpdate.aprobadoEn = estado === EstadoUsuario.ACTIVO ? new Date() : null;
      }

      const usuarioActualizado = await prisma.usuario.update({
        where: { id },
        data: dataUpdate,
        select: {
          id: true,
          email: true,
          username: true,
          nombres: true,
          rol: true,
          estado: true,
          aprobadoEn: true,
          createdAt: true,
        },
      });

      res.json({
        success: true,
        data: usuarioActualizado,
        message: 'Usuario actualizado correctamente.',
      });
    } catch (error: any) {
      if (error?.code === 'P2025') {
        res.status(404).json({ success: false, error: 'Usuario no encontrado.' });
        return;
      }
      console.error('Error al cambiar estado o rol de usuario:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  }

  public static async eliminarUsuario(req: Request, res: Response): Promise<void> {
    try {
      const id = parseInt(req.params.id);
      if (!id) {
        res.status(400).json({ success: false, error: 'ID de usuario inválido.' });
        return;
      }

      if (req.usuario?.id === id) {
        res.status(400).json({
          success: false,
          error: 'No puedes eliminar tu propia cuenta de administrador.',
        });
        return;
      }

      await prisma.usuario.delete({ where: { id } });
      res.json({ success: true, message: 'Usuario eliminado correctamente.' });
    } catch (error: any) {
      if (error?.code === 'P2025') {
        res.status(404).json({ success: false, error: 'Usuario no encontrado.' });
        return;
      }
      console.error('Error al eliminar usuario:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  }
}
