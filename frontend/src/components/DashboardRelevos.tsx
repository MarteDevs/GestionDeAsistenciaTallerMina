import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Moon,
  Calendar,
  DollarSign,
  Search,
  Filter,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  Briefcase,
  LogIn
} from 'lucide-react';

interface EventoTurno {
  id: string;
  tipo: 'INICIO_DESCANSO' | 'FIN_DESCANSO' | 'EN_DESCANSO' | 'VENTA_ACTIVA' | 'PERMISO_ACTIVO' | 'RETORNO_HOY';
  trabajadorId: number;
  nombres: string;
  area: string;
  fechaEvento: string;
  diasRestantes: number;
  esHoy?: boolean;
  descripcion: string;
  detalle: {
    fechaInicio?: string;
    fechaFin?: string;
    fechaRetorno?: string;
    cantidadDias?: number;
    motivo?: string | null;
  };
}

interface EstadisticasResponse {
  totalEventos: number;
  hoy: number;
  proximos3Dias: number;
  iniciosDescanso: number;
  finesDescanso: number;
  retornosHoy?: number;
  ventas: number;
}

interface ApiResponse {
  success: boolean;
  fechaReferencia: string;
  diasVentana: number;
  estadisticas: EstadisticasResponse;
  data: EventoTurno[];
}

interface DescansoProgramado {
  fechaInicio: string;
  fechaFin: string;
}

interface TrabajadorPizarra {
  id: number;
  nombres: string;
  area: string;
  descansosProgramados: DescansoProgramado[];
}

interface FilaPizarra {
  trabajadorId: number;
  nombres: string;
  area: string;
  inicio: string;
  fin: string;
  ingresa: string;
  enDescanso: boolean;
}

const MESES_CORTOS_PIZARRA = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'
];

function formatFechaPizarra(fechaIso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) return fechaIso;
  const [, mes, dia] = fechaIso.split('-');
  return `${dia}-${MESES_CORTOS_PIZARRA[parseInt(mes, 10) - 1] ?? mes}`;
}

function sumarDiasIso(fechaIso: string, dias: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) return fechaIso;
  const fecha = new Date(`${fechaIso}T00:00:00.000Z`);
  if (Number.isNaN(fecha.getTime())) return fechaIso;
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}

function obtenerHoyPeruIso(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

type EstadoPizarra = 'REGRESAN' | 'DESCANSO' | 'EN_MINA';

function obtenerEstadoPizarra(fila: FilaPizarra, fechaReferencia: string): EstadoPizarra {
  const ingresaProximo =
    fila.ingresa >= fechaReferencia && fila.ingresa <= sumarDiasIso(fechaReferencia, 1);
  if (ingresaProximo) return 'REGRESAN';
  return fila.enDescanso ? 'DESCANSO' : 'EN_MINA';
}

const GRUPOS_PIZARRA: Record<EstadoPizarra, { titulo: string; Icono: typeof Moon; claseTexto: string; clasePunto: string }> = {
  REGRESAN: { titulo: 'Regresan a mina', Icono: LogIn, claseTexto: 'text-emerald-600', clasePunto: 'bg-emerald-500' },
  DESCANSO: { titulo: 'En descanso', Icono: Moon, claseTexto: 'text-violet-600', clasePunto: 'bg-violet-500' },
  EN_MINA: { titulo: 'En mina trabajando', Icono: Briefcase, claseTexto: 'text-amber-600', clasePunto: 'bg-amber-500' },
};

function obtenerFilaPizarra(trabajador: TrabajadorPizarra, hoyIso: string): FilaPizarra | null {
  const periodos = (trabajador.descansosProgramados || []).map((d) => ({
    inicio: d.fechaInicio.slice(0, 10),
    fin: d.fechaFin.slice(0, 10),
  }));

  const activo = periodos.find((p) => p.inicio <= hoyIso && hoyIso <= p.fin);
  const retornoHoy = periodos.find((p) => sumarDiasIso(p.fin, 1) === hoyIso);
  const futuro = periodos
    .filter((p) => p.inicio > hoyIso)
    .sort((a, b) => a.inicio.localeCompare(b.inicio))[0];

  const periodo = activo ?? retornoHoy ?? futuro;
  if (!periodo) return null;

  return {
    trabajadorId: trabajador.id,
    nombres: trabajador.nombres,
    area: trabajador.area,
    inicio: periodo.inicio,
    fin: periodo.fin,
    ingresa: sumarDiasIso(periodo.fin, 1),
    enDescanso: !!activo,
  };
}

interface DashboardRelevosProps {
  onVerPlanilla: () => void;
}

export const DashboardRelevos: React.FC<DashboardRelevosProps> = ({ onVerPlanilla }) => {
  const { token } = useAuth();
  const [data, setData] = useState<ApiResponse | null>(null);
  const [trabajadores, setTrabajadores] = useState<TrabajadorPizarra[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState<string>('');
  const [filtroArea, setFiltroArea] = useState<string>('TODAS');
  const [filtroEstado, setFiltroEstado] = useState<EstadoPizarra | 'TODOS'>('TODOS');
  const [fechaReferencia, setFechaReferencia] = useState<string>(() => obtenerHoyPeruIso());

  const fetchNotificaciones = useCallback(async () => {
    if (!token || !/^\d{4}-\d{2}-\d{2}$/.test(fechaReferencia)) return;
    try {
      setLoading(true);
      setError(null);
      const [resTurnos, resTrabajadores] = await Promise.all([
        fetch(
          `/api/notificaciones/proximos-turnos?fechaReferencia=${encodeURIComponent(
            fechaReferencia
          )}&diasVentana=7`,
          { headers: { Authorization: `Bearer ${token}` } }
        ),
        fetch('/api/trabajadores', { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      if (resTurnos.status === 401 || resTrabajadores.status === 401) {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        throw new Error('Sesión expirada o no autorizada');
      }
      if (!resTurnos.ok) {
        throw new Error(`Error al consultar relevos: HTTP ${resTurnos.status}`);
      }
      if (!resTrabajadores.ok) {
        throw new Error(`Error al consultar colaboradores: HTTP ${resTrabajadores.status}`);
      }

      const [json, jsonTrabajadores] = await Promise.all([
        resTurnos.json(),
        resTrabajadores.json(),
      ]);

      if (!json.success || !jsonTrabajadores.success) {
        throw new Error('Respuesta no satisfactoria del servidor');
      }

      setData(json);
      setTrabajadores(jsonTrabajadores.data || []);
    } catch (err: any) {
      setError(err.message || 'Error al conectar con la API');
    } finally {
      setLoading(false);
    }
  }, [token, fechaReferencia]);

  useEffect(() => {
    fetchNotificaciones();
  }, [fetchNotificaciones]);

  useEffect(() => {
    const onUpdated = () => fetchNotificaciones();
    window.addEventListener('notificaciones:updated', onUpdated);
    return () => window.removeEventListener('notificaciones:updated', onUpdated);
  }, [fetchNotificaciones]);

  const areasDisponibles = Array.from(
    new Set([
      'Taller Mina',
      'Carpintería Externa',
      ...trabajadores.map((t) => t.area).filter(Boolean),
    ])
  ).sort();

  const todasFilas = trabajadores
    .map((t) => obtenerFilaPizarra(t, fechaReferencia))
    .filter((f): f is FilaPizarra => f !== null);

  const filasPizarraBase = todasFilas
    .filter((f) => {
      const coincideTexto =
        f.nombres.toLowerCase().includes(busqueda.toLowerCase()) ||
        f.area.toLowerCase().includes(busqueda.toLowerCase());
      const coincideArea =
        filtroArea === 'TODAS' || f.area.toLowerCase() === filtroArea.toLowerCase();
      return coincideTexto && coincideArea;
    })
    .sort((a, b) => a.nombres.localeCompare(b.nombres));

  const gruposPizarra = (Object.keys(GRUPOS_PIZARRA) as EstadoPizarra[]).map((estado) => ({
    estado,
    ...GRUPOS_PIZARRA[estado],
    filas: filasPizarraBase.filter((f) => obtenerEstadoPizarra(f, fechaReferencia) === estado),
  }));

  // KPIs alineados con la App Móvil
  const totalEnDescansoHoy = todasFilas.filter((f) => f.enDescanso).length;
  const totalEnMinaHoy = todasFilas.length - totalEnDescansoHoy;
  const totalYaEnMinaHoy =
    data?.data?.filter((e) => e.tipo === 'RETORNO_HOY').length ??
    data?.estadisticas.retornosHoy ??
    0;
  const totalVentasYPermisos =
    data?.data?.filter((e) => e.tipo === 'VENTA_ACTIVA' || e.tipo === 'PERMISO_ACTIVO').length ??
    data?.estadisticas.ventas ??
    0;

  return (
    <div className="w-full space-y-5 animate-in fade-in duration-200">
      {/* Top Bar Operativa con Filtros y Fecha */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600 shadow-sm shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-900 tracking-tight">
                PANEL DE RELEVOS Y OPERACIONES DIARIAS
              </h2>
              <p className="text-[11px] text-slate-500">
                Monitoreo activo del régimen 30x10, personal en mina, descansos y ventas
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center space-x-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
              <span className="text-[11px] font-bold text-slate-500">Fecha Base:</span>
              <input
                type="date"
                value={fechaReferencia}
                onChange={(e) => {
                  if (e.target.value) setFechaReferencia(e.target.value);
                }}
                className="bg-transparent text-xs font-semibold text-slate-800 outline-none cursor-pointer"
              />
            </div>

            <div className="relative min-w-[190px] flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar colaborador..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500/20 transition"
              />
            </div>

            <div className="flex items-center space-x-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={filtroArea}
                onChange={(e) => setFiltroArea(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer"
              >
                <option value="TODAS">Todas las Áreas</option>
                {areasDisponibles.map((area) => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={fetchNotificaciones}
              disabled={loading}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
              title="Recargar datos de relevos"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-600' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onVerPlanilla}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs shadow-sm hover:shadow-md transition active:scale-95"
            >
              <span>Ver en Planilla Mensual</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Tarjetas de Métricas Rápidas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              En Descanso Hoy
            </span>
            <div className="text-2xl font-black text-violet-600">{totalEnDescansoHoy}</div>
            <span className="text-[10px] text-slate-500">Bloque libre de 10 días</span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-violet-50 border border-violet-100 flex items-center justify-center text-violet-600">
            <Moon className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              En Mina Trabajando
            </span>
            <div className="text-2xl font-black text-amber-600">{totalEnMinaHoy}</div>
            <span className="text-[10px] text-slate-500">
              {data?.estadisticas.iniciosDescanso ?? 0} bajan en los próx. 7 días
            </span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600">
            <Briefcase className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Ya en Mina Hoy
            </span>
            <div className="text-2xl font-black text-emerald-600">{totalYaEnMinaHoy}</div>
            <span className="text-[10px] text-slate-500">
              Culminan ciclo 30 días • {data?.estadisticas.hoy ?? 0} alertas hoy
            </span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
            <LogIn className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Ventas / Permisos (7d)
            </span>
            <div className="text-2xl font-black text-cyan-600">{totalVentasYPermisos}</div>
            <span className="text-[10px] text-slate-500">Excepciones programadas</span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-cyan-50 border border-cyan-100 flex items-center justify-center text-cyan-600">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Pizarra Operativa */}
      {loading ? (
        <div className="bg-white rounded-2xl p-16 text-center border border-slate-200 flex flex-col items-center justify-center space-y-3">
          <div className="h-8 w-8 rounded-full border-2 border-amber-500 border-t-transparent animate-spin"></div>
          <span className="text-xs font-semibold text-slate-600">Cargando tablero operativo de relevos...</span>
        </div>
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center text-rose-800 text-sm space-y-2">
          <p className="font-bold">No se pudo cargar el panel de relevos</p>
          <p className="text-xs text-rose-600">{error}</p>
          <button
            type="button"
            onClick={fetchNotificaciones}
            className="mt-2 px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Filtro por estado */}
          <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-3 bg-slate-50 border-b border-slate-200">
            <button
              type="button"
              onClick={() => setFiltroEstado('TODOS')}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition ${
                filtroEstado === 'TODOS'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
              }`}
            >
              Todos ({filasPizarraBase.length})
            </button>
            {gruposPizarra.map(({ estado, titulo, Icono, claseTexto, filas }) => {
              const activo = filtroEstado === estado;
              return (
                <button
                  type="button"
                  key={estado}
                  onClick={() => setFiltroEstado(estado)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-bold border transition ${
                    activo
                      ? `bg-amber-50/70 border-current ${claseTexto} shadow-sm`
                      : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Icono className="w-3 h-3" />
                  {titulo} ({filas.length})
                </button>
              );
            })}
          </div>

          {/* Encabezado */}
          <div className="grid grid-cols-[1.6fr_1fr_1fr_1fr] sm:grid-cols-[2fr_1fr_1fr_1fr] gap-1.5 sm:gap-2 px-3 sm:px-4 py-3 bg-slate-50 border-b-2 border-amber-200">
            <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
              Colaborador
            </span>
            <span className="text-center text-[10px] font-black text-slate-500 uppercase tracking-wider">
              Inicio Desc.
            </span>
            <span className="text-center text-[10px] font-black text-slate-500 uppercase tracking-wider">
              Fin Desc.
            </span>
            <span className="text-center text-[10px] font-black text-amber-700 uppercase tracking-wider">
              Ingresa a Mina
            </span>
          </div>

          {filasPizarraBase.length === 0 ? (
            <div className="text-center py-14 text-slate-400 text-xs">
              <CheckCircle2 className="w-6 h-6 mx-auto mb-1.5 text-slate-300" />
              {trabajadores.length === 0
                ? 'No hay colaboradores con periodos 30x10 registrados.'
                : 'No hay colaboradores que coincidan con tu búsqueda o área.'}
            </div>
          ) : (
            (() => {
              const visibles = gruposPizarra.filter(
                (g) => (filtroEstado === 'TODOS' || filtroEstado === g.estado) && g.filas.length > 0
              );
              if (visibles.length === 0) {
                return (
                  <div className="text-center py-12 text-slate-400 text-xs">
                    <CheckCircle2 className="w-6 h-6 mx-auto mb-1.5 text-slate-300" />
                    No hay colaboradores en esta categoría.
                  </div>
                );
              }
              return visibles.map(({ estado, titulo, Icono, claseTexto, clasePunto, filas }) => (
                <div key={estado}>
                  <div className={`flex items-center gap-2 px-3 sm:px-4 py-1.5 bg-slate-50/80 border-b border-slate-100 ${claseTexto}`}>
                    <Icono className="w-3 h-3" />
                    <span className="text-[10px] font-black uppercase tracking-wider flex-1">{titulo}</span>
                    <span className="text-[10px] font-black">{filas.length}</span>
                  </div>
                  {filas.map((fila, idx) => {
                    const ingresaHoy = fila.ingresa === fechaReferencia;
                    return (
                      <div
                        key={fila.trabajadorId}
                        className={`grid grid-cols-[1.6fr_1fr_1fr_1fr] sm:grid-cols-[2fr_1fr_1fr_1fr] gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 items-center hover:bg-slate-50/70 transition ${
                          idx !== filas.length - 1 ? 'border-b border-slate-100' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`h-2 w-2 rounded-full shrink-0 ${clasePunto}`} />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">{fila.nombres}</p>
                            <div className="flex items-center gap-1.5">
                              <p className="text-[10px] text-slate-400 truncate">{fila.area}</p>
                              {ingresaHoy && (
                                <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                  Ya en mina hoy
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="text-center text-xs font-semibold text-slate-700 font-mono">
                          {formatFechaPizarra(fila.inicio)}
                        </span>
                        <span className="text-center text-xs font-semibold text-slate-700 font-mono">
                          {formatFechaPizarra(fila.fin)}
                        </span>
                        <span className={`text-center text-xs font-black font-mono ${claseTexto}`}>
                          {formatFechaPizarra(fila.ingresa)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ));
            })()
          )}
        </div>
      )}
    </div>
  );
};
