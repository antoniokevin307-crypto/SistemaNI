import {
  Activity,
  Bot,
  CheckCircle2,
  KeyRound,
  Plus,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserX,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { formatDuiInput } from "../lib/supabase";
import {
  fetchAuditLogs,
  fetchStrategicMetrics,
  getGeminiStatus,
  runGeminiAdvisor,
  setGeminiApiKey,
  superadminCreateUser,
  superadminListUsers,
  superadminUpdateUser,
} from "../services/api";
import type { AuditLogItem, StrategicMetricsResponse, UserProfile, UserRole } from "../types/domain";

interface SuperadminViewProps {
  currentUser: UserProfile;
}

export function SuperadminView({ currentUser }: SuperadminViewProps) {
  // Defense-in-depth UI guard (Postgres RLS & RPCs enforce this on server regardless)
  if (currentUser.role !== "superadmin") {
    return (
      <div className="glass-panel rounded-[2rem] p-8 text-center">
        <p className="text-sm font-extrabold text-rose-700">Acceso restringido exclusivamente a Superadmin.</p>
      </div>
    );
  }

  const [subTab, setSubTab] = useState<"users" | "audit" | "ia">("users");
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [metrics, setMetrics] = useState<StrategicMetricsResponse | null>(null);

  const [newDui, setNewDui] = useState("");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("admin");
  const [newPassword, setNewPassword] = useState("");
  const [creating, setCreating] = useState(false);

  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<UserRole>("admin");
  const [editPhone, setEditPhone] = useState("");
  const [editPassword, setEditPassword] = useState("");

  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = useState("");
  const [geminiText, setGeminiText] = useState<string | null>(null);
  const [geminiBusy, setGeminiBusy] = useState(false);

  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [u, l, m, g] = await Promise.all([
        superadminListUsers(),
        fetchAuditLogs(150),
        fetchStrategicMetrics(),
        getGeminiStatus(),
      ]);
      setUsers(u);
      setLogs(l);
      setMetrics(m);
      setGeminiConfigured(g.configured);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Error cargando datos Superadmin");
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErrMsg(null);
    setCreating(true);
    try {
      await superadminCreateUser({
        dui: newDui,
        password: newPassword,
        full_name: newName,
        role: newRole,
        phone: newPhone,
      });
      setNewDui("");
      setNewName("");
      setNewPhone("");
      setNewPassword("");
      setMsg("Administrador creado correctamente.");
      await loadAll();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "No se pudo crear usuario");
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (u: UserProfile) => {
    setErrMsg(null);
    setMsg(null);
    try {
      await superadminUpdateUser({ id: u.id, is_active: !u.is_active });
      setMsg(`Usuario ${u.full_name} ${!u.is_active ? "activado" : "desactivado"} y sesiones revocadas.`);
      await loadAll();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Error al cambiar estado");
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setErrMsg(null);
    setMsg(null);
    try {
      await superadminUpdateUser({
        id: editingUser.id,
        full_name: editName,
        role: editRole,
        phone: editPhone,
        new_password: editPassword || undefined,
      });
      setEditingUser(null);
      setEditPassword("");
      setMsg("Usuario actualizado correctamente.");
      await loadAll();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Error al actualizar usuario");
    }
  };

  const handleSaveGeminiKey = async (e: FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setMsg(null);
    try {
      const res = await setGeminiApiKey(geminiKeyInput);
      setGeminiConfigured(res.configured);
      setGeminiKeyInput("");
      setMsg(res.configured ? "Clave Gemini almacenada cifrada en servidor." : "Clave Gemini eliminada.");
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Error guardando clave");
    }
  };

  const handleRunGemini = async () => {
    setGeminiBusy(true);
    setErrMsg(null);
    try {
      const res = await runGeminiAdvisor();
      if (!res.configured) {
        setErrMsg("Configura primero una clave gratuita de Google AI Studio (Gemini) para generar el análisis narrativo.");
      } else if (res.text) {
        setGeminiText(res.text);
      } else {
        setErrMsg(res.error ?? "No se recibió respuesta de Gemini");
      }
      await loadAll();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Error ejecutando IA estratégica");
    } finally {
      setGeminiBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="glass-panel rounded-[2rem] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
              <ShieldCheck className="h-6 w-6 text-emerald-600" />
              Centro de Control Superadmin
            </h1>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              Administradores ilimitados, auditoría inmutable e inteligencia estratégica territorial
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-2xl bg-white/75 p-1">
            <button
              type="button"
              onClick={() => setSubTab("users")}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                subTab === "users" ? "bg-slate-900 text-white" : "text-slate-600"
              }`}
            >
              Administradores ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("audit")}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                subTab === "audit" ? "bg-slate-900 text-white" : "text-slate-600"
              }`}
            >
              Auditoría ({logs.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("ia")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                subTab === "ia" ? "bg-slate-900 text-white" : "text-slate-600"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              IA Estratégica
            </button>
          </div>
        </div>

        {msg && (
          <div className="mt-4 flex items-center gap-2 rounded-2xl bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-900">
            <CheckCircle2 className="h-4 w-4" />
            {msg}
          </div>
        )}
        {errMsg && (
          <div className="mt-4 rounded-2xl bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-800">
            {errMsg}
          </div>
        )}
      </div>

      {subTab === "users" && (
        <div className="grid gap-5 lg:grid-cols-3">
          <form onSubmit={handleCreateUser} className="glass-panel space-y-3.5 rounded-[2rem] p-5">
            <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-slate-800">
              <Plus className="h-4 w-4 text-sky-600" />
              Nuevo Administrador
            </h2>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">DUI (9 dígitos) *</label>
              <input
                type="text"
                required
                value={newDui}
                onChange={(e) => setNewDui(formatDuiInput(e.target.value))}
                placeholder="00000000-0"
                className="glass-input w-full rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Nombre Completo *</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nombre del administrador"
                className="glass-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">Rol *</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="glass-input w-full rounded-xl px-3 py-2 text-xs font-bold"
                >
                  <option value="admin">Administrador</option>
                  <option value="superadmin">Superadmin</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">Teléfono</label>
                <input
                  type="text"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="7000-0000"
                  className="glass-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Contraseña Inicial (min 8) *</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                className="glass-input w-full rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
            <button
              type="submit"
              disabled={creating}
              className="w-full rounded-2xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {creating ? "Creando..." : "Crear Cuenta"}
            </button>
          </form>

          <div className="glass-panel rounded-[2rem] p-5 lg:col-span-2">
            <h2 className="mb-3 text-sm font-extrabold uppercase tracking-wider text-slate-800">
              Cuentas Registradas (Sin Límite Fijo)
            </h2>
            <div className="space-y-2.5">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-white bg-white/75 p-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900">{u.full_name}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                          u.role === "superadmin" ? "bg-indigo-600 text-white" : "bg-sky-500/15 text-sky-800"
                        }`}
                      >
                        {u.role}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          u.is_active ? "bg-emerald-500/15 text-emerald-800" : "bg-rose-500/15 text-rose-800"
                        }`}
                      >
                        {u.is_active ? "Activo" : "Desactivado"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                      DUI: {u.dui_masked} {u.phone ? `· Tel: ${u.phone}` : ""} · Último acceso:{" "}
                      {u.last_login_at ? new Date(u.last_login_at).toLocaleString("es-SV") : "Nunca"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingUser(u);
                        setEditName(u.full_name);
                        setEditRole(u.role);
                        setEditPhone(u.phone ?? "");
                        setEditPassword("");
                      }}
                      className="rounded-xl bg-slate-900/5 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-900/10"
                    >
                      Editar
                    </button>
                    {u.id !== currentUser.id && (
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(u)}
                        className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold ${
                          u.is_active
                            ? "bg-rose-500/10 text-rose-700 hover:bg-rose-500/20"
                            : "bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20"
                        }`}
                      >
                        {u.is_active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                        {u.is_active ? "Desactivar" : "Reactivar"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {editingUser && (
              <form
                onSubmit={handleSaveEdit}
                className="mt-4 space-y-3 rounded-2xl border border-sky-300 bg-sky-50/90 p-4"
              >
                <p className="text-xs font-extrabold text-sky-900">
                  Editando a {editingUser.full_name} ({editingUser.dui_masked})
                </p>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Nombre completo"
                    className="glass-input rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                    className="glass-input rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    <option value="admin">Administrador</option>
                    <option value="superadmin">Superadmin</option>
                  </select>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="Teléfono"
                    className="glass-input rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                </div>
                <input
                  type="password"
                  minLength={8}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Nueva contraseña (opcional, dejar vacío para mantener)"
                  className="glass-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="rounded-xl px-3 py-1.5 text-xs font-bold text-slate-600"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-sky-700 px-4 py-1.5 text-xs font-bold text-white"
                  >
                    Guardar Cambios
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {subTab === "audit" && (
        <div className="glass-panel rounded-[2rem] p-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-slate-800">
            <Activity className="h-4 w-4 text-sky-600" />
            Registro Inmutable de Auditoría (Quién · Cuándo · Qué)
          </h2>
          <div className="max-h-[540px] overflow-auto rounded-2xl border border-white bg-white/75">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-900 text-white">
                <tr>
                  <th className="px-3.5 py-2.5">Cuándo</th>
                  <th className="px-3.5 py-2.5">Quién</th>
                  <th className="px-3.5 py-2.5">Acción</th>
                  <th className="px-3.5 py-2.5">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-sky-50/50">
                    <td className="whitespace-nowrap px-3.5 py-2.5 font-semibold text-slate-500">
                      {new Date(log.created_at).toLocaleString("es-SV")}
                    </td>
                    <td className="px-3.5 py-2.5 font-bold text-slate-900">
                      {log.actor_name ?? "Sistema"}{" "}
                      <span className="text-[11px] font-medium text-slate-400">({log.actor_dui_masked})</span>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span className="rounded-lg bg-slate-900/5 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-slate-700">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === "ia" && metrics && (
        <div className="space-y-5">
          <div className="glass-panel rounded-[2rem] p-5">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
                  <Bot className="h-5 w-5 text-emerald-600" />
                  Motor de Recomendación Estratégica (PostGIS + Gemini)
                </h2>
                <p className="text-xs font-medium text-slate-500">
                  Evalúa cobertura territorial, centros de votación rezagados y sobreconcentración mensual
                </p>
              </div>
              <button
                type="button"
                disabled={geminiBusy}
                onClick={() => void handleRunGemini()}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-sky-600 px-5 py-2.5 text-xs font-bold text-white shadow-md hover:brightness-110 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {geminiBusy ? "Consultando Gemini..." : "Generar Diagnóstico con Gemini"}
              </button>
            </div>

            {geminiText && (
              <div className="mt-4 whitespace-pre-wrap rounded-2xl border border-emerald-300 bg-emerald-50/90 p-4 text-xs font-medium leading-relaxed text-emerald-950">
                {geminiText}
              </div>
            )}

            <form
              onSubmit={handleSaveGeminiKey}
              className="mt-4 flex flex-col gap-2 rounded-2xl border border-white bg-white/65 p-3.5 sm:flex-row sm:items-center"
            >
              <KeyRound className="h-4 w-4 shrink-0 text-slate-500" />
              <span className="text-xs font-bold text-slate-700">
                Estado Gemini API: {geminiConfigured ? "Configurada en servidor" : "Sin clave (opcional gratis en Google AI Studio)"}
              </span>
              <input
                type="password"
                value={geminiKeyInput}
                onChange={(e) => setGeminiKeyInput(e.target.value)}
                placeholder="Pegar nueva GEMINI_API_KEY..."
                className="glass-input flex-1 rounded-xl px-3 py-1.5 text-xs font-semibold"
              />
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-bold text-white"
              >
                Guardar Clave
              </button>
            </form>
          </div>

          <div className="glass-panel rounded-[2rem] p-5">
            <h3 className="mb-3 text-sm font-extrabold uppercase tracking-wider text-slate-800">
              Ranking Estratégico por Sector (Santiago de María)
            </h3>
            <div className="overflow-auto rounded-2xl border border-white bg-white/75">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="px-3.5 py-2.5">Sector / Colonia</th>
                    <th className="px-3.5 py-2.5">Puntaje IA</th>
                    <th className="px-3.5 py-2.5">Entregas 30d</th>
                    <th className="px-3.5 py-2.5">Días sin visita</th>
                    <th className="px-3.5 py-2.5">Centro Votación</th>
                    <th className="px-3.5 py-2.5">Recomendación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {metrics.sectors.map((sec) => {
                    const over = sec.last_30d_count >= 5;
                    const highPriority = sec.priority_score >= 45 && !over;
                    return (
                      <tr key={sec.name} className="hover:bg-sky-50/40">
                        <td className="px-3.5 py-2.5 font-extrabold text-slate-900">
                          {sec.name}
                          <span className="ml-1.5 text-[10px] font-semibold uppercase text-slate-400">
                            {sec.sector_type}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 font-extrabold text-sky-700">{sec.priority_score}</td>
                        <td className="px-3.5 py-2.5 font-bold">
                          <span className={over ? "text-rose-600" : "text-slate-700"}>{sec.last_30d_count}</span>
                        </td>
                        <td className="px-3.5 py-2.5 font-semibold text-slate-600">{sec.days_since_last} d</td>
                        <td className="px-3.5 py-2.5 font-medium text-slate-700">
                          {sec.has_voting_center ? sec.voting_center_name ?? "Sí" : "—"}
                        </td>
                        <td className="px-3.5 py-2.5">
                          {over ? (
                            <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-bold text-rose-800">
                              Concentración Alta · Equilibrar
                            </span>
                          ) : highPriority ? (
                            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              Prioritario · Expandir Cobertura
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                              Cobertura Estable
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
