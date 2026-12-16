import { BellRing, CalendarCheck2, User, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { Solicitud } from "../types/domain";

interface MoveToProcessModalProps {
  solicitud: Solicitud;
  defaultResponsible: string;
  onConfirm: (data: {
    scheduled_delivery_at: string;
    assigned_responsible: string;
    sara_zelaya_present: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

function toLocalDatetimeInput(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 24 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function MoveToProcessModal({
  solicitud,
  defaultResponsible,
  onConfirm,
  onClose,
}: MoveToProcessModalProps) {
  const [scheduled, setScheduled] = useState(() => toLocalDatetimeInput(solicitud.scheduled_delivery_at));
  const [responsible, setResponsible] = useState(solicitud.assigned_responsible || defaultResponsible);
  const [saraPresent, setSaraPresent] = useState(solicitud.sara_zelaya_present);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!scheduled || !responsible.trim()) {
      setError("Debes asignar fecha/hora de entrega y responsable");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onConfirm({
        scheduled_delivery_at: new Date(scheduled).toISOString(),
        assigned_responsible: responsible.trim(),
        sara_zelaya_present: saraPresent,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo programar la entrega");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className="glass-panel-strong w-full max-w-md rounded-3xl p-6">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
              Pasar a En Proceso
            </span>
            <h3 className="mt-1.5 text-lg font-extrabold text-slate-900">
              {solicitud.code} · {solicitud.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-200/60"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
              <CalendarCheck2 className="h-4 w-4 text-sky-600" />
              Fecha y Hora de Entrega
            </label>
            <input
              type="datetime-local"
              value={scheduled}
              onChange={(e) => setScheduled(e.target.value)}
              required
              className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm font-semibold text-slate-900"
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
              <User className="h-4 w-4 text-sky-600" />
              Responsable Asignado
            </label>
            <input
              type="text"
              value={responsible}
              onChange={(e) => setResponsible(e.target.value)}
              placeholder="Nombre completo del responsable"
              required
              className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm font-semibold text-slate-900"
            />
          </div>

          <div className="rounded-2xl border border-emerald-300/60 bg-emerald-500/10 p-3.5">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={`h-3 w-3 rounded-full ${
                    saraPresent ? "bg-emerald-500 ring-4 ring-emerald-500/25" : "bg-slate-300"
                  }`}
                />
                <div>
                  <p className="text-xs font-bold text-slate-900">Asistencia de Sara Zelaya</p>
                  <p className="text-[11px] text-slate-600">
                    Marca el evento con punto verde y etiqueta &ldquo;Sara Zelaya&rdquo;
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={saraPresent}
                onChange={(e) => setSaraPresent(e.target.checked)}
                className="h-5 w-5 rounded accent-emerald-600"
              />
            </label>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl bg-sky-500/10 p-3 text-xs font-medium text-sky-900">
            <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <span>
              Al guardar, se creará automáticamente el evento en el calendario móvil con{" "}
              <strong>alarma crítica 5 horas antes</strong>.
            </span>
          </div>

          {error && (
            <div className="rounded-2xl bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-white/70"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-2xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white shadow-md hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? "Programando..." : "Programar y Crear Evento"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
