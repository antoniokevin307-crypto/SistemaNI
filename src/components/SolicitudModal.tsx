import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  MapPin,
  Radar,
  ShieldAlert,
  Trash2,
  Users,
  Vote,
  X,
} from "lucide-react";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  checkGisRisks,
  createSolicitud,
  deleteSolicitud,
  fetchAnexos,
  updateSolicitud,
  uploadOptimizedAnexo,
} from "../services/api";
import type {
  ColoniaSector,
  GisRiskResult,
  Solicitud,
  SolicitudAnexo,
  SolicitudStatus,
  SolicitudTipo,
  UserProfile,
} from "../types/domain";
import { SANTIAGO_DE_MARIA_CENTER } from "../utils/gis";
import { GisMapPicker } from "./GisMapPicker";

interface SolicitudModalProps {
  tipo: SolicitudTipo;
  existing?: Solicitud | null;
  allSolicitudes: Solicitud[];
  colonias: ColoniaSector[];
  profile: UserProfile;
  onSaved: () => Promise<void>;
  onClose: () => void;
}

export function SolicitudModal({
  tipo,
  existing,
  allSolicitudes,
  colonias,
  profile,
  onSaved,
  onClose,
}: SolicitudModalProps) {
  const effectiveTipo = existing?.tipo ?? tipo;

  const [title, setTitle] = useState(existing?.title ?? "");
  const [colonia, setColonia] = useState(existing?.colonia_canton ?? colonias[0]?.name ?? "Barrio El Centro");
  const [lat, setLat] = useState(existing?.lat ?? colonias[0]?.center_lat ?? SANTIAGO_DE_MARIA_CENTER.lat);
  const [lng, setLng] = useState(existing?.lng ?? colonias[0]?.center_lng ?? SANTIAGO_DE_MARIA_CENTER.lng);
  const [radiusMeters, setRadiusMeters] = useState(existing?.radius_meters ?? (effectiveTipo === "comunidad" ? 350 : 120));

  const [cemento, setCemento] = useState(existing?.mat_cemento ?? 0);
  const [laminas, setLaminas] = useState(existing?.mat_laminas ?? 0);
  const [luminarias, setLuminarias] = useState(existing?.mat_luminarias ?? 0);
  const [otros, setOtros] = useState(existing?.mat_otros ?? "");

  const [isVotingCenter, setIsVotingCenter] = useState(existing?.is_voting_center ?? false);
  const [votingCenterName, setVotingCenterName] = useState(existing?.voting_center_name ?? "");
  const [householdsCount, setHouseholdsCount] = useState(existing?.households_count ?? 10);
  const [membersPerHousehold, setMembersPerHousehold] = useState(existing?.members_per_household ?? 4);

  const [familyTotal, setFamilyTotal] = useState(existing?.family_members_total ?? 4);
  const [adultVoters, setAdultVoters] = useState(existing?.adult_voters_count ?? 2);

  // Mandatory Sara Zelaya verification state: "unset" | "si" | "no"
  const [saraChoice, setSaraChoice] = useState<"unset" | "si" | "no">(
    existing?.sara_zelaya_verified ? (existing.sara_zelaya_present ? "si" : "no") : "unset",
  );

  const [status, setStatus] = useState<SolicitudStatus>(existing?.status ?? "recibida");
  const [scheduledAt, setScheduledAt] = useState(() => {
    if (!existing?.scheduled_delivery_at) return "";
    const d = new Date(existing.scheduled_delivery_at);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [assignedResponsible, setAssignedResponsible] = useState(existing?.assigned_responsible ?? "");

  // Encrypted PII fields
  const [beneficiaryName, setBeneficiaryName] = useState(existing?.sensitive_payload?.beneficiary_full_name ?? "");
  const [beneficiaryDui, setBeneficiaryDui] = useState(existing?.sensitive_payload?.beneficiary_dui ?? "");
  const [beneficiaryPhone, setBeneficiaryPhone] = useState(existing?.sensitive_payload?.beneficiary_phone ?? "");
  const [exactAddress, setExactAddress] = useState(existing?.sensitive_payload?.exact_address ?? "");
  const [notes, setNotes] = useState(existing?.sensitive_payload?.notes ?? "");

  const [risks, setRisks] = useState<GisRiskResult | null>(null);
  const [ackConcentration, setAckConcentration] = useState(false);

  const [anexos, setAnexos] = useState<SolicitudAnexo[]>([]);
  const [uploadingPhase, setUploadingPhase] = useState<"antes" | "despues" | null>(null);
  const [compressionInfo, setCompressionInfo] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const autoBenefitedPeople =
    effectiveTipo === "comunidad" ? Math.max(0, householdsCount * membersPerHousehold) : Math.max(1, familyTotal);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkGisRisks({
          lat,
          lng,
          radius_meters: radiusMeters,
          colonia_canton: colonia,
          exclude_id: existing?.id ?? null,
        });
        if (active) setRisks(res);
      } catch {
        // Ignore transient checks while typing
      }
    }, 280);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [lat, lng, radiusMeters, colonia, existing?.id]);

  useEffect(() => {
    if (!existing?.id) return;
    void fetchAnexos(existing.id)
      .then(setAnexos)
      .catch(() => {});
  }, [existing?.id]);

  const handleColoniaSelect = (selectedName: string) => {
    setColonia(selectedName);
    setAckConcentration(false);
    const match = colonias.find((c) => c.name === selectedName);
    if (match) {
      setLat(match.center_lat);
      setLng(match.center_lng);
      if (effectiveTipo === "comunidad" && match.has_voting_center && !existing) {
        setIsVotingCenter(true);
        setVotingCenterName(match.voting_center_name ?? "");
      }
    }
  };

  const handlePhotoUpload = async (phase: "antes" | "despues", e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !existing?.id) return;
    setUploadingPhase(phase);
    setError(null);
    try {
      const origKb = Math.round(file.size / 1024);
      const uploaded = await uploadOptimizedAnexo({
        solicitudId: existing.id,
        phase,
        file,
        uploadedBy: profile.id,
      });
      setAnexos((prev) => [uploaded, ...prev]);
      setCompressionInfo(
        `Foto "${phase}" optimizada: ${origKb} KB → ${Math.round(uploaded.size_bytes / 1024)} KB`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al subir fotografía");
    } finally {
      setUploadingPhase(null);
      e.target.value = "";
    }
  };

  const handleDelete = async () => {
    if (!existing?.id) return;
    if (!window.confirm(`¿Eliminar permanentemente la solicitud ${existing.code}? Esta acción quedará en auditoría.`)) {
      return;
    }
    setSaving(true);
    try {
      await deleteSolicitud(existing.id);
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar");
      setSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (saraChoice === "unset") {
      setError("Debes completar el campo obligatorio de verificación de Sara Zelaya (Sí o No).");
      return;
    }
    if (effectiveTipo === "comunidad" && isVotingCenter && !votingCenterName.trim()) {
      setError("Especifica el nombre del Centro de Votación.");
      return;
    }
    if (status === "en_proceso" && (!scheduledAt || !assignedResponsible.trim())) {
      setError("Para estado 'En Proceso' debes asignar fecha/hora de entrega y responsable.");
      return;
    }
    if (risks?.concentration_alert && !ackConcentration) {
      setAckConcentration(true);
    }

    setSaving(true);
    try {
      const payload = {
        tipo: effectiveTipo,
        status,
        title: title.trim(),
        colonia_canton: colonia.trim(),
        lat,
        lng,
        radius_meters: radiusMeters,
        mat_cemento: Math.max(0, Number(cemento) || 0),
        mat_laminas: Math.max(0, Number(laminas) || 0),
        mat_luminarias: Math.max(0, Number(luminarias) || 0),
        mat_otros: otros.trim(),
        is_voting_center: effectiveTipo === "comunidad" ? isVotingCenter : false,
        voting_center_name: effectiveTipo === "comunidad" && isVotingCenter ? votingCenterName.trim() : "",
        households_count: effectiveTipo === "comunidad" ? Math.max(0, householdsCount) : 1,
        members_per_household: effectiveTipo === "comunidad" ? Math.max(1, membersPerHousehold) : 1,
        benefited_people_count: autoBenefitedPeople,
        family_members_total: effectiveTipo === "familia" ? Math.max(1, familyTotal) : 1,
        adult_voters_count:
          effectiveTipo === "familia" ? Math.min(Math.max(0, adultVoters), Math.max(1, familyTotal)) : 0,
        sara_zelaya_verified: true,
        sara_zelaya_present: saraChoice === "si",
        scheduled_delivery_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
        assigned_responsible: assignedResponsible.trim() || null,
        beneficiary_full_name: beneficiaryName.trim(),
        beneficiary_dui: beneficiaryDui.trim(),
        beneficiary_phone: beneficiaryPhone.trim(),
        exact_address: exactAddress.trim(),
        notes: notes.trim(),
      };

      if (existing?.id) {
        await updateSolicitud(existing.id, payload);
      } else {
        await createSolicitud(payload);
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar la solicitud");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/45 p-3 backdrop-blur-sm sm:p-5">
      <div className="glass-panel-strong my-auto max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-[2rem] p-5 sm:p-7">
        <div className="mb-5 flex items-start justify-between gap-3 border-b border-slate-200/70 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-sky-500/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-sky-800">
                {effectiveTipo === "comunidad" ? "Gestión de Comunidad" : "Gestión de Familia"}
              </span>
              {existing?.code && (
                <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-bold text-white">
                  {existing.code}
                </span>
              )}
              {saraChoice === "si" && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-800">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  Sara Zelaya
                </span>
              )}
            </div>
            <h2 className="mt-2 text-xl font-extrabold text-slate-900">
              {existing ? `Editar Solicitud ${existing.code}` : `Nueva Solicitud · ${effectiveTipo === "comunidad" ? "Comunidad" : "Familia"}`}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-white/80 p-2 text-slate-500 hover:bg-slate-200/70"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* GIS Risk Warnings */}
          {risks?.overlap_detected && (
            <div className="rounded-2xl border border-amber-400/70 bg-amber-500/10 p-4 text-xs text-amber-950">
              <div className="flex items-start gap-2.5">
                <Radar className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <p className="font-extrabold">
                    Solapamiento Espacial Detectado ({risks.overlaps.length} proyecto(s) cercano(s))
                  </p>
                  <p className="mt-0.5 text-amber-900/90">
                    El radio de alcance ({radiusMeters} m) se cruza con intervenciones existentes en la misma zona:
                  </p>
                  <ul className="mt-2 space-y-1">
                    {risks.overlaps.slice(0, 4).map((o) => (
                      <li key={o.id} className="font-semibold">
                        • {o.code} ({o.title}) — {o.colonia_canton} · a {o.distance_meters} m (radio {o.radius_meters} m)
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {risks?.concentration_alert && (
            <div className="rounded-2xl border border-rose-400/70 bg-rose-500/10 p-4 text-xs text-rose-950">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <div className="w-full">
                  <p className="font-extrabold">
                    Alerta de Concentración Territorial ({risks.monthly_count} entregas en últimos 30 días / umbral:{" "}
                    {risks.monthly_threshold})
                  </p>
                  <p className="mt-0.5 text-rose-900/90">
                    Este sector supera el umbral mensual recomendado; otros sectores podrían estar desatendidos. Puedes revisar el historial cercano y continuar si la entrega es prioritaria.
                  </p>
                  {risks.nearby_history.length > 0 && (
                    <div className="mt-2 max-h-28 space-y-1 overflow-y-auto rounded-xl bg-white/60 p-2.5">
                      {risks.nearby_history.slice(0, 5).map((h) => (
                        <div key={h.id} className="flex items-center justify-between text-[11px] font-medium">
                          <span>
                            {h.code} · {h.title} ({h.colonia_canton})
                          </span>
                          <span className="text-slate-600">
                            {new Date(h.received_at).toLocaleDateString("es-SV")} · {h.distance_meters} m
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Left column: core capture */}
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  {effectiveTipo === "comunidad" ? "Nombre de la Comunidad / Proyecto *" : "Referencia Familiar / Alias *"}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    effectiveTipo === "comunidad"
                      ? "Ej. ADESCO Colonia Santa Teresa"
                      : "Ej. Familia Hernández Mejía"
                  }
                  className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Colonia / Cantón *
                  </label>
                  <select
                    value={colonias.some((c) => c.name === colonia) ? colonia : "__custom__"}
                    onChange={(e) => {
                      if (e.target.value !== "__custom__") handleColoniaSelect(e.target.value);
                    }}
                    className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm font-semibold"
                  >
                    {colonias.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                    <option value="__custom__">Otro sector personalizado...</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Nombre exacto sector
                  </label>
                  <input
                    type="text"
                    required
                    value={colonia}
                    onChange={(e) => setColonia(e.target.value)}
                    className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm font-semibold"
                  />
                </div>
              </div>

              {/* Conditional capture by Tipo */}
              {effectiveTipo === "comunidad" ? (
                <div className="space-y-3 rounded-2xl border border-white/80 bg-white/55 p-4">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    Materiales y Alcance Comunitario
                  </p>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">Cemento (bolsas)</label>
                      <input
                        type="number"
                        min={0}
                        value={cemento}
                        onChange={(e) => setCemento(Number(e.target.value))}
                        className="glass-input w-full rounded-xl px-2.5 py-2 text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">Láminas</label>
                      <input
                        type="number"
                        min={0}
                        value={laminas}
                        onChange={(e) => setLaminas(Number(e.target.value))}
                        className="glass-input w-full rounded-xl px-2.5 py-2 text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">Luminarias</label>
                      <input
                        type="number"
                        min={0}
                        value={luminarias}
                        onChange={(e) => setLuminarias(Number(e.target.value))}
                        className="glass-input w-full rounded-xl px-2.5 py-2 text-sm font-bold"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={otros}
                    onChange={(e) => setOtros(e.target.value)}
                    placeholder="Otros materiales (tubería, pintura, víveres...)"
                    className="glass-input w-full rounded-xl px-3 py-2 text-xs font-medium"
                  />

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">Hogares beneficiados</label>
                      <input
                        type="number"
                        min={1}
                        value={householdsCount}
                        onChange={(e) => setHouseholdsCount(Number(e.target.value))}
                        className="glass-input w-full rounded-xl px-3 py-2 text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">Personas / hogar</label>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={membersPerHousehold}
                        onChange={(e) => setMembersPerHousehold(Number(e.target.value))}
                        className="glass-input w-full rounded-xl px-3 py-2 text-sm font-bold"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-sky-500/10 px-3 py-2 text-xs font-bold text-sky-900">
                    <span className="flex items-center gap-1.5">
                      <Users className="h-4 w-4 text-sky-600" />
                      Personas beneficiadas (cálculo automático):
                    </span>
                    <span className="text-base font-extrabold">{autoBenefitedPeople}</span>
                  </div>

                  <div className="space-y-2 border-t border-slate-200/70 pt-2">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                        <Vote className="h-4 w-4 text-indigo-600" />
                        ¿Es Centro de Votación?
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setIsVotingCenter(true)}
                          className={`rounded-xl px-3 py-1 text-xs font-bold ${
                            isVotingCenter ? "bg-indigo-600 text-white" : "bg-white text-slate-600"
                          }`}
                        >
                          Sí
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsVotingCenter(false);
                            setVotingCenterName("");
                          }}
                          className={`rounded-xl px-3 py-1 text-xs font-bold ${
                            !isVotingCenter ? "bg-slate-800 text-white" : "bg-white text-slate-600"
                          }`}
                        >
                          No
                        </button>
                      </div>
                    </div>

                    {isVotingCenter && (
                      <input
                        type="text"
                        required
                        value={votingCenterName}
                        onChange={(e) => setVotingCenterName(e.target.value)}
                        placeholder="Especificar nombre del Centro de Votación *"
                        className="glass-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 rounded-2xl border border-white/80 bg-white/55 p-4">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    Conteo Familiar y Proyección de Votos
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">Total miembros hogar</label>
                      <input
                        type="number"
                        min={1}
                        value={familyTotal}
                        onChange={(e) => {
                          const total = Math.max(1, Number(e.target.value));
                          setFamilyTotal(total);
                          if (adultVoters > total) setAdultVoters(total);
                        }}
                        className="glass-input w-full rounded-xl px-3 py-2 text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">
                        Mayores de edad (Votos)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={familyTotal}
                        value={adultVoters}
                        onChange={(e) => setAdultVoters(Math.min(familyTotal, Math.max(0, Number(e.target.value))))}
                        className="glass-input w-full rounded-xl px-3 py-2 text-sm font-bold"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-indigo-500/10 px-3 py-2 text-xs font-bold text-indigo-900">
                    <span className="flex items-center gap-1.5">
                      <Vote className="h-4 w-4 text-indigo-600" />
                      Conteo de votos mayores de edad:
                    </span>
                    <span className="text-base font-extrabold">{adultVoters} votos</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-[10px] font-bold text-slate-600">Cemento</label>
                      <input
                        type="number"
                        min={0}
                        value={cemento}
                        onChange={(e) => setCemento(Number(e.target.value))}
                        className="glass-input w-full rounded-xl px-2 py-1.5 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold text-slate-600">Láminas</label>
                      <input
                        type="number"
                        min={0}
                        value={laminas}
                        onChange={(e) => setLaminas(Number(e.target.value))}
                        className="glass-input w-full rounded-xl px-2 py-1.5 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold text-slate-600">Luminarias</label>
                      <input
                        type="number"
                        min={0}
                        value={luminarias}
                        onChange={(e) => setLuminarias(Number(e.target.value))}
                        className="glass-input w-full rounded-xl px-2 py-1.5 text-xs font-bold"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    value={otros}
                    onChange={(e) => setOtros(e.target.value)}
                    placeholder="Detalle adicional de ayuda familiar..."
                    className="glass-input w-full rounded-xl px-3 py-2 text-xs font-medium"
                  />
                </div>
              )}

              {/* Mandatory Sara Zelaya verification */}
              <div className="rounded-2xl border border-emerald-400/50 bg-emerald-500/10 p-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-950">
                  Verificación Obligatoria · Sara Zelaya *
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-900/80">
                  Confirma si Sara Zelaya asistirá o participa directamente en esta entrega.
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSaraChoice("si")}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      saraChoice === "si"
                        ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                        : "border-white bg-white/80 text-slate-700"
                    }`}
                  >
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white" />
                    Sí · Sara Zelaya
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaraChoice("no")}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      saraChoice === "no"
                        ? "border-slate-800 bg-slate-800 text-white shadow-sm"
                        : "border-white bg-white/80 text-slate-700"
                    }`}
                  >
                    No asiste
                  </button>
                </div>
              </div>

              {/* Encrypted PII section */}
              <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white/55 p-4">
                <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  <ShieldAlert className="h-4 w-4 text-sky-600" />
                  Datos Sensibles (Cifrado AES-256 en BD)
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={beneficiaryName}
                    onChange={(e) => setBeneficiaryName(e.target.value)}
                    placeholder="Nombre completo contacto/beneficiario"
                    className="glass-input rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={beneficiaryDui}
                    onChange={(e) => setBeneficiaryDui(e.target.value)}
                    placeholder="DUI beneficiario"
                    className="glass-input rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={beneficiaryPhone}
                    onChange={(e) => setBeneficiaryPhone(e.target.value)}
                    placeholder="Teléfono de contacto"
                    className="glass-input rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={exactAddress}
                    onChange={(e) => setExactAddress(e.target.value)}
                    placeholder="Dirección / punto de referencia"
                    className="glass-input rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                </div>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Observaciones privadas de campo..."
                  className="glass-input w-full rounded-xl px-3 py-2 text-xs font-medium"
                />
              </div>
            </div>

            {/* Right column: GIS + Scheduling + Before/After Photos */}
            <div className="space-y-4">
              <div className="space-y-3 rounded-2xl border border-white/80 bg-white/55 p-4">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    <MapPin className="h-4 w-4 text-sky-600" />
                    Geolocalización y Radio de Alcance
                  </p>
                  <span className="rounded-full bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                    Radio: {radiusMeters} m
                  </span>
                </div>

                <GisMapPicker
                  mode="picker"
                  lat={lat}
                  lng={lng}
                  radiusMeters={radiusMeters}
                  solicitudes={allSolicitudes.filter((s) => s.id !== existing?.id)}
                  onPickLocation={(newLat, newLng) => {
                    setLat(newLat);
                    setLng(newLng);
                  }}
                  heightClass="h-60"
                />

                <div>
                  <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-600">
                    <span>Haz clic en el mapa para fijar el punto exacto</span>
                    <span>
                      {lat.toFixed(5)}, {lng.toFixed(5)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={2000}
                    step={25}
                    value={radiusMeters}
                    onChange={(e) => setRadiusMeters(Number(e.target.value))}
                    className="w-full accent-sky-600"
                  />
                </div>
              </div>

              {/* Status & Calendar scheduling */}
              <div className="space-y-3 rounded-2xl border border-white/80 bg-white/55 p-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Estado y Programación de Entrega
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(["recibida", "en_proceso", "entregada"] as SolicitudStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatus(st)}
                      className={`rounded-xl px-2.5 py-2 text-xs font-bold capitalize transition ${
                        status === st
                          ? "bg-slate-900 text-white shadow-sm"
                          : "bg-white/80 text-slate-600 hover:bg-white"
                      }`}
                    >
                      {st.replace("_", " ")}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Fecha entrega (crea alarma 5h antes)
                    </label>
                    <input
                      type="datetime-local"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      className="glass-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">Responsable</label>
                    <input
                      type="text"
                      value={assignedResponsible}
                      onChange={(e) => setAssignedResponsible(e.target.value)}
                      placeholder="Nombre del responsable"
                      className="glass-input w-full rounded-xl px-3 py-2 text-xs font-semibold"
                    />
                  </div>
                </div>
              </div>

              {/* Before/After Photo Attachments (when editing existing solicitud) */}
              {existing?.id ? (
                <div className="space-y-3 rounded-2xl border border-white/80 bg-white/55 p-4">
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      <Camera className="h-4 w-4 text-emerald-600" />
                      Anexos Antes / Después (WebP Optimizado)
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-400 bg-sky-500/10 px-3 py-2.5 text-xs font-bold text-sky-900 hover:bg-sky-500/20">
                      <Camera className="h-4 w-4" />
                      {uploadingPhase === "antes" ? "Optimizando..." : "Subir Foto Antes"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingPhase !== null}
                        onChange={(e) => handlePhotoUpload("antes", e)}
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-400 bg-emerald-500/10 px-3 py-2.5 text-xs font-bold text-emerald-900 hover:bg-emerald-500/20">
                      <Camera className="h-4 w-4" />
                      {uploadingPhase === "despues" ? "Optimizando..." : "Subir Foto Después"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingPhase !== null}
                        onChange={(e) => handlePhotoUpload("despues", e)}
                      />
                    </label>
                  </div>

                  {compressionInfo && (
                    <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {compressionInfo}
                    </p>
                  )}

                  {anexos.length > 0 && (
                    <div className="grid grid-cols-3 gap-2">
                      {anexos.map((ax) => (
                        <div key={ax.id} className="overflow-hidden rounded-xl border border-white bg-white/80">
                          {ax.signedUrl && (
                            <img src={ax.signedUrl} alt={ax.phase} className="h-20 w-full object-cover" />
                          )}
                          <div className="flex items-center justify-between px-2 py-1 text-[10px] font-bold">
                            <span className="uppercase text-slate-700">{ax.phase}</span>
                            <span className="text-slate-400">{Math.round(ax.size_bytes / 1024)} KB</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl bg-slate-900/5 p-3.5 text-[11px] font-medium text-slate-600">
                  Podrás adjuntar fotografías optimizadas (Antes / Después) inmediatamente después de guardar la ficha inicial.
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-300 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-700">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-4">
            <div>
              {existing && profile.role === "superadmin" && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-rose-500/10 px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-4 w-4" />
                  Eliminar (Superadmin)
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-2xl px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-white/80"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-2xl bg-gradient-to-r from-slate-900 to-sky-900 px-6 py-2.5 text-xs font-bold text-white shadow-lg shadow-slate-900/15 hover:brightness-110 disabled:opacity-60"
              >
                {saving
                  ? "Guardando..."
                  : existing
                    ? "Guardar Cambios"
                    : risks?.concentration_alert
                      ? "Registrar de Todas Formas"
                      : "Guardar Solicitud"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
