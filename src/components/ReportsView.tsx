import { Camera, Download, FileBarChart2, Printer } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { fetchAnexos } from "../services/api";
import type { Solicitud, SolicitudAnexo } from "../types/domain";
import { formatMaterialsSummary, getSemaphoreMeta } from "../utils/semaphore";

interface ReportsViewProps {
  solicitudes: Solicitud[];
}

export function ReportsView({ solicitudes }: ReportsViewProps) {
  const [daysWindow, setDaysWindow] = useState<7 | 30 | 90>(7);
  const [selectedId, setSelectedId] = useState<string>(solicitudes[0]?.id ?? "");
  const [anexos, setAnexos] = useState<SolicitudAnexo[]>([]);

  useEffect(() => {
    void fetchAnexos()
      .then(setAnexos)
      .catch(() => {});
  }, [solicitudes.length]);

  const periodItems = useMemo(() => {
    const cutoff = Date.now() - daysWindow * 86_400_000;
    return solicitudes.filter((s) => new Date(s.received_at).getTime() >= cutoff);
  }, [solicitudes, daysWindow]);

  const selectedSolicitud = solicitudes.find((s) => s.id === selectedId) ?? solicitudes[0] ?? null;
  const selectedAnexos = useMemo(
    () => anexos.filter((a) => a.solicitud_id === selectedSolicitud?.id),
    [anexos, selectedSolicitud?.id],
  );

  const totals = useMemo(() => {
    return periodItems.reduce(
      (acc, s) => {
        acc.benefited += s.benefited_people_count || 0;
        acc.votes += s.adult_voters_count || 0;
        acc.cemento += s.mat_cemento || 0;
        acc.laminas += s.mat_laminas || 0;
        acc.luminarias += s.mat_luminarias || 0;
        if (s.status === "entregada") acc.delivered += 1;
        return acc;
      },
      { benefited: 0, votes: 0, cemento: 0, laminas: 0, luminarias: 0, delivered: 0 },
    );
  }, [periodItems]);

  const exportCsv = async () => {
    const headers = [
      "Código",
      "Tipo",
      "Estado",
      "Título",
      "Colonia/Cantón",
      "Materiales",
      "Beneficiados",
      "Votos",
      "Sara Zelaya",
      "Semáforo",
      "Recibida",
      "Entregada",
    ];
    const rows = periodItems.map((s) => {
      const sem = getSemaphoreMeta(s.received_at, s.delivered_at);
      return [
        s.code,
        s.tipo,
        s.status,
        `"${s.title.replace(/"/g, '""')}"`,
        `"${s.colonia_canton.replace(/"/g, '""')}"`,
        `"${formatMaterialsSummary(s).replace(/"/g, '""')}"`,
        s.benefited_people_count,
        s.adult_voters_count,
        s.sara_zelaya_present ? "Sí" : "No",
        sem.color,
        s.received_at,
        s.delivered_at ?? "",
      ].join(",");
    });

    const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reporte-${daysWindow}d-santiago-de-maria.csv`;
    a.click();
    URL.revokeObjectURL(url);

    await supabase.rpc("log_custom_audit", {
      p_action: "EXPORT_CSV_REPORT",
      p_entity_type: "report",
      p_entity_id: `${daysWindow}d`,
      p_summary: `Exportó reporte CSV (${daysWindow} días, ${periodItems.length} registros)`,
      p_after: { count: periodItems.length },
    });
  };

  return (
    <div className="space-y-5">
      {/* Weekly / Period Summary */}
      <div className="glass-panel rounded-[2rem] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
              <FileBarChart2 className="h-6 w-6 text-sky-600" />
              Reportes Semanales y Fichas con Anexos
            </h1>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              Consolidado operativo de Santiago de María, Usulután Norte con fotos Antes / Después optimizadas
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="flex rounded-2xl bg-white/75 p-1">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDaysWindow(d)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                    daysWindow === d ? "bg-slate-900 text-white" : "text-slate-600"
                  }`}
                >
                  {d === 7 ? "Semanal (7d)" : `${d} días`}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void exportCsv()}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700"
            >
              <Download className="h-4 w-4" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Printer className="h-4 w-4" />
              Imprimir / PDF
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl bg-white/75 p-3.5">
            <p className="text-[11px] font-bold text-slate-500">Solicitudes ({daysWindow}d)</p>
            <p className="mt-1 text-xl font-extrabold text-slate-900">{periodItems.length}</p>
          </div>
          <div className="rounded-2xl bg-white/75 p-3.5">
            <p className="text-[11px] font-bold text-slate-500">Entregadas</p>
            <p className="mt-1 text-xl font-extrabold text-emerald-700">{totals.delivered}</p>
          </div>
          <div className="rounded-2xl bg-white/75 p-3.5">
            <p className="text-[11px] font-bold text-slate-500">Beneficiados</p>
            <p className="mt-1 text-xl font-extrabold text-sky-700">{totals.benefited}</p>
          </div>
          <div className="rounded-2xl bg-white/75 p-3.5">
            <p className="text-[11px] font-bold text-slate-500">Votos Familiares</p>
            <p className="mt-1 text-xl font-extrabold text-indigo-700">{totals.votes}</p>
          </div>
          <div className="rounded-2xl bg-white/75 p-3.5">
            <p className="text-[11px] font-bold text-slate-500">Cemento / Láminas</p>
            <p className="mt-1 text-xl font-extrabold text-slate-900">
              {totals.cemento} / {totals.laminas}
            </p>
          </div>
          <div className="rounded-2xl bg-white/75 p-3.5">
            <p className="text-[11px] font-bold text-slate-500">Luminarias</p>
            <p className="mt-1 text-xl font-extrabold text-amber-700">{totals.luminarias}</p>
          </div>
        </div>
      </div>

      {/* Individual Request Detailed Report with Before/After Photos */}
      <div className="glass-panel rounded-[2rem] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="text-lg font-extrabold text-slate-900">Reporte Individual por Solicitud</h2>
          <select
            value={selectedSolicitud?.id ?? ""}
            onChange={(e) => setSelectedId(e.target.value)}
            className="glass-input no-print rounded-2xl px-4 py-2 text-xs font-bold"
          >
            {solicitudes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.title} ({s.colonia_canton})
              </option>
            ))}
          </select>
        </div>

        {!selectedSolicitud ? (
          <p className="mt-4 text-xs text-slate-500">No hay solicitudes para generar ficha.</p>
        ) : (
          <div className="mt-4 space-y-4 rounded-2xl border border-white bg-white/75 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-extrabold text-white">
                    {selectedSolicitud.code}
                  </span>
                  <span className="text-xs font-bold uppercase text-sky-700">{selectedSolicitud.tipo}</span>
                  {selectedSolicitud.sara_zelaya_present && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      Sara Zelaya
                    </span>
                  )}
                </div>
                <h3 className="mt-1 text-lg font-extrabold text-slate-900">{selectedSolicitud.title}</h3>
              </div>

              <div className="text-right text-xs font-semibold text-slate-600">
                <p>{selectedSolicitud.colonia_canton}</p>
                <p>Estado: {selectedSolicitud.status.replace("_", " ").toUpperCase()}</p>
              </div>
            </div>

            <div className="grid gap-3 text-xs sm:grid-cols-3">
              <div>
                <p className="font-bold text-slate-500">Materiales</p>
                <p className="font-bold text-slate-900">{formatMaterialsSummary(selectedSolicitud)}</p>
              </div>
              <div>
                <p className="font-bold text-slate-500">Impacto</p>
                <p className="font-bold text-slate-900">
                  {selectedSolicitud.tipo === "comunidad"
                    ? `${selectedSolicitud.benefited_people_count} personas beneficiadas`
                    : `${selectedSolicitud.adult_voters_count} votos proyectados (${selectedSolicitud.family_members_total} miembros)`}
                </p>
              </div>
              <div>
                <p className="font-bold text-slate-500">Responsable / Fecha</p>
                <p className="font-bold text-slate-900">
                  {selectedSolicitud.assigned_responsible ?? "Sin asignar"}{" "}
                  {selectedSolicitud.scheduled_delivery_at
                    ? `· ${new Date(selectedSolicitud.scheduled_delivery_at).toLocaleDateString("es-SV")}`
                    : ""}
                </p>
              </div>
            </div>

            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase text-slate-700">
                <Camera className="h-4 w-4 text-emerald-600" />
                Evidencia Fotográfica (Antes / Después)
              </p>
              {selectedAnexos.length === 0 ? (
                <p className="rounded-xl bg-slate-100 p-3 text-xs text-slate-500">
                  Sin anexos fotográficos cargados para esta solicitud.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {selectedAnexos.map((ax) => (
                    <div key={ax.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      {ax.signedUrl && (
                        <img src={ax.signedUrl} alt={ax.phase} className="h-44 w-full object-cover" />
                      )}
                      <div className="flex items-center justify-between px-3 py-2 text-xs font-bold">
                        <span className="uppercase text-slate-800">{ax.phase}</span>
                        <span className="text-slate-400">{Math.round(ax.size_bytes / 1024)} KB</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
