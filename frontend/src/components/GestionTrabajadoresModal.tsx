import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Users,
  UserPlus,
  UserCheck,
  UserX,
  Edit2,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  X,
  RefreshCw,
  HelpCircle,
  CalendarDays
} from 'lucide-react';

interface TrabajadorItem {
  id: number;
  nombres: string;
  area: string;
  activo: boolean;
  createdAt: string;
  descansosProgramados?: Array<{
    id: number;
    fechaInicio: string;
    fechaFin: string;
    cantidadDias: number;
  }>;
  _count?: {
    descansosProgramados: number;
    excepciones: number;
  };
}

interface GestionTrabajadoresModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTrabajadoresActualizados: () => void;
}

export const GestionTrabajadoresModal: React.FC<GestionTrabajadoresModalProps> = ({
  isOpen,
  onClose,
  onTrabajadoresActualizados,
}) => {
  const { token } = useAuth();
  const [trabajadores, setTrabajadores] = useState<TrabajadorItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  // Formulario
  const [modoEdicion, setModoEdicion] = useState(false);
  const [idEditando, setIdEditando] = useState<number | null>(null);
  const [nombres, setNombres] = useState('');
  const [area, setArea] = useState('Taller Mina');
  const [fechaInicioTrabajo, setFechaInicioTrabajo] = useState('');
  const [diasTrabajo, setDiasTrabajo] = useState<number>(30);
  const [diasDescanso, setDiasDescanso] = useState<number>(10);
  const [recalcularCronograma, setRecalcularCronograma] = useState(false);

  const [proyectando2027, setProyectando2027] = useState(false);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [mensajeError, setMensajeError] = useState<string | null>(null);

  const fetchTrabajadores = async () => {
    if (!token) return;
    setLoading(true);
    setMensajeError(null);
    try {
      const res = await fetch('/api/trabajadores?incluirInactivos=true', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Error al cargar lista de colaboradores.');
      }
      setTrabajadores(data.data);
    } catch (err: any) {
      setMensajeError(err.message || 'No se pudo cargar la lista de colaboradores.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setMensajeError(null);
      setMensajeExito(null);
      setSubmitting(false);
      fetchTrabajadores();
    }
  }, [isOpen, token]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, submitting, onClose]);

  const limpiarFormulario = () => {
    setModoEdicion(false);
    setIdEditando(null);
    setNombres('');
    setArea('Taller Mina');
    setFechaInicioTrabajo('');
    setDiasTrabajo(30);
    setDiasDescanso(10);
    setRecalcularCronograma(false);
    setSubmitting(false);
    setMensajeError(null);
  };

  const calcularPrimerDescansoPreview = () => {
    if (!fechaInicioTrabajo || diasTrabajo < 1 || diasDescanso < 1) return null;
    const base = new Date(`${fechaInicioTrabajo}T00:00:00.000Z`);
    if (Number.isNaN(base.getTime())) return null;
    const finTrabajo = new Date(base.getTime() + (diasTrabajo - 1) * 24 * 60 * 60 * 1000);
    const inicioDescanso = new Date(base.getTime() + diasTrabajo * 24 * 60 * 60 * 1000);
    const finDescanso = new Date(inicioDescanso.getTime() + (diasDescanso - 1) * 24 * 60 * 60 * 1000);

    const fmt = (d: Date) => d.toISOString().split('T')[0];
    return {
      trabajo: `${fmt(base)} al ${fmt(finTrabajo)}`,
      descanso: `${fmt(inicioDescanso)} al ${fmt(finDescanso)}`,
    };
  };

  const preview = calcularPrimerDescansoPreview();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setMensajeError(null);
    setMensajeExito(null);

    const nombreTrim = nombres.trim();
    if (nombreTrim.length < 2) {
      setMensajeError('Ingresa el nombre completo del colaborador.');
      return;
    }
    if (!modoEdicion && !fechaInicioTrabajo) {
      setMensajeError('Selecciona la fecha de inicio de labores para calcular los ciclos 30x10.');
      return;
    }
    if (diasTrabajo < 1 || diasDescanso < 1) {
      setMensajeError('Los días de trabajo y descanso deben ser mayores a 0.');
      return;
    }

    setSubmitting(true);

    try {
      if (modoEdicion && idEditando) {
        const res = await fetch(`/api/trabajadores/${idEditando}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            nombres: nombreTrim,
            area,
            fechaInicioTrabajo: fechaInicioTrabajo || null,
            diasTrabajo,
            diasDescanso,
            recalcularCronograma: recalcularCronograma && !!fechaInicioTrabajo,
          }),
        });
        if (res.status === 401) {
          window.dispatchEvent(new CustomEvent('auth:unauthorized'));
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error al actualizar colaborador.');

        setMensajeExito(
          recalcularCronograma && fechaInicioTrabajo
            ? `Colaborador ${nombreTrim} actualizado y cronograma ${diasTrabajo}x${diasDescanso} recalculado.`
            : `Colaborador ${nombreTrim} actualizado correctamente.`
        );
        onTrabajadoresActualizados();
        window.dispatchEvent(new CustomEvent('notificaciones:updated'));

        setTimeout(() => {
          limpiarFormulario();
          onClose();
        }, 1200);
      } else {
        const res = await fetch('/api/trabajadores', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            nombres: nombreTrim,
            area,
            fechaInicioTrabajo,
            diasTrabajo,
            diasDescanso,
          }),
        });
        if (res.status === 401) {
          window.dispatchEvent(new CustomEvent('auth:unauthorized'));
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error al registrar colaborador.');

        setMensajeExito(`¡Colaborador ${nombreTrim} registrado con éxito! Turnos ${diasTrabajo}x${diasDescanso} calculados.`);
        onTrabajadoresActualizados();
        window.dispatchEvent(new CustomEvent('notificaciones:updated'));

        setTimeout(() => {
          limpiarFormulario();
          onClose();
        }, 1200);
      }
    } catch (err: any) {
      setMensajeError(err.message || 'Error al guardar los datos.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleBaja = async (id: number, estadoActual: boolean) => {
    if (!token) return;
    setActionLoading(id);
    setMensajeError(null);
    try {
      const res = await fetch(`/api/trabajadores/${id}/baja`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ activo: !estadoActual }),
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'No se pudo cambiar el estado del colaborador.');
      }
      setTrabajadores((prev) =>
        prev.map((t) => (t.id === id ? { ...t, activo: !estadoActual } : t))
      );
      onTrabajadoresActualizados();
      window.dispatchEvent(new CustomEvent('notificaciones:updated'));
    } catch (err: any) {
      setMensajeError(err.message || 'Error al actualizar el estado.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleIniciarEdicion = (t: TrabajadorItem) => {
    setModoEdicion(true);
    setIdEditando(t.id);
    setNombres(t.nombres);
    setArea(t.area);
    setRecalcularCronograma(false);

    let diasDescCalculados = 10;
    if (t.descansosProgramados && t.descansosProgramados.length > 0) {
      try {
        const primerDescanso = new Date(t.descansosProgramados[0].fechaInicio);
        const finDescanso = new Date(t.descansosProgramados[0].fechaFin);
        const diff = Math.round((finDescanso.getTime() - primerDescanso.getTime()) / (1000 * 60 * 60 * 24)) + 1;
        if (diff >= 1 && diff <= 30) diasDescCalculados = diff;
        const inicioEstimado = new Date(primerDescanso.getTime() - 30 * 24 * 60 * 60 * 1000);
        setFechaInicioTrabajo(inicioEstimado.toISOString().split('T')[0]);
      } catch {
        setFechaInicioTrabajo('');
      }
    } else {
      setFechaInicioTrabajo('');
    }

    setDiasTrabajo(30);
    setDiasDescanso(diasDescCalculados);
    setMensajeExito(null);
    setMensajeError(null);
  };

  const handleProyectar2027 = async () => {
    if (!token) return;
    if (!confirm('¿Deseas autogenerar la programación inmutable de 2027 para todo el personal activo basándose en su última fecha de Diciembre 2026?')) {
      return;
    }

    setProyectando2027(true);
    setMensajeError(null);
    setMensajeExito(null);

    try {
      const res = await fetch('/api/trabajadores/proyectar-anio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ anioDestino: 2027 }),
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error al proyectar.');
      setMensajeExito(data.message);
      onTrabajadoresActualizados();
      window.dispatchEvent(new CustomEvent('notificaciones:updated'));

      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err: any) {
      setMensajeError(err.message || 'Error al proyectar el año 2027.');
    } finally {
      setProyectando2027(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-100 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950 p-6 text-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="h-10 w-10 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-xl font-bold tracking-tight">Gestión de Personal & Régimen de Turnos</h3>
              <p className="text-xs text-slate-300">
                Ingresa la fecha de inicio de labores y el sistema calcula los descansos automáticamente
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={handleProyectar2027}
              disabled={proyectando2027}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold transition disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>{proyectando2027 ? 'Calculando...' : 'Proyectar Todo 2027'}</span>
            </button>
            <button
              onClick={onClose}
              className="rounded-full p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {mensajeExito && (
            <div className="flex items-center space-x-2 rounded-xl bg-emerald-50 border border-emerald-300 p-4 text-xs font-semibold text-emerald-900 animate-in fade-in shadow-sm">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{mensajeExito}</span>
            </div>
          )}

          {mensajeError && (
            <div className="flex items-center space-x-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{mensajeError}</span>
            </div>
          )}

          {/* Formulario */}
          <form onSubmit={handleSubmit} className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center space-x-2">
                <UserPlus className="w-4 h-4 text-amber-600" />
                <span>{modoEdicion ? 'Modificar Datos de Colaborador' : 'Registrar Nuevo Colaborador & Calcular Turnos'}</span>
              </h4>
              {modoEdicion && (
                <button
                  type="button"
                  onClick={limpiarFormulario}
                  className="text-xs text-slate-500 hover:text-slate-800 underline"
                >
                  Cancelar Edición
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Nombre Completo
                </label>
                <input
                  type="text"
                  required
                  value={nombres}
                  onChange={(e) => setNombres(e.target.value)}
                  placeholder="Ej. RAMOS VILLEGAS CESAR"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Área / Especialidad
                </label>
                <select
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                >
                  <option value="Taller Mina">Taller Mina</option>
                  <option value="Carpintería Externa">Carpintería Externa</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-700 mb-1 flex items-center space-x-1">
                  <CalendarDays className="w-3.5 h-3.5 text-amber-600" />
                  <span>Fecha de Inicio de Trabajo</span>
                </label>
                <input
                  type="date"
                  value={fechaInicioTrabajo}
                  onChange={(e) => {
                    setFechaInicioTrabajo(e.target.value);
                    if (modoEdicion) setRecalcularCronograma(true);
                  }}
                  className="w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3 py-2 text-xs text-slate-900 font-bold focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
                <span className="text-[10px] text-slate-500 block mt-1">
                  {modoEdicion
                    ? 'Día de inicio laboral de su ciclo. Si lo modificas, puedes recalcular su cronograma.'
                    : 'Día en que el trabajador sube a mina o entra a laborar.'}
                </span>

                {modoEdicion && (
                  <label className="mt-2.5 flex items-center space-x-2 p-2.5 rounded-xl bg-amber-50/90 border border-amber-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recalcularCronograma}
                      onChange={(e) => setRecalcularCronograma(e.target.checked)}
                      className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                    />
                    <span className="text-[11px] font-bold text-amber-950">
                      Recalcular cronograma de turnos (30x10) con esta fecha
                    </span>
                  </label>
                )}
              </div>

              {/* Parámetros de Régimen */}
              <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase text-slate-700 flex items-center space-x-1">
                    <span>Régimen Operativo</span>
                    <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
                  </span>
                  <span className="text-[11px] font-black px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                    {diasTrabajo} días Trabajo x {diasDescanso} días Descanso
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] text-slate-500 font-semibold mb-0.5">Días de Trabajo (Labor)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={diasTrabajo}
                      onChange={(e) => {
                        const v = Math.max(1, parseInt(e.target.value, 10) || 1);
                        setDiasTrabajo(v);
                        if (modoEdicion) setRecalcularCronograma(true);
                      }}
                      className="w-full rounded-lg border border-slate-200 p-1.5 text-xs text-center font-bold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] text-slate-500 font-semibold mb-0.5">Días Descanso (DL)</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={diasDescanso}
                      onChange={(e) => {
                        const v = Math.max(1, parseInt(e.target.value, 10) || 1);
                        setDiasDescanso(v);
                        if (modoEdicion) setRecalcularCronograma(true);
                      }}
                      className="w-full rounded-lg border border-slate-200 p-1.5 text-xs text-center font-bold text-purple-700"
                    />
                  </div>
                </div>

                {preview && (
                  <div className="mt-1 p-2 rounded-lg bg-slate-50 border border-slate-100 text-[10px] space-y-0.5 text-slate-600">
                    <div>🔨 <b>1er Ciclo Laboral:</b> {preview.trabajo} ({diasTrabajo} días)</div>
                    <div className="text-purple-700 font-bold">🏖 <b>1er Descanso (DL):</b> {preview.descanso} ({diasDescanso} días)</div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-sm transition disabled:opacity-50"
              >
                <span>{submitting ? 'Guardando y calculando...' : modoEdicion ? 'Actualizar Colaborador' : 'Guardar y Calcular Cronograma Completo'}</span>
              </button>
            </div>
          </form>

          {/* Listado */}
          <div className="overflow-hidden rounded-xl border border-slate-200 shadow-sm">
            <div className="p-3 bg-slate-100/70 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">Listado de Colaboradores Registrados ({trabajadores.length})</span>
              <button type="button" onClick={fetchTrabajadores} className="text-slate-500 hover:text-slate-800 p-1">
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                  <th className="p-3">Nombre</th>
                  <th className="p-3">Área</th>
                  <th className="p-3">Estado</th>
                  <th className="p-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trabajadores.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 transition">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{t.nombres}</div>
                      <div className="text-[10px] text-slate-400">
                        {t._count?.descansosProgramados || 0} períodos programados base
                      </div>
                    </td>
                    <td className="p-3">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700">
                        {t.area}
                      </span>
                    </td>
                    <td className="p-3">
                      {t.activo ? (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                          <UserCheck className="w-3 h-3" />
                          <span>Activo</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">
                          <UserX className="w-3 h-3" />
                          <span>Dado de Baja</span>
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        onClick={() => handleIniciarEdicion(t)}
                        className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition"
                        title="Editar Datos"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Editar</span>
                      </button>

                      <button
                        onClick={() => handleToggleBaja(t.id, t.activo)}
                        disabled={actionLoading === t.id}
                        className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg font-semibold text-xs transition disabled:opacity-50 ${
                          t.activo
                            ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {t.activo ? (
                          <>
                            <UserX className="w-3 h-3" />
                            <span>Dar de Baja</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3 h-3" />
                            <span>Reactivar</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
