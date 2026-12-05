import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { LogIn, UserPlus, ShieldAlert, CheckCircle2, Eye, EyeOff } from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose }) => {
  const { login } = useAuth();
  const [esRegistro, setEsRegistro] = useState(false);
  const [identificador, setIdentificador] = useState('');
  const [usernameRegistro, setUsernameRegistro] = useState('');
  const [password, setPassword] = useState('');
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [nombres, setNombres] = useState('');
  const [rolSolicitado, setRolSolicitado] = useState<'SECRETARIA' | 'SUPERVISOR' | 'TRABAJADOR'>('SUPERVISOR');
  const [loading, setLoading] = useState(false);
  const [mensajeInfo, setMensajeInfo] = useState<string | null>(null);
  const [mensajeError, setMensajeError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setIdentificador('');
      setUsernameRegistro('');
      setPassword('');
      setNombres('');
      setMostrarPassword(false);
      setMensajeError(null);
      setMensajeInfo(null);
      setEsRegistro(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMensajeError(null);
    setMensajeInfo(null);

    if (esRegistro && password.length < 6) {
      setMensajeError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = esRegistro ? '/api/auth/registro' : '/api/auth/login';
      const payload = esRegistro
        ? {
            email: identificador.trim(),
            username: usernameRegistro.trim() || undefined,
            password,
            nombres: nombres.trim(),
            rol: rolSolicitado,
          }
        : { identificador: identificador.trim(), email: identificador.trim(), password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        throw new Error(`El servidor respondió con un formato inesperado (HTTP ${res.status}).`);
      }

      if (!res.ok) {
        throw new Error(data.error || 'Ocurrió un error en la solicitud.');
      }

      if (esRegistro) {
        setMensajeInfo(data.message);
        setEsRegistro(false);
        setPassword('');
        setUsernameRegistro('');
      } else {
        login(data.data.token, data.data.usuario);
        setPassword('');
        setIdentificador('');
        onClose();
      }
    } catch (err: any) {
      setMensajeError(err.message || 'Error de conexión con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-sm p-4 animate-in fade-in duration-200"
      onClick={() => !loading && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl border border-slate-100 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-amber-950 p-6 text-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="h-9 w-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold">
                {esRegistro ? <UserPlus className="w-5 h-5" /> : <LogIn className="w-5 h-5" />}
              </div>
              <h3 id="auth-modal-title" className="text-xl font-bold tracking-tight">
                {esRegistro ? 'Solicitar Nueva Cuenta' : 'Acceso al Sistema'}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana"
              className="rounded-full p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition text-lg leading-none"
            >
              &times;
            </button>
          </div>
          <p className="mt-1.5 text-xs text-slate-300">
            {esRegistro
              ? 'Envía tu solicitud de acceso. Un Administrador aprobará y activará tu cuenta.'
              : 'Ingresa con tu usuario (ej. JORGE) o correo electrónico autorizado.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {mensajeInfo && (
            <div className="flex items-start space-x-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{mensajeInfo}</span>
            </div>
          )}

          {mensajeError && (
            <div className="flex items-start space-x-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{mensajeError}</span>
            </div>
          )}

          {esRegistro && (
            <>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Nombres y Apellidos
                </label>
                <input
                  type="text"
                  required
                  value={nombres}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNombres(val);
                    if (val.toLowerCase().includes('secretaria') || val.toLowerCase().includes('asistente')) {
                      setRolSolicitado('SECRETARIA');
                    }
                  }}
                  placeholder="Ej. María López o Juan Pérez"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Usuario (Opcional)
                  </label>
                  <input
                    type="text"
                    value={usernameRegistro}
                    onChange={(e) => setUsernameRegistro(e.target.value.toUpperCase())}
                    placeholder="Ej. JPÉREZ"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Rol Solicitado
                  </label>
                  <select
                    value={rolSolicitado}
                    onChange={(e) => setRolSolicitado(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-800 bg-white focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition"
                  >
                    <option value="SUPERVISOR">Supervisor Mina</option>
                    <option value="SECRETARIA">Secretaría / Asistente</option>
                    <option value="TRABAJADOR">Trabajador (Solo lectura)</option>
                  </select>
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              {esRegistro ? 'Correo Electrónico' : 'Usuario o Correo Electrónico'}
            </label>
            <input
              type={esRegistro ? 'email' : 'text'}
              required
              value={identificador}
              onChange={(e) => setIdentificador(e.target.value)}
              placeholder={esRegistro ? 'correo@tallermina.com' : 'Ej. JORGE o correo@tallermina.com'}
              autoCapitalize="none"
              autoCorrect="off"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
              Contraseña {esRegistro && <span className="text-[10px] font-normal text-slate-400">(mín. 6 caracteres)</span>}
            </label>
            <div className="relative">
              <input
                type={mostrarPassword ? 'text' : 'password'}
                required
                minLength={esRegistro ? 6 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-200 pl-3.5 pr-10 py-2.5 text-sm text-slate-900 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition"
              />
              <button
                type="button"
                onClick={() => setMostrarPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 transition"
                aria-label={mostrarPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {mostrarPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-md shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/40 disabled:opacity-50 transition"
            >
              {loading
                ? 'Procesando...'
                : esRegistro
                ? 'Enviar Solicitud de Cuenta'
                : 'Iniciar Sesión'}
            </button>
          </div>

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => {
                setEsRegistro(!esRegistro);
                setIdentificador('');
                setUsernameRegistro('');
                setPassword('');
                setNombres('');
                setMensajeError(null);
                setMensajeInfo(null);
              }}
              className="text-xs font-semibold text-slate-600 hover:text-amber-600 transition underline underline-offset-2"
            >
              {esRegistro
                ? '¿Ya tienes una cuenta? Inicia sesión aquí'
                : '¿No tienes cuenta? Solicita registrarte'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
