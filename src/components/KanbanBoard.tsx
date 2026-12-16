import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  Plus,
  Radar,
  Search,
  Users,
  Vote,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useRealtimeTick } from "../hooks/useRealtimeTick";
import { updateSolicitud } from "../services/api";
import type {
  ColoniaSector,
  SemaphoreColor,
  Solicitud,
  SolicitudStatus,
  SolicitudTipo,
  UserProfile,
} from "../types/domain";
import { formatLiveTimer, formatMaterialsSummary, getSemaphoreMeta } from "../utils/semaphore";
import { MoveToProcessModal } from "./MoveToProcessModal";
import { SolicitudModal } from "./SolicitudModal";

interface KanbanBoardProps {
  tipo: SolicitudTipo;
  solicitudes: Solicitud[];
  allSolicitudes: Solicitud[];
  colonias: ColoniaSector[];
  profile: UserProfile;
  onRefresh: () => Promise<void>;
}

const COLUMNS: { id: SolicitudStatus; title: string; subtitle: string; badgeClass: string }[] = [
  {
    id: "recibida",
    title: "Recibida",
    subtitle: "Temporizador activo",
    badgeClass: "bg-sky-500/15 text-sky-800",
  },
  {
    id: "en_proceso",
    title: "En Proceso",
    subtitle: "Fecha y responsable asignados",
    badgeClass: "bg-amber-500/15 text-amber-800",
  },
  {
    id: "entregada",
    title: "Entregada",
    subtitle: "Cumplimiento verificado",
    badgeClass: "bg-emerald-500/15 text-emerald-800",
  },
];

export function KanbanBoard({
  tipo,
  solicitudes,
  allSolicitudes,
  colonias,
  profile,
  onRefresh,
}: KanbanBoardProps) {
  const nowMs = useRealtimeTick(1000);
  const [search, setSearch] = useState("");
  const [semaphoreFilter, setSemaphoreFilter] = useState<SemaphoreColor | "all">("all");
  const [onlySara, setOnlySara] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [selected, setSelected] = useState<Solicitud | null>(null);
  const [movingToProcess, setMovingToProcess] = useState<Solicitud | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return solicitudes.filter((s) => {
      if (s.tipo !== tipo) return false;
      if (onlySara && !s.sara_zelaya_present) return false;
      const sem = getSemaphoreMeta(s.received_at, s.delivered_at, nowMs);
      if (semaphoreFilter !== "all" && sem.color !== semaphoreFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.colonia_canton.toLowerCase().includes(q) ||
        (s.assigned_responsible ?? "").toLowerCase().includes(q)
      );
    });
  }, [solicitudes, tipo, onlySara, semaphoreFilter, search, nowMs]);

  const stats = useMemo(() => {
    const scoped = solicitudes.filter((s) => s.tipo === tipo);
    const totalPeople = scoped.reduce((acc, s) => acc + (s.benefited_people_count || 0), 0);
    const totalVotes = scoped.reduce((acc, s) => acc + (s.adult_voters_count || 0), 0);
    const critical = scoped.filter(
      (s) => s.status !== "entregada" && getSemaphoreMeta(s.received_at, s.delivered_at, nowMs).color === "rojo",
    ).length;
    const saraCount = scoped.filter((s) => s.sara_zelaya_present).length;
    return { count: scoped.length, totalPeople, totalVotes, critical, saraCount };
  }, [solicitudes, tipo, nowMs]);

  const handleMoveStatus = async (item: Solicitud, nextStatus: SolicitudStatus) => {
    if (item.status === nextStatus) return;
    if (nextStatus === "en_proceso" && (!item.scheduled_delivery_at || !item.assigned_responsible)) {
      setMovingToProcess(item);
      return;
    }
    setBusyId(item.id);
    try {
      await updateSolicitud(item.id, { status: nextStatus });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & KPIs */}
      <div className="glass-panel rounded-[2rem] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              {tipo === "comunidad" ? "Gestión de Comunidades" : "Gestión de Familias"}
            </h1>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              Flujo Kanban con semáforo de 30 días (Verde 0–10d · Amarillo 11–20d · Rojo 21–30+d)
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelected(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-slate-900 to-sky-900 px-5 py-3 text-xs font-bold text-white shadow-lg shadow-slate-900/20 transition hover:brightness-110"
          >
            <Plus className="h-4 w-4" />
            Nueva Solicitud ({tipo === "comunidad" ? "Comunidad" : "Familia"})
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-white/70 p-3.5">
            <p className="text-[11px] font-bold uppercase text-slate-500">Total Activas/Hist.</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">{stats.count}</p>
          </div>
          <div className="rounded-2xl bg-white/70 p-3.5">
            <p className="text-[11px] font-bold uppercase text-slate-500">
              {tipo === "comunidad" ? "Personas Beneficiadas" : "Votos Proyectados"}
            </p>
            <p className="mt-1 text-2xl font-extrabold text-sky-700">
              {tipo === "comunidad" ? stats.totalPeople : stats.totalVotes}
            </p>
          </div>
          <div className="rounded-2xl bg-white/70 p-3.5">
            <p className="text-[11px] font-bold uppercase text-slate-500">Semáforo Rojo (+20d)</p>
            <p className="mt-1 text-2xl font-extrabold text-rose-600">{stats.critical}</p>
          </div>
          <div className="rounded-2xl bg-white/70 p-3.5">
            <p className="text-[11px] font-bold uppercase text-slate-500">Con Sara Zelaya</p>
            <p className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-emerald-700">
              <span className="h-3 w-3 rounded-full bg-emerald-500" />
              {stats.saraCount}
            </p>
          </div>
        </div>

        {/* Filter bar */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[210px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código, colonia, título o responsable..."
              className="glass-input w-full rounded-2xl py-2 pl-10 pr-4 text-xs font-semibold"
            />
          </div>

          <div className="flex items-center gap-1 rounded-2xl bg-white/65 p-1">
            {(["all", "verde", "amarillo", "rojo"] as const).map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setSemaphoreFilter(color)}
                className={`rounded-xl px-3 py-1.5 text-[11px] font-bold capitalize transition ${
                  semaphoreFilter === color ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-white"
                }`}
              >
                {color === "all" ? "Todos" : color}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOnlySara((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-bold transition ${
              onlySara ? "bg-emerald-600 text-white shadow-sm" : "bg-white/75 text-slate-700 hover:bg-white"
            }`}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white" />
            Solo Sara Zelaya
          </button>
        </div>
      </div>

      {/* Kanban Columns */}
      <div className="grid gap-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const cards = filtered.filter((s) => s.status === col.id);
          return (
            <section
              key={col.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (!draggingId) return;
                const item = filtered.find((s) => s.id === draggingId);
                setDraggingId(null);
                if (item) void handleMoveStatus(item, col.id);
              }}
              className="glass-panel flex min-h-[420px] flex-col rounded-[2rem] p-4"
            >
              <div className="mb-3 flex items-center justify-between px-1">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">{col.title}</h2>
                  <p className="text-[11px] font-medium text-slate-500">{col.subtitle}</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${col.badgeClass}`}>
                  {cards.length}
                </span>
              </div>

              <div className="flex-1 space-y-3">
                {cards.length === 0 ? (
                  <div className="flex h-36 items-center justify-center rounded-2xl border border-dashed border-slate-300/80 text-xs font-semibold text-slate-400">
                    Sin solicitudes en {col.title}
                  </div>
                ) : (
                  cards.map((item) => {
                    const sem = getSemaphoreMeta(item.received_at, item.delivered_at, nowMs);
                    const timer = formatLiveTimer(item.received_at, item.delivered_at, nowMs);

                    return (
                      <article
                        key={item.id}
                        draggable
                        onDragStart={() => setDraggingId(item.id)}
                        onDragEnd={() => setDraggingId(null)}
                        className={`glass-panel-strong cursor-pointer rounded-2xl p-4 transition hover:-translate-y-0.5 ${sem.ringClass} ${
                          busyId === item.id ? "opacity-60" : ""
                        }`}
                        onClick={() => {
                          setSelected(item);
                          setModalOpen(true);
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="rounded-lg bg-slate-900/5 px-2 py-0.5 text-[11px] font-extrabold text-slate-700">
                            {item.code}
                          </span>
                          <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${sem.badgeClass}`}>
                            {sem.label}
                          </span>
                        </div>

                        <h3 className="mt-2 text-sm font-extrabold text-slate-900">{item.title}</h3>
                        <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-slate-500">
                          <MapPin className="h-3.5 w-3.5 text-sky-600" />
                          {item.colonia_canton} · {item.radius_meters}m
                        </p>

                        <p className="mt-2 rounded-xl bg-white/75 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700">
                          {formatMaterialsSummary(item)}
                        </p>

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {item.sara_zelaya_present && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                              <span className="h-2 w-2 rounded-full bg-emerald-500" />
                              Sara Zelaya
                            </span>
                          )}

                          {item.tipo === "comunidad" ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                              <Users className="h-3 w-3" />
                              {item.benefited_people_count} pers.
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                              <Vote className="h-3 w-3" />
                              {item.adult_voters_count} votos
                            </span>
                          )}

                          {item.is_voting_center && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              Centro Votación
                            </span>
                          )}

                          {item.overlap_detected && (
                            <span
                              title="Solapamiento espacial detectado"
                              className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-900"
                            >
                              <Radar className="h-3 w-3" />
                              Solapado
                            </span>
                          )}

                          {item.concentration_alert && (
                            <span
                              title="Alerta de concentración territorial"
                              className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-900"
                            >
                              <AlertTriangle className="h-3 w-3" />
                              Concentración
                            </span>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-slate-200/70 pt-2.5 text-[11px] font-bold">
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            {timer}
                          </span>
                          {item.scheduled_delivery_at && (
                            <span className="inline-flex items-center gap-1 text-sky-700">
                              <Calendar className="h-3.5 w-3.5" />
                              {new Date(item.scheduled_delivery_at).toLocaleDateString("es-SV")}
                            </span>
                          )}
                        </div>

                        {/* Quick touch-friendly workflow transitions */}
                        <div
                          className="mt-2.5 flex gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {col.id === "recibida" && (
                            <button
                              type="button"
                              onClick={() => setMovingToProcess(item)}
                              className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-amber-500/15 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-500/25"
                            >
                              Pasar a En Proceso
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {col.id === "en_proceso" && (
                            <button
                              type="button"
                              onClick={() => void handleMoveStatus(item, "entregada")}
                              className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-500/15 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-500/25"
                            >
                              Marcar Entregada
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>

      {modalOpen && (
        <SolicitudModal
          tipo={tipo}
          existing={selected}
          allSolicitudes={allSolicitudes}
          colonias={colonias}
          profile={profile}
          onSaved={onRefresh}
          onClose={() => setModalOpen(false)}
        />
      )}

      {movingToProcess && (
        <MoveToProcessModal
          solicitud={movingToProcess}
          defaultResponsible={profile.full_name}
          onConfirm={async (data) => {
            await updateSolicitud(movingToProcess.id, {
              status: "en_proceso",
              scheduled_delivery_at: data.scheduled_delivery_at,
              assigned_responsible: data.assigned_responsible,
              sara_zelaya_present: data.sara_zelaya_present,
              sara_zelaya_verified: true,
            });
            setMovingToProcess(null);
            await onRefresh();
          }}
          onClose={() => setMovingToProcess(null)}
        />
      )}
    </div>
  );
}
