import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

interface SectorMetric {
  name: string;
  sector_type: string;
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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) return jsonResponse({ error: "No autorizado" }, 401);

    const { data: userRes, error: userErr } = await adminClient.auth.getUser(jwt);
    if (userErr || !userRes.user) return jsonResponse({ error: "Sesión inválida" }, 401);

    const { data: profile } = await adminClient
      .from("profiles")
      .select("id, role, is_active, full_name, dui_masked")
      .eq("id", userRes.user.id)
      .single();

    if (!profile || !profile.is_active || profile.role !== "superadmin") {
      return jsonResponse({ error: "Solo Superadmin puede ejecutar recomendaciones estratégicas" }, 403);
    }

    // Use caller-scoped client so SECURITY INVOKER RPC validates caller role too
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: metrics, error: metErr } = await callerClient.rpc("get_strategic_territorial_metrics");
    if (metErr) return jsonResponse({ error: metErr.message }, 400);

    const sectors = (metrics?.sectors ?? []) as SectorMetric[];
    const topPriority = sectors.slice(0, 4);
    const overConcentrated = sectors.filter((s) => s.last_30d_count >= 5);
    const unservedVotingCenters = sectors.filter((s) => s.has_voting_center && s.last_30d_count === 0);

    const deterministicSummary = [
      `Resumen Territorial — Santiago de María, Usulután Norte:`,
      `• Sectores prioritarios para equilibrar cobertura: ${topPriority.map((s) => `${s.name} (puntaje ${s.priority_score}, ${s.last_30d_count} entregas/30d)`).join("; ")}.`,
      unservedVotingCenters.length > 0
        ? `• Centros de votación sin cobertura reciente (30 días): ${unservedVotingCenters.map((s) => `${s.name} — ${s.voting_center_name}`).join("; ")}.`
        : `• Todos los sectores con centro de votación registrado tienen cobertura reciente.`,
      overConcentrated.length > 0
        ? `• Alerta de concentración (≥5 entregas/mes): ${overConcentrated.map((s) => `${s.name} (${s.last_30d_count} entregas)`).join(", ")}. Se recomienda redistribuir nuevos apoyos hacia sectores rezagados.`
        : `• Sin sobreconcentración crítica detectada este mes.`,
    ].join("\n");

    const geminiKey = Deno.env.get("GEMINI_API_KEY");
    let aiNarrative: string | null = null;
    let aiProvider = "deterministic_postgis";

    if (geminiKey) {
      const prompt = `Eres un asesor estratégico territorial y GIS para gestión social en Santiago de María, Usulután Norte, El Salvador.
Analiza estas métricas agregadas (sin datos personales) y entrega en español 3 recomendaciones ejecutivas accionables, claras y concretas para equilibrar la cobertura territorial, evitar solapamientos y maximizar el impacto social y en centros de votación:

Resumen general: ${JSON.stringify(metrics.summary)}
Top sectores prioritarios: ${JSON.stringify(topPriority)}
Sectores con concentración >= 5/mes: ${JSON.stringify(overConcentrated)}
Centros de votación sin entregas en 30 días: ${JSON.stringify(unservedVotingCenters)}

Responde en máximo 180 palabras con viñetas claras.`;

      const geminiResp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.35, maxOutputTokens: 450 },
          }),
        },
      );

      if (geminiResp.ok) {
        const geminiJson = await geminiResp.json();
        const text = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text === "string" && text.trim().length > 0) {
          aiNarrative = text.trim();
          aiProvider = "gemini-3.5-flash-lite";
        }
      }
    }

    await adminClient.from("audit_logs").insert({
      actor_id: profile.id,
      actor_name: profile.full_name,
      actor_dui_masked: profile.dui_masked,
      action: "RUN_STRATEGIC_AI",
      entity_type: "analytics",
      entity_id: aiProvider,
      summary: `Ejecutó motor de recomendación estratégica (${aiProvider})`,
    });

    return jsonResponse({
      provider: aiProvider,
      gemini_configured: Boolean(geminiKey),
      deterministic_summary: deterministicSummary,
      ai_narrative: aiNarrative,
      top_priority_sectors: topPriority,
      over_concentrated_sectors: overConcentrated,
      unserved_voting_centers: unservedVotingCenters,
      summary: metrics.summary,
      sectors,
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Error interno" }, 500);
  }
});
