import { AlertTriangle, Layers, MapPin, Radar } from "lucide-react";
import { useMemo, useState } from "react";
import type { ColoniaSector, Solicitud, SolicitudTipo, UserProfile } from "../types/domain";
import { GisMapPicker } from "./GisMapPicker";
import { SolicitudModal } from "./SolicitudModal";

interface GisViewProps {
  solicitudes: Solicitud[];
  colonias: ColoniaSector[];
  profile: UserProfile;
  onRefresh: () => Promise<void>;
}

export function GisView({ solicitudes, colonias, profile, onRefresh }: GisViewProps) {
  const [tipoFilter, setTipoFilter] = useState<SolicitudTipo | "all">("all");
  const [onlyOverlaps, setOnlyOverlaps] = useState(false);
  const [onlySara, setOnlySara] = useState(false);
  const [editing, setEditing] = useState<Solicitud | null>(null);

  const visible = useMemo(() => {
    return solicitudes.filter((s) => {
      if (tipoFilter !== "all" && s.tipo !== tipoFilter) return false;
      if (onlyOverlaps && !s.overlap_detected) return false;
      if (onlySara && !s.sara_zelaya_present) return false;
      return true;
    });
  }, [solicitudes, tipoFilter, onlyOverlaps, onlySara]);

  const coloniaCounts = useMemo(() => {
    const cutoff = Date.now() - 30 * 86_400_000;
    const map = new Map<string, number>();
    for (const s of solicitudes) {
      if (new Date(s.received_at).getTime() >= cutoff) {
        map.set(s.colonia_canton, (map.get(s.colonia_canton) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [solicitudes]);

  const overlapCount = solicitudes.filter((s) => s.overlap_detected).length;
  const concentrationZones = coloniaCounts.filter(([, cnt]) => cnt >= 5);

  return (
    <div className="space-y-5">
      <div className="glass-panel rounded-[2rem] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
              <Layers className="h-6 w-6 text-sky-600" />
              Inteligencia Geoespacial GIS · Santiago de María
            </h1>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              Radios de alcance, detección de solapamiento espacial y monitoreo de concentración por colonia
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-2xl bg-white/75 p-1">
              {(["all", "comunidad", "familia"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTipoFilter(t)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold capitalize ${
                    tipoFilter === t ? "bg-slate-900 text-white" : "text-slate-600"
                  }`}
                >
                  {t === "all" ? "Todas" : t === "comunidad" ? "Comunidades" : "Familias"}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setOnlyOverlaps((p) => !p)}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-bold ${
                onlyOverlaps ? "bg-amber-600 text-white" : "bg-white/75 text-slate-700"
              }`}
            >
              <Radar className="h-4 w-4" />
              Solapamientos ({overlapCount})
            </button>
            <button
              type="button"
              onClick={() => setOnlySara((p) => !p)}
              className={`inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-bold ${
                onlySara ? "bg-emerald-600 text-white" : "bg-white/75 text-slate-700"
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white" />
              Sara Zelaya
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <GisMapPicker
              mode="overview"
              solicitudes={visible}
              onSelectSolicitud={(s) => setEditing(s)}
              heightClass="h-[460px]"
            />
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-white bg-white/70 p-4">
              <h2 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                Concentración Últimos 30 Días
              </h2>
              {concentrationZones.length > 0 && (
                <div className="mt-2 rounded-xl bg-rose-500/10 p-2.5 text-[11px] font-bold text-rose-800">
                  {concentrationZones.length} sector(es) superan el umbral de 5 entregas/mes.
                </div>
              )}
              <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
                {coloniaCounts.length === 0 ? (
                  <p className="text-xs text-slate-500">Sin intervenciones registradas en 30 días.</p>
                ) : (
                  coloniaCounts.map(([name, cnt]) => {
                    const over = cnt >= 5;
                    return (
                      <div key={name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-slate-800">{name}</span>
                          <span className={over ? "text-rose-600" : "text-sky-700"}>{cnt} / 5 mes</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full ${over ? "bg-rose-500" : "bg-sky-500"}`}
                            style={{ width: `${Math.min(100, (cnt / 5) * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-white bg-white/70 p-4">
              <h2 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
                <MapPin className="h-4 w-4 text-sky-600" />
                Leyenda Visual
              </h2>
              <ul className="mt-2.5 space-y-1.5 text-xs font-semibold text-slate-600">
                <li className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-emerald-500" /> Verde: 0–10 días (en tiempo)
                </li>
                <li className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-amber-500" /> Amarillo: 11–20 días (atención)
                </li>
                <li className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-rose-500" /> Rojo: 21–30+ días (crítico)
                </li>
                <li className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-emerald-200" />
                  Punto verde superior: Asiste Sara Zelaya
                </li>
                <li className="flex items-center gap-2">
                  <span className="inline-block h-3 w-5 border-b-2 border-dashed border-amber-600" />
                  Borde punteado: Radio solapado con otro proyecto
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      {editing && (
        <SolicitudModal
          tipo={editing.tipo}
          existing={editing}
          allSolicitudes={solicitudes}
          colonias={colonias}
          profile={profile}
          onSaved={onRefresh}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
