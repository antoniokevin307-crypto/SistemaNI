import { supabase } from "../lib/supabase";
import type {
  AuditLogItem,
  CalendarEventItem,
  ColoniaSector,
  GisRiskResult,
  Solicitud,
  SolicitudAnexo,
  SolicitudStatus,
  SolicitudTipo,
  StrategicMetricsResponse,
  UserProfile,
  UserRole,
} from "../types/domain";
import { optimizeImageForDatabase } from "../utils/imageOptimizer";

export interface SolicitudFormPayload {
  tipo: SolicitudTipo;
  status?: SolicitudStatus;
  title: string;
  colonia_canton: string;
  lat: number;
  lng: number;
  radius_meters: number;
  mat_cemento: number;
  mat_laminas: number;
  mat_luminarias: number;
  mat_otros?: string;
  is_voting_center: boolean;
  voting_center_name?: string;
  households_count: number;
  members_per_household: number;
  benefited_people_count: number;
  family_members_total: number;
  adult_voters_count: number;
  sara_zelaya_verified: boolean;
  sara_zelaya_present: boolean;
  scheduled_delivery_at?: string | null;
  assigned_responsible?: string | null;
  beneficiary_full_name?: string;
  beneficiary_dui?: string;
  beneficiary_phone?: string;
  exact_address?: string;
  notes?: string;
}

export async function fetchSolicitudes(): Promise<Solicitud[]> {
  const { data, error } = await supabase.rpc("get_solicitudes_secure");
  if (error) throw new Error(error.message);
  return (data ?? []) as Solicitud[];
}

export async function fetchColonias(): Promise<ColoniaSector[]> {
  const { data, error } = await supabase
    .from("colonias_santiago")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as ColoniaSector[];
}

export async function checkGisRisks(params: {
  lat: number;
  lng: number;
  radius_meters: number;
  colonia_canton: string;
  exclude_id?: string | null;
}): Promise<GisRiskResult> {
  const { data, error } = await supabase.rpc("check_gis_risks", {
    p_lat: params.lat,
    p_lng: params.lng,
    p_radius_meters: params.radius_meters,
    p_colonia_canton: params.colonia_canton,
    p_exclude_id: params.exclude_id ?? null,
  });
  if (error) throw new Error(error.message);
  return data as GisRiskResult;
}

export async function createSolicitud(payload: SolicitudFormPayload): Promise<{ id: string; code: string; risks: GisRiskResult }> {
  const { data, error } = await supabase.rpc("create_solicitud_secure", { p_data: payload });
  if (error) throw new Error(error.message);
  return data as { id: string; code: string; risks: GisRiskResult };
}

export async function updateSolicitud(id: string, payload: Partial<SolicitudFormPayload>): Promise<{ id: string; code: string; status: SolicitudStatus }> {
  const { data, error } = await supabase.rpc("update_solicitud_secure", { p_id: id, p_data: payload });
  if (error) throw new Error(error.message);
  return data as { id: string; code: string; status: SolicitudStatus };
}

export async function deleteSolicitud(id: string): Promise<void> {
  const { error } = await supabase.rpc("delete_solicitud_secure", { p_id: id });
  if (error) throw new Error(error.message);
}

export async function fetchAnexos(solicitudId?: string): Promise<SolicitudAnexo[]> {
  let query = supabase
    .from("solicitud_anexos")
    .select("*")
    .order("created_at", { ascending: false });

  if (solicitudId) {
    query = query.eq("solicitud_id", solicitudId);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as SolicitudAnexo[];

  if (rows.length === 0) return [];

  const paths = rows.map((r) => r.storage_path);
  const { data: signed } = await supabase.storage
    .from("solicitud-anexos")
    .createSignedUrls(paths, 3600);

  const urlMap = new Map<string, string>();
  for (const item of signed ?? []) {
    if (item.path && item.signedUrl) urlMap.set(item.path, item.signedUrl);
  }

  return rows.map((r) => ({ ...r, signedUrl: urlMap.get(r.storage_path) }));
}

export async function uploadOptimizedAnexo(params: {
  solicitudId: string;
  phase: "antes" | "despues" | "evidencia";
  file: File;
  caption?: string;
  uploadedBy: string;
}): Promise<SolicitudAnexo> {
  const optimized = await optimizeImageForDatabase(params.file);
  const path = `${params.solicitudId}/${params.phase}-${Date.now()}.${optimized.extension}`;

  const { error: uploadErr } = await supabase.storage
    .from("solicitud-anexos")
    .upload(path, optimized.blob, {
      contentType: optimized.mimeType,
      upsert: true,
    });
  if (uploadErr) throw new Error(uploadErr.message);

  const { data, error: dbErr } = await supabase
    .from("solicitud_anexos")
    .insert({
      solicitud_id: params.solicitudId,
      phase: params.phase,
      storage_path: path,
      mime_type: optimized.mimeType,
      size_bytes: optimized.optimizedBytes,
      caption: params.caption?.trim() || null,
      uploaded_by: params.uploadedBy,
    })
    .select("*")
    .single();

  if (dbErr) throw new Error(dbErr.message);

  await supabase.rpc("log_custom_audit", {
    p_action: "UPLOAD_ANEXO",
    p_entity_type: "solicitud_anexo",
    p_entity_id: data.id,
    p_summary: `Subió foto (${params.phase}) optimizada (${Math.round(optimized.optimizedBytes / 1024)} KB)`,
    p_after: { solicitud_id: params.solicitudId, phase: params.phase, size_bytes: optimized.optimizedBytes },
  });

  const { data: signed } = await supabase.storage.from("solicitud-anexos").createSignedUrl(path, 3600);
  return { ...(data as SolicitudAnexo), signedUrl: signed?.signedUrl };
}

export async function fetchCalendarEvents(): Promise<CalendarEventItem[]> {
  const { data, error } = await supabase
    .from("calendar_events")
    .select("*")
    .order("start_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as CalendarEventItem[];
}

export async function updateCalendarSyncStatus(
  eventId: string,
  syncStatus: CalendarEventItem["sync_status"],
): Promise<CalendarEventItem> {
  const { data, error } = await supabase
    .from("calendar_events")
    .update({ sync_status: syncStatus, last_synced_at: new Date().toISOString() })
    .eq("id", eventId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);

  await supabase.rpc("log_custom_audit", {
    p_action: "SYNC_CALENDAR_EVENT",
    p_entity_type: "calendar_event",
    p_entity_id: eventId,
    p_summary: `Actualizó sincronización de calendario a ${syncStatus}`,
    p_after: { sync_status: syncStatus },
  });

  return data as CalendarEventItem;
}

// Superadmin-only APIs (strictly enforced in PostgreSQL)
export async function superadminListUsers(): Promise<UserProfile[]> {
  const { data, error } = await supabase.rpc("superadmin_list_users");
  if (error) throw new Error(error.message);
  return (data ?? []) as UserProfile[];
}

export async function superadminCreateUser(params: {
  dui: string;
  password: string;
  full_name: string;
  role: UserRole;
  phone?: string;
}): Promise<UserProfile> {
  const { data, error } = await supabase.rpc("superadmin_create_user", {
    p_dui: params.dui,
    p_password: params.password,
    p_full_name: params.full_name,
    p_role: params.role,
    p_phone: params.phone ?? null,
  });
  if (error) throw new Error(error.message);
  return data as UserProfile;
}

export async function superadminUpdateUser(params: {
  id: string;
  full_name?: string;
  role?: UserRole;
  is_active?: boolean;
  phone?: string | null;
  new_password?: string;
}): Promise<UserProfile> {
  const { data, error } = await supabase.rpc("superadmin_update_user", {
    p_target_id: params.id,
    p_full_name: params.full_name ?? null,
    p_role: params.role ?? null,
    p_is_active: params.is_active ?? null,
    p_phone: params.phone ?? null,
    p_new_password: params.new_password ?? null,
  });
  if (error) throw new Error(error.message);
  return data as UserProfile;
}

export async function fetchAuditLogs(limit = 120): Promise<AuditLogItem[]> {
  const { data, error } = await supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as AuditLogItem[];
}

export async function fetchStrategicMetrics(): Promise<StrategicMetricsResponse> {
  const { data, error } = await supabase.rpc("get_strategic_territorial_metrics");
  if (error) throw new Error(error.message);
  return data as StrategicMetricsResponse;
}

export async function getGeminiStatus(): Promise<{ configured: boolean }> {
  const { data, error } = await supabase.rpc("superadmin_get_gemini_status");
  if (error) throw new Error(error.message);
  return data as { configured: boolean };
}

export async function setGeminiApiKey(apiKey: string): Promise<{ configured: boolean }> {
  const { data, error } = await supabase.rpc("superadmin_set_gemini_key", { p_api_key: apiKey });
  if (error) throw new Error(error.message);
  return data as { configured: boolean };
}

export async function runGeminiAdvisor(): Promise<{ configured: boolean; text: string | null; error?: string }> {
  const { data: startRes, error: startErr } = await supabase.rpc("superadmin_start_gemini_advisor");
  if (startErr) throw new Error(startErr.message);

  const started = startRes as { configured: boolean; request_id: number | null };
  if (!started.configured || !started.request_id) {
    return { configured: false, text: null };
  }

  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 900));
    const { data: pollRes, error: pollErr } = await supabase.rpc("superadmin_poll_gemini_advisor", {
      p_request_id: started.request_id,
    });
    if (pollErr) throw new Error(pollErr.message);
    const polled = pollRes as { ready: boolean; ok?: boolean; text?: string; error?: string };
    if (polled.ready) {
      if (polled.ok && polled.text) {
        return { configured: true, text: polled.text };
      }
      return { configured: true, text: null, error: polled.error ?? "No se obtuvo respuesta de Gemini" };
    }
  }

  return { configured: true, text: null, error: "Tiempo de espera agotado consultando Gemini" };
}
