import {
  Bell,
  Calendar as CalendarIcon,
  CheckCircle2,
  Download,
  ExternalLink,
  MapPin,
  RefreshCw,
} from "lucide-react";
import { useEffect, useState } from "react";
import { updateCalendarSyncStatus } from "../services/api";
import type { CalendarEventItem } from "../types/domain";
import { buildGoogleCalendarUrl, downloadIcsFile } from "../utils/calendarIcs";

interface CalendarViewProps {
  events: CalendarEventItem[];
  onRefresh: () => Promise<void>;
}

export function CalendarView({ events, onRefresh }: CalendarViewProps) {
  const [onlySara, setOnlySara] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | "unsupported">(
    typeof Notification !== "undefined" ? Notification.permission : "unsupported",
  );
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const visibleEvents = onlySara ? events.filter((e) => e.sara_zelaya_present) : events;

  // Check active 5-hour alarms while app is open
  useEffect(() => {
    if (notifPermission !== "granted") return;
    const checkAlarms = () => {
      const now = Date.now();
      for (const ev of events) {
        if (ev.sync_status === "cancelado") continue;
        const start = new Date(ev.start_at).getTime();
        const diffHours = (start - now) / 3_600_000;
        const key = `alarm_sent_${ev.id}_${ev.start_at}`;
        if (diffHours > 0 && diffHours <= 5.05 && !sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, "1");
          new Notification(`Alarma 5h antes · ${ev.title}`, {
            body: `${ev.location_text}\nInicio: ${new Date(ev.start_at).toLocaleString("es-SV")}`,
          });
        }
      }
    };
    checkAlarms();
    const id = window.setInterval(checkAlarms, 60_000);
    return () => window.clearInterval(id);
  }, [events, notifPermission]);

  const requestNotifications = async () => {
    if (typeof Notification === "undefined") return;
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
  };

  const handleSyncChange = async (ev: CalendarEventItem, status: CalendarEventItem["sync_status"]) => {
    setSyncingId(ev.id);
    try {
      await updateCalendarSyncStatus(ev.id, status);
      await onRefresh();
    } finally {
      setSyncingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="glass-panel rounded-[2rem] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
              <CalendarIcon className="h-6 w-6 text-sky-600" />
              Agenda y Sincronización Móvil (iOS / Android)
            </h1>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              Cada entrega programada incluye alarma crítica 5 horas antes y marca visual de Sara Zelaya
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {notifPermission !== "granted" && notifPermission !== "unsupported" && (
              <button
                type="button"
                onClick={requestNotifications}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-500/25"
              >
                <Bell className="h-4 w-4" />
                Activar Alertas en Navegador
              </button>
            )}

            <button
              type="button"
              onClick={() => setOnlySara((p) => !p)}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-bold ${
                onlySara ? "bg-emerald-600 text-white" : "bg-white/75 text-slate-700"
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white" />
              Solo Sara Zelaya
            </button>

            <button
              type="button"
              disabled={visibleEvents.length === 0}
              onClick={() => downloadIcsFile(visibleEvents, "agenda-santiago-de-maria.ics")}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-md hover:bg-slate-800 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              Exportar Todos (.ics iOS/Android)
            </button>
          </div>
        </div>

        <div className="mt-5 space-y-3">
          {visibleEvents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm font-semibold text-slate-500">
              No hay entregas programadas todavía. Mueve una solicitud a &ldquo;En Proceso&rdquo; y asigna fecha para generar el evento automáticamente.
            </div>
          ) : (
            visibleEvents.map((ev) => (
              <div
                key={ev.id}
                className={`glass-panel-strong flex flex-col justify-between gap-4 rounded-2xl p-4 sm:flex-row sm:items-center ${
                  ev.sara_zelaya_present ? "border-l-4 border-l-emerald-500" : "border-l-4 border-l-sky-500"
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {ev.sara_zelaya_present && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                        Sara Zelaya
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      <Bell className="h-3 w-3" />
                      Alarma 5h antes
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        ev.sync_status === "confirmado"
                          ? "bg-emerald-600 text-white"
                          : ev.sync_status === "sincronizado"
                            ? "bg-sky-600 text-white"
                            : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      <RefreshCw className="h-3 w-3" />
                      {ev.sync_status}
                    </span>
                  </div>

                  <h3 className="text-sm font-extrabold text-slate-900">{ev.title}</h3>
                  <p className="text-xs font-semibold text-slate-600">
                    {new Date(ev.start_at).toLocaleString("es-SV", {
                      dateStyle: "full",
                      timeStyle: "short",
                    })}
                  </p>
                  <p className="flex items-center gap-1 text-xs font-medium text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-sky-600" />
                    {ev.location_text}
                  </p>
                  <pre className="whitespace-pre-wrap rounded-xl bg-white/70 p-2.5 font-sans text-[11px] text-slate-700">
                    {ev.description}
                  </pre>
                </div>

                <div className="flex shrink-0 flex-col gap-2 sm:w-52">
                  <a
                    href={buildGoogleCalendarUrl(ev)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => void handleSyncChange(ev, "sincronizado")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white hover:bg-sky-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Google Calendar
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      downloadIcsFile([ev], `entrega-${ev.id.slice(0, 8)}.ics`);
                      void handleSyncChange(ev, "sincronizado");
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Apple / Móvil (.ics)
                  </button>

                  <button
                    type="button"
                    disabled={syncingId === ev.id}
                    onClick={() => void handleSyncChange(ev, "confirmado")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Confirmar Sincronizado
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
