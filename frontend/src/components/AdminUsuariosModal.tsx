import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Users,
  CheckCircle,
  XCircle,
  Clock,
  ShieldCheck,
  RefreshCw,
  UserPlus,
  Search,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  Eye,
  EyeOff
} from 'lucide-react';

interface UsuarioAdmin {
  id: number;
  email: string;
  username?: string | null;
  nombres: string;
  rol: 'ADMIN' | 'SUPERVISOR' | 'SECRETARIA' | 'TRABAJADOR';
  estado: 'PENDIENTE' | 'ACTIVO' | 'RECHAZADO';
  aprobadoEn?: string | null;
  createdAt: string;
}

interface AdminUsuariosModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AdminUsuariosModal: React.FC<AdminUsuariosModalProps> = ({ isOpen, onClose }) => {
  const { token, usuario: usuarioActual } = useAuth();
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [mensajeError, setMensajeError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);

  // Formulario de creación directa de usuario por Admin
  const [mostrarFormCrear, setMostrarFormCrear] = useState(false);
  const [creando, setCreando] = useState(false);
  const [nuevoNombres, setNuevoNombres] = useState('');
  const [nuevoEmail, setNuevoEmail] = useState('');
  const [nuevoUsername, setNuevoUsername] = useState('');
  const [nuevoPassword, setNuevoPassword] = useState('');
  const [verNuevoPass, setVerNuevoPass] = useState(false);
  const [nuevoRol, setNuevoRol] = useState<'SUPERVISOR' | 'SECRETARIA' | 'ADMIN' | 'TRABAJADOR'>('SUPERVISOR');

  const fetchUsuarios = async () => {
    if (!token) return;
    setLoading(true);
    setMensajeError(null);
    try {
      const res = await fetch('/api/admin/usuarios', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo cargar la lista de usuarios.');
      }
      setUsuarios(data.data);
    } catch (err: any) {
      setMensajeError(err.message || 'Error al cargar usuarios.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setMensajeError(null);
      setMensajeExito(null);
      fetchUsuarios();
    }
  }, [isOpen, token]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const handleCrearUsuario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setMensajeError(null);
    setMensajeExito(null);

    if (nuevoPassword.length < 6) {
      setMensajeError('La contraseña del nuevo usuario debe tener al menos 6 caracteres.');
      return;
    }

    setCreando(true);
    try {
      const res = await fetch('/api/admin/usuarios', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          nombres: nuevoNombres.trim(),
          email: nuevoEmail.trim(),
          username: nuevoUsername.trim() || null,
          password: nuevoPassword,
          rol: nuevoRol,
          estado: 'ACTIVO',
        }),
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo crear el usuario.');
      }

      setUsuarios((prev) => [data.data, ...prev]);
      setMensajeExito(data.message || 'Usuario creado y activado correctamente.');
      setNuevoNombres('');
      setNuevoEmail('');
      setNuevoUsername('');
      setNuevoPassword('');
      setMostrarFormCrear(false);
    } catch (err: any) {
      setMensajeError(err.message || 'Error al crear usuario.');
    } finally {
      setCreando(false);
    }
  };

  const handleCambiarEstado = async (id: number, nuevoEstado: 'ACTIVO' | 'RECHAZADO' | 'PENDIENTE') => {
    if (!token) return;
    setActionLoading(id);
    setMensajeError(null);
    setMensajeExito(null);
    try {
      const res = await fetch(`/api/admin/usuarios/${id}/estado`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ estado: nuevoEstado }),
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo actualizar el estado.');
      }
      setUsuarios((prev) =>
        prev.map((u) => (u.id === id ? { ...u, ...data.data } : u))
      );
      setMensajeExito('Estado de cuenta actualizado correctamente.');
    } catch (err: any) {
      setMensajeError(err.message || 'Error al actualizar estado.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleCambiarRol = async (id: number, nuevoRol: 'ADMIN' | 'SUPERVISOR' | 'SECRETARIA' | 'TRABAJADOR') => {
    if (!token) return;
    setActionLoading(id);
    setMensajeError(null);
    setMensajeExito(null);
    try {
      const res = await fetch(`/api/admin/usuarios/${id}/estado`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ rol: nuevoRol }),
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo actualizar el rol.');
      }
      setUsuarios((prev) =>
        prev.map((u) => (u.id === id ? { ...u, ...data.data } : u))
      );
      setMensajeExito(`Rol actualizado a ${nuevoRol}.`);
    } catch (err: any) {
      setMensajeError(err.message || 'Error al actualizar rol.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleEliminarUsuario = async (u: UsuarioAdmin) => {
    if (!token) return;
    if (!confirm(`¿Seguro que deseas eliminar permanentemente la cuenta de ${u.nombres} (${u.email})?`)) return;
    setActionLoading(u.id);
    setMensajeError(null);
    setMensajeExito(null);
    try {
      const res = await fetch(`/api/admin/usuarios/${u.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo eliminar el usuario.');
      }
      setUsuarios((prev) => prev.filter((item) => item.id !== u.id));
      setMensajeExito(`Cuenta de ${u.nombres} eliminada.`);
    } catch (err: any) {
      setMensajeError(err.message || 'Error al eliminar usuario.');
    } finally {
      setActionLoading(null);
    }
  };

  if (!isOpen) return null;

  const usuariosFiltrados = usuarios.filter((u) => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return true;
    return (
      u.nombres.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.username && u.username.toLowerCase().includes(q)) ||
      u.rol.toLowerCase().includes(q)
    );
  });

  const pendientesCount = usuarios.filter((u) => u.estado === 'PENDIENTE').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-usuarios-title"
    >
      <div
        className="w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-100 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-amber-950 p-5 sm:p-6 text-white flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 id="admin-usuarios-title" className="text-base sm:text-xl font-bold tracking-tight">
                  Administración de Usuarios
                </h3>
                {pendientesCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black">
                    {pendientesCount} pendiente(s)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 truncate">
                Crea cuentas directas, aprueba solicitudes y asigna permisos por rol.
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMostrarFormCrear((prev) => !prev);
                setMensajeError(null);
              }}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-sm transition"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{mostrarFormCrear ? 'Ocultar Formulario' : 'Crear Usuario'}</span>
            </button>
            <button
              type="button"
              onClick={fetchUsuarios}
              disabled={loading}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 transition"
              title="Recargar lista"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="rounded-full p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition text-lg leading-none"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {mensajeExito && (
            <div className="flex items-center space-x-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-bold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{mensajeExito}</span>
            </div>
          )}

          {mensajeError && (
            <div className="flex items-start space-x-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{mensajeError}</span>
            </div>
          )}

          {/* Formulario Creación Directa por Admin */}
          {mostrarFormCrear && (
            <form
              onSubmit={handleCrearUsuario}
              className="p-4 rounded-2xl bg-slate-50 border border-amber-200 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-amber-600" />
                  Crear Nueva Cuenta Directamente (Estado: Activo)
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Nombres y Apellidos *</label>
                  <input
                    type="text"
                    required
                    value={nuevoNombres}
                    onChange={(e) => setNuevoNombres(e.target.value)}
                    placeholder="Ej. Carlos Mendoza"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Correo Electrónico *</label>
                  <input
                    type="email"
                    required
                    value={nuevoEmail}
                    onChange={(e) => setNuevoEmail(e.target.value)}
                    placeholder="carlos@tallermina.com"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Usuario (Login corto)</label>
                  <input
                    type="text"
                    value={nuevoUsername}
                    onChange={(e) => setNuevoUsername(e.target.value.toUpperCase())}
                    placeholder="Ej. CARLOS"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Contraseña (mín. 6) *</label>
                  <div className="relative">
                    <input
                      type={verNuevoPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={nuevoPassword}
                      onChange={(e) => setNuevoPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full rounded-xl border border-slate-200 bg-white pl-3 pr-8 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setVerNuevoPass((p) => !p)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {verNuevoPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Rol en el Sistema *</label>
                  <select
                    value={nuevoRol}
                    onChange={(e) => setNuevoRol(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:border-amber-500 focus:outline-none"
                  >
                    <option value="SUPERVISOR">SUPERVISOR</option>
                    <option value="SECRETARIA">SECRETARIA (Solo lectura)</option>
                    <option value="ADMIN">ADMIN (Control total)</option>
                    <option value="TRABAJADOR">TRABAJADOR (Solo lectura)</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={creando}
                    className="w-full rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-400 font-bold text-xs py-2 px-4 transition disabled:opacity-50"
                  >
                    {creando ? 'Creando...' : 'Guardar y Activar'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Buscador */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre, usuario, correo o rol..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:border-amber-500 focus:outline-none"
            />
          </div>

          {loading ? (
            <div className="py-12 text-center text-slate-500 text-sm">Cargando usuarios...</div>
          ) : usuariosFiltrados.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-sm">No hay usuarios que coincidan.</div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-sm">
              <table className="w-full min-w-[660px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                    <th className="p-3">Usuario</th>
                    <th className="p-3">Rol</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usuariosFiltrados.map((u) => {
                    const esYo = usuarioActual?.id === u.id;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70 transition">
                        <td className="p-3">
                          <div className="font-semibold text-slate-900 text-sm flex items-center gap-1.5 flex-wrap">
                            <span>{u.nombres}</span>
                            {esYo && (
                              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-900 text-amber-400">
                                Tú
                              </span>
                            )}
                            {u.username && (
                              <span className="text-[10px] font-mono font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                @{u.username}
                              </span>
                            )}
                          </div>
                          <div className="text-slate-500 text-[11px]">{u.email}</div>
                          {u.aprobadoEn && (
                            <div className="text-[10px] text-slate-400">
                              Aprobado: {new Date(u.aprobadoEn).toLocaleDateString('es-PE')}
                            </div>
                          )}
                        </td>
                        <td className="p-3">
                          <select
                            value={u.rol}
                            onChange={(e) => handleCambiarRol(u.id, e.target.value as any)}
                            disabled={actionLoading === u.id || esYo}
                            title={esYo ? 'No puedes quitarte el rol Administrador' : 'Cambiar rol'}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-800 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500 cursor-pointer shadow-sm disabled:opacity-50"
                          >
                            <option value="SUPERVISOR">SUPERVISOR</option>
                            <option value="SECRETARIA">SECRETARIA</option>
                            <option value="ADMIN">ADMIN</option>
                            <option value="TRABAJADOR">TRABAJADOR</option>
                          </select>
                        </td>
                        <td className="p-3">
                          {u.estado === 'ACTIVO' && (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Activo</span>
                            </span>
                          )}
                          {u.estado === 'PENDIENTE' && (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 animate-pulse">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Pendiente</span>
                            </span>
                          )}
                          {u.estado === 'RECHAZADO' && (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Rechazado</span>
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                          {u.estado !== 'ACTIVO' && (
                            <button
                              type="button"
                              onClick={() => handleCambiarEstado(u.id, 'ACTIVO')}
                              disabled={actionLoading === u.id}
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition shadow-sm disabled:opacity-50"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                              <span>Aprobar</span>
                            </button>
                          )}
                          {u.estado !== 'RECHAZADO' && !esYo && (
                            <button
                              type="button"
                              onClick={() => handleCambiarEstado(u.id, 'RECHAZADO')}
                              disabled={actionLoading === u.id}
                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs border border-rose-200 transition disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Rechazar</span>
                            </button>
                          )}
                          {!esYo && (
                            <button
                              type="button"
                              onClick={() => handleEliminarUsuario(u)}
                              disabled={actionLoading === u.id}
                              className="inline-flex items-center p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition disabled:opacity-50"
                              title="Eliminar usuario"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
