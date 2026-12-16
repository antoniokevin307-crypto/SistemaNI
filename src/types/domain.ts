export type UserRole = "superadmin" | "admin";

export interface UserProfile {
  id: string;
  dui_masked: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  phone: string | null;
  calendar_token?: string;
  last_login_at: string | null;
  created_at?: string;
  updated_at?: string;
}

export type SolicitudTipo = "comunidad" | "familia";
export type SolicitudStatus = "recibida" | "en_proceso" | "entregada";
export type SemaphoreColor = "verde" | "amarillo" | "rojo";

export interface SensitivePayload {
  beneficiary_full_name?: string;
  beneficiary_dui?: string;
  beneficiary_phone?: string;
  exact_address?: string;
  notes?: string;
}

export interface Solicitud {
  id: string;
  code: string;
  tipo: SolicitudTipo;
  status: SolicitudStatus;
  title: string;
  colonia_canton: string;
  lat: number;
  lng: number;
  radius_meters: number;
  mat_cemento: number;
  mat_laminas: number;
  mat_luminarias: number;
  mat_otros: string | null;
  is_voting_center: boolean;
  voting_center_name: string | null;
  households_count: number;
  members_per_household: number;
  benefited_people_count: number;
  family_members_total: number;
  adult_voters_count: number;
  sara_zelaya_verified: boolean;
  sara_zelaya_present: boolean;
  received_at: string;
  scheduled_delivery_at: string | null;
  assigned_responsible: string | null;
  delivered_at: string | null;
  overlap_detected: boolean;
  concentration_alert: boolean;
  sensitive_payload: SensitivePayload;
  days_elapsed: number;
  semaphore_color: SemaphoreColor;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ColoniaSector {
  id: string;
  name: string;
  sector_type: "barrio" | "colonia" | "canton" | "caserio";
  center_lat: number;
  center_lng: number;
  estimated_population: number;
  has_voting_center: boolean;
  voting_center_name: string | null;
}

export interface GisOverlapItem {
  id: string;
  code: string;
  title: string;
  tipo: SolicitudTipo;
  status: SolicitudStatus;
  colonia_canton: string;
  radius_meters: number;
  distance_meters: number;
}

export interface GisHistoryItem {
  id: string;
  code: string;
  title: string;
  tipo: SolicitudTipo;
  status: SolicitudStatus;
  colonia_canton: string;
  received_at: string;
  delivered_at: string | null;
  distance_meters: number;
}

export interface GisRiskResult {
  overlap_detected: boolean;
  overlaps: GisOverlapItem[];
  concentration_alert: boolean;
  monthly_count: number;
  monthly_threshold: number;
  nearby_history: GisHistoryItem[];
}

export interface SolicitudAnexo {
  id: string;
  solicitud_id: string;
  phase: "antes" | "despues" | "evidencia";
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  caption: string | null;
  uploaded_by: string;
  created_at: string;
  signedUrl?: string;
}

export interface CalendarEventItem {
  id: string;
  solicitud_id: string;
  title: string;
  description: string;
  location_text: string;
  lat: number;
  lng: number;
  start_at: string;
  end_at: string;
  alarm_minutes_before: number;
  sara_zelaya_present: boolean;
  sync_status: "pendiente" | "sincronizado" | "confirmado" | "cancelado";
  last_synced_at: string | null;
  uid_ics: string;
}

export interface AuditLogItem {
  id: number;
  actor_id: string | null;
  actor_name: string | null;
  actor_dui_masked: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  created_at: string;
}

export interface StrategicSectorStat {
  name: string;
  sector_type: string;
  center_lat: number;
  center_lng: number;
  estimated_population: number;
  has_voting_center: boolean;
  voting_center_name: string | null;
  total_solicitudes: number;
  last_30d_count: number;
  delivered_count: number;
  critical_red_count: number;
  benefited_people: number;
  family_votes: number;
  days_since_last: number;
  priority_score: number;
}

export interface StrategicMetricsResponse {
  summary: {
    total_solicitudes: number;
    recibidas: number;
    en_proceso: number;
    entregadas: number;
    sara_zelaya_events: number;
    total_benefited_people: number;
    total_family_votes: number;
    overlaps_active: number;
    concentration_alerts: number;
  };
  sectors: StrategicSectorStat[];
}
