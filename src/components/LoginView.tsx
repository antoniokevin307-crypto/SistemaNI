import { Lock, MapPin, Shield, UserCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { formatDuiInput } from "../lib/supabase";

interface LoginViewProps {
  onSignIn: (dui: string, password: string) => Promise<void>;
  externalError: string | null;
}

export function LoginView({ onSignIn, externalError }: LoginViewProps) {
  const [dui, setDui] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await onSignIn(dui, password);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Error de autenticación");
    } finally {
      setSubmitting(false);
    }
  };

  const errorMessage = localError ?? externalError;

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="glass-panel-strong w-full max-w-md rounded-[2rem] p-7 sm:p-9">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-sky-500 via-cyan-500 to-emerald-500 text-white shadow-xl shadow-sky-500/25">
            <MapPin className="h-8 w-8" />
          </div>
          <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 px-3 py-1 text-xs font-bold text-sky-700">
            <Shield className="h-3.5 w-3.5" />
            Santiago de María · Usulután Norte
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Sistema NI</h1>
          <p className="mt-1 text-sm text-slate-500">
            Plataforma Estratégica GIS de Gestión Social
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-dui" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Número de DUI
            </label>
            <div className="relative">
              <UserCheck className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="login-dui"
                type="text"
                inputMode="numeric"
                autoComplete="username"
                placeholder="00000000-0"
                value={dui}
                onChange={(e) => setDui(formatDuiInput(e.target.value))}
                required
                className="glass-input w-full rounded-2xl py-3 pl-10 pr-4 text-sm font-semibold text-slate-900 placeholder:text-slate-400"
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Contraseña
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="glass-input w-full rounded-2xl py-3 pl-10 pr-4 text-sm font-semibold text-slate-900 placeholder:text-slate-400"
              />
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-2xl border border-rose-300/70 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-700">
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-sky-900 py-3.5 text-sm font-bold text-white shadow-lg shadow-slate-900/20 transition hover:brightness-110 disabled:opacity-60"
          >
            {submitting ? "Verificando acceso..." : "Ingresar al Sistema"}
          </button>
        </form>

        <p className="mt-6 text-center text-[11px] font-medium text-slate-400">
          Acceso cifrado y auditado · Control RLS por rol activo
        </p>
      </div>
    </div>
  );
}
