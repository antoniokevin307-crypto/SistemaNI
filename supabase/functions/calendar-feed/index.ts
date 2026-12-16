import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function formatIcsDate(iso: string): string {
  const d = new Date(iso);
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // POST allows authenticated staff to confirm bidirectional sync status
  if (req.method === "POST") {
    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return new Response(JSON.stringify({ error: "No autorizado" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { data: userRes, error: userErr } = await adminClient.auth.getUser(jwt);
    if (userErr || !userRes.user) {
      return new Response(JSON.stringify({ error: "Sesión inválida" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: profile } = await adminClient
      .from("profiles")
      .select("id, full_name, dui_masked, is_active")
      .eq("id", userRes.user.id)
      .single();

    if (!profile || !profile.is_active) {
      return new Response(JSON.stringify({ error: "Usuario inactivo" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const eventId = body?.event_id as string;
    const syncStatus = body?.sync_status as string;
    if (!eventId || !["pendiente", "sincronizado", "confirmado", "cancelado"].includes(syncStatus)) {
      return new Response(JSON.stringify({ error: "Parámetros inválidos" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: updated, error: updErr } = await adminClient
      .from("calendar_events")
      .update({ sync_status: syncStatus, last_synced_at: new Date().toISOString() })
      .eq("id", eventId)
      .select("*")
      .single();

    if (updErr) {
      return new Response(JSON.stringify({ error: updErr.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await adminClient.from("audit_logs").insert({
      actor_id: profile.id,
      actor_name: profile.full_name,
      actor_dui_masked: profile.dui_masked,
      action: "SYNC_CALENDAR_EVENT",
      entity_type: "calendar_event",
      entity_id: eventId,
      summary: `Marcó evento de calendario como ${syncStatus}`,
    });

    return new Response(JSON.stringify({ event: updated }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // GET returns live RFC 5545 .ics calendar feed (supports ?public=1 or ?token=...)
  const url = new URL(req.url);
  const isPublic = url.searchParams.get("public") === "1";
  const token = url.searchParams.get("token")?.trim();
  const eventId = url.searchParams.get("event_id")?.trim();

  if (!isPublic) {
    if (!token) {
      return new Response("Token de calendario requerido", { status: 401, headers: corsHeaders });
    }

    const { data: owner, error: ownerErr } = await adminClient
      .from("profiles")
      .select("id, is_active")
      .eq("calendar_token", token)
      .single();

    if (ownerErr || !owner || !owner.is_active) {
      return new Response("Token inválido o usuario inactivo", { status: 401, headers: corsHeaders });
    }
  }

  let query = adminClient
    .from("calendar_events")
    .select("*")
    .order("start_at", { ascending: true });

  if (eventId) {
    query = query.eq("id", eventId);
  }

  const { data: events, error: evErr } = await query;
  if (evErr) {
    return new Response("Error al consultar eventos", { status: 500, headers: corsHeaders });
  }

  const nowStamp = formatIcsDate(new Date().toISOString());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sistema NI//Santiago de Maria GIS//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Sistema NI - Santiago de María",
    "X-WR-TIMEZONE:America/El_Salvador",
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
    "X-PUBLISHED-TTL:PT15M",
  ];

  for (const ev of events ?? []) {
    const alarmMin = Number(ev.alarm_minutes_before ?? 300);
    const alarmIso = `-PT${Math.max(1, Math.round(alarmMin / 60))}H`;
    const cancelled = ev.sync_status === "cancelado";
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.uid_ics}`,
      `SEQUENCE:${ev.sequence ?? 0}`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${formatIcsDate(ev.start_at)}`,
      `DTEND:${formatIcsDate(ev.end_at)}`,
      `SUMMARY:${escapeIcsText(ev.title)}`,
      `DESCRIPTION:${escapeIcsText(ev.description)}`,
      `LOCATION:${escapeIcsText(ev.location_text)}`,
      `GEO:${ev.lat};${ev.lng}`,
      `CATEGORIES:${ev.sara_zelaya_present ? "Sara Zelaya,Ayuda Social" : "Ayuda Social"}`,
      `STATUS:${cancelled ? "CANCELLED" : "CONFIRMED"}`,
    );
    if (!cancelled) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `TRIGGER:${alarmIso}`,
        `DESCRIPTION:${escapeIcsText(`Alarma 5h antes: ${ev.title}`)}`,
        "END:VALARM",
      );
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");

  return new Response(lines.join("\r\n"), {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": eventId
        ? `attachment; filename="entrega-${eventId.slice(0, 8)}.ics"`
        : 'inline; filename="santiago-de-maria.ics"',
      "Cache-Control": "no-cache, must-revalidate",
    },
  });
});
