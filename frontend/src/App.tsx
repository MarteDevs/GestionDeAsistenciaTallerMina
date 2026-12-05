import React, { useState, useEffect, useCallback } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { GrillaProgramacion } from './components/GrillaProgramacion';
import { DashboardRelevos } from './components/DashboardRelevos';
import { AuthModal } from './components/AuthModal';
import { AdminUsuariosModal } from './components/AdminUsuariosModal';
import { GestionTrabajadoresModal } from './components/GestionTrabajadoresModal';
import { NotificationBell } from './components/NotificationBell';
import {
  Wrench,
  LogIn,
  LogOut,
  Layers,
  UserCheck,
  UserCog,
  LayoutDashboard,
  CalendarDays,
  ShieldCheck,
  Smartphone
} from 'lucide-react';

const AppContent: React.FC = () => {
  const { usuario, token, isAuthenticated, logout } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [gestionTrabajadoresOpen, setGestionTrabajadoresOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [vistaActiva, setVistaActiva] = useState<'dashboard' | 'planilla'>('dashboard');
  const [conteoAlertasHoy, setConteoAlertasHoy] = useState<number>(0);

  // Al cambiar de sesión o rol, reiniciar vista y cerrar modales si salió de sesión
  useEffect(() => {
    if (!isAuthenticated || !usuario) {
      setVistaActiva('dashboard');
      setAdminModalOpen(false);
      setGestionTrabajadoresOpen(false);
      setConteoAlertasHoy(0);
      return;
    }
    if (usuario.rol === 'SECRETARIA') {
      setVistaActiva('planilla');
    } else {
      setVistaActiva('dashboard');
    }
  }, [isAuthenticated, usuario?.id, usuario?.rol]);

  // Consultar alertas activas de hoy para el badge del dock (descontando descartadas)
  const cargarConteoHoy = useCallback(async () => {
    if (!token || !isAuthenticated) return;
    try {
      const res = await fetch('/api/notificaciones/proximos-turnos?diasVentana=1', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
        return;
      }
      if (res.ok) {
        const json = await res.json();
        const eventos: any[] = json.data || [];
        const descartadas: string[] = json.descartadas || [];
        const hoyActivas = eventos.filter(
          (e) => e.diasRestantes === 0 && !descartadas.includes(e.id)
        ).length;
        setConteoAlertasHoy(hoyActivas);
      }
    } catch {
      // Ignorar fallos de red en background
    }
  }, [token, isAuthenticated]);

  useEffect(() => {
    cargarConteoHoy();
  }, [cargarConteoHoy, refreshTrigger]);

  useEffect(() => {
    const onNotifUpdated = () => cargarConteoHoy();
    window.addEventListener('notificaciones:updated', onNotifUpdated);
    return () => window.removeEventListener('notificaciones:updated', onNotifUpdated);
  }, [cargarConteoHoy]);

  const esSoloLectura = usuario?.rol === 'SECRETARIA' || usuario?.rol === 'TRABAJADOR';
  const esAdmin = usuario?.rol === 'ADMIN';

  return (
    <div className="min-h-screen bg-slate-100/90 text-slate-800 flex flex-col font-sans selection:bg-amber-500 selection:text-slate-950 pb-24">
      {/* Top Header Navbar */}
      <header className="sticky top-0 z-40 bg-slate-950 text-white border-b border-slate-800/80 shadow-md backdrop-blur-md bg-opacity-95">
        <div className="max-w-[1700px] mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-2">
          {/* Logo & Branding */}
          <div className="flex items-center space-x-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-amber-600 to-amber-400 flex items-center justify-center font-black text-slate-950 shadow-md shadow-amber-500/20 shrink-0">
              <Wrench className="w-4 h-4 stroke-[2.5]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <h1 className="text-sm font-black tracking-tight leading-none text-white">
                  TALLER MINA
                </h1>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  30x10 • 2026-2027
                </span>
              </div>
              <span className="text-[10px] text-slate-400 font-medium hidden sm:block truncate">
                Gestión de Turnos, Proyección 30x10 y Excepciones Dinámicas
              </span>
            </div>
          </div>

          {/* Right Action Bar */}
          <div className="flex items-center space-x-2 shrink-0">
            {isAuthenticated && usuario ? (
              <div className="flex items-center space-x-2">
                <NotificationBell
                  onSelectFecha={() => {
                    if (usuario.rol !== 'SECRETARIA') {
                      setVistaActiva('planilla');
                    }
                  }}
                />

                {/* Gestión de Personal (Exclusivo Admin en Backend) */}
                {esAdmin && (
                  <button
                    onClick={() => setGestionTrabajadoresOpen(true)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs transition"
                    title="Gestionar personal, altas, bajas y proyección 2027"
                  >
                    <UserCog className="w-4 h-4 text-amber-400" />
                    <span className="hidden md:inline">Personal & Ciclos 30x10</span>
                  </button>
                )}

                {esAdmin && (
                  <button
                    onClick={() => setAdminModalOpen(true)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 font-semibold text-xs transition"
                    title="Crear, aprobar o gestionar cuentas de usuario"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span className="hidden md:inline">Usuarios</span>
                  </button>
                )}

                <div className="flex items-center space-x-2 px-2.5 py-1 rounded-xl bg-slate-900 border border-slate-800">
                  <div className="h-6 w-6 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center text-xs font-bold">
                    {usuario.nombres.charAt(0).toUpperCase()}
                  </div>
                  <div className="text-left hidden sm:block">
                    <div className="text-xs font-bold leading-none max-w-[140px] truncate">{usuario.nombres}</div>
                    <span className="text-[10px] text-amber-400/90 font-semibold leading-none">{usuario.rol}</span>
                  </div>
                </div>

                <button
                  onClick={logout}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-white/5 transition"
                  title="Cerrar Sesión"
                  aria-label="Cerrar Sesión"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="flex items-center space-x-2 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs shadow-md shadow-amber-500/20 transition"
              >
                <LogIn className="w-4 h-4" />
                <span>Iniciar Sesión</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Dashboard */}
      <main className="flex-1 max-w-[1700px] mx-auto w-full p-3 sm:p-5 space-y-3">
        {!isAuthenticated ? (
          <div className="flex flex-col items-center justify-center py-12 sm:py-16 px-4">
            <div className="w-full max-w-lg rounded-3xl bg-white border border-slate-200/80 shadow-xl overflow-hidden">
              <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-amber-950 p-7 text-white text-center">
                <div className="h-14 w-14 mx-auto rounded-2xl bg-amber-500/20 border border-amber-500/30 text-amber-400 flex items-center justify-center shadow-lg mb-4">
                  <ShieldCheck className="w-7 h-7 stroke-[2.2]" />
                </div>
                <h2 className="text-xl font-black tracking-tight">
                  Sistema de Asistencia Taller Mina
                </h2>
                <p className="text-xs text-slate-300 mt-1.5">
                  Control operativo de turnos atípicos 30x10, relevos y ventas de descanso
                </p>
              </div>

              <div className="p-7 text-center space-y-5">
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Accede con tu cuenta de <b>Administrador</b>, <b>Supervisor</b> o <b>Secretaría / Asistente</b> para consultar la pizarra en tiempo real, administrar descansos o exportar reportes oficiales.
                </p>

                <div className="grid grid-cols-2 gap-2.5 text-left text-[11px] bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
                  <div className="flex items-start gap-2">
                    <CalendarDays className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-slate-800">Planilla 30x10</div>
                      <div className="text-slate-500">30 labor x 10 descanso</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Smartphone className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-slate-800">App + Web</div>
                      <div className="text-slate-500">Alertas sincronizadas</div>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => setAuthModalOpen(true)}
                  className="w-full flex items-center justify-center space-x-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/25 transition hover:scale-[1.01] active:scale-[0.99]"
                >
                  <LogIn className="w-4 h-4 stroke-[2.5]" />
                  <span>Iniciar Sesión / Solicitar Acceso</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Banner Informativo Superior */}
            <div className="no-print bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 rounded-2xl p-3.5 px-5 text-white border border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="flex items-center space-x-3">
                <div className="h-8 w-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-xs font-bold tracking-tight">PROGRAMACIÓN TALLER MINA (RÉGIMEN ATÍPICO 30x10)</h2>
                  <p className="text-[11px] text-slate-400">
                    {esSoloLectura
                      ? 'Planilla oficial de turnos 30x10 y saldos de descansos. Vista de consulta y exportación de reportes.'
                      : vistaActiva === 'dashboard'
                      ? 'Resumen de personal en mina, en descanso (10 días) y alertas de relevos próximos.'
                      : 'Las fechas base son inmutables. Haz clic sobre cualquier día para registrar ventas (hasta 5 días) o permisos.'}
                  </p>
                </div>
              </div>
              {esAdmin && (
                <div className="flex items-center space-x-2 text-xs">
                  <button
                    onClick={() => setGestionTrabajadoresOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 font-semibold transition"
                  >
                    + Gestionar Personal / Proyectar 2027
                  </button>
                </div>
              )}
            </div>

            {/* Vistas Alternables */}
            {vistaActiva === 'dashboard' && usuario?.rol !== 'SECRETARIA' ? (
              <DashboardRelevos onVerPlanilla={() => setVistaActiva('planilla')} />
            ) : (
              <GrillaProgramacion refreshTrigger={refreshTrigger} />
            )}
          </>
        )}
      </main>

      {/* Navbar Dock Flotante */}
      {isAuthenticated && usuario?.rol !== 'SECRETARIA' && (
        <nav
          aria-label="Navegación principal"
          className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 sm:bottom-6 sm:left-6 sm:translate-x-0 z-40 bg-slate-950/95 text-white rounded-2xl p-1.5 shadow-2xl border border-slate-800 backdrop-blur-md flex items-center space-x-1.5 transition-all duration-200"
        >
          <button
            onClick={() => setVistaActiva('dashboard')}
            className={`relative flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-black transition-all ${
              vistaActiva === 'dashboard'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>Dashboard Relevos</span>

            {conteoAlertasHoy > 0 && (
              <span
                className={`ml-1 px-1.5 py-0.5 rounded-full text-[9px] font-black leading-none ${
                  vistaActiva === 'dashboard'
                    ? 'bg-slate-950 text-amber-400 ring-1 ring-amber-400/30'
                    : 'bg-rose-500 text-white animate-pulse'
                }`}
                title={`${conteoAlertasHoy} movimientos hoy`}
              >
                {conteoAlertasHoy}
              </span>
            )}
          </button>

          <div className="w-[1px] h-5 bg-slate-800"></div>

          <button
            onClick={() => setVistaActiva('planilla')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-black transition-all ${
              vistaActiva === 'planilla'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30'
                : 'text-slate-400 hover:text-white hover:bg-slate-900'
            }`}
          >
            <CalendarDays className="w-4 h-4" />
            <span>Planilla 30x10</span>
          </button>
        </nav>
      )}

      {/* Footer */}
      <footer className="no-print bg-white border-t border-slate-200 py-3 text-center text-xs text-slate-500">
        &copy; 2026 - 2027 Taller Mina - Sistema de Turnos Inmutables, Asistencia y Excepciones Dinámicas
      </footer>

      {/* Modales */}
      <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />
      <AdminUsuariosModal isOpen={adminModalOpen} onClose={() => setAdminModalOpen(false)} />
      <GestionTrabajadoresModal
        isOpen={gestionTrabajadoresOpen}
        onClose={() => setGestionTrabajadoresOpen(false)}
        onTrabajadoresActualizados={() => {
          setRefreshTrigger((prev) => prev + 1);
          cargarConteoHoy();
        }}
      />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
};

export default App;
