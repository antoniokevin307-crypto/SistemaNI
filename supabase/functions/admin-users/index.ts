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

function normalizeDui(raw: string): string {
  return raw.replace(/\D/g, "");
}

function maskDui(cleanDui: string): string {
  if (cleanDui.length !== 9) return "********-*";
  return `${cleanDui.slice(0, 4)}****-${cleanDui.slice(8)}`;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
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

    const body = await req.json().catch(() => ({}));
    const action = body?.action as string;

    // One-time secure bootstrap ONLY when 0 superadmins exist
    if (action === "bootstrap_superadmin") {
      const { count } = await adminClient
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "superadmin");

      if ((count ?? 0) > 0) {
        return jsonResponse({ error: "Superadmin ya inicializado" }, 403);
      }

      const cleanDui = normalizeDui(String(body.dui ?? ""));
      const password = String(body.password ?? "");
      const fullName = String(body.full_name ?? "Superadmin Principal").trim();

      if (cleanDui.length !== 9 || password.length < 8) {
        return jsonResponse({ error: "DUI o contraseña inválidos" }, 400);
      }

      const internalEmail = `${cleanDui}@santiagodemaria.internal`;
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: internalEmail,
        password,
        email_confirm: true,
        app_metadata: { role: "superadmin", dui: cleanDui },
        user_metadata: { full_name: fullName },
      });

      if (createErr || !created.user) {
        return jsonResponse({ error: createErr?.message ?? "No se pudo crear usuario" }, 400);
      }

      const duiHash = await sha256Hex(cleanDui);
      const duiMasked = maskDui(cleanDui);

      const { error: profErr } = await adminClient.from("profiles").insert({
        id: created.user.id,
        dui_hash: duiHash,
        dui_masked: duiMasked,
        full_name: fullName,
        role: "superadmin",
        is_active: true,
        created_by: created.user.id,
      });

      if (profErr) {
        await adminClient.auth.admin.deleteUser(created.user.id);
        return jsonResponse({ error: profErr.message }, 400);
      }

      await adminClient.from("audit_logs").insert({
        actor_id: created.user.id,
        actor_name: fullName,
        actor_dui_masked: duiMasked,
        action: "BOOTSTRAP_SUPERADMIN",
        entity_type: "profile",
        entity_id: created.user.id,
        summary: `Inicializó Superadmin principal (${duiMasked})`,
      });

      return jsonResponse({ ok: true, id: created.user.id, dui_masked: duiMasked });
    }

    // All other actions require authenticated active user
    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return jsonResponse({ error: "Token de sesión requerido" }, 401);
    }

    const { data: authData, error: authErr } = await adminClient.auth.getUser(jwt);
    if (authErr || !authData.user) {
      return jsonResponse({ error: "Sesión inválida o expirada" }, 401);
    }

    const { data: actorProfile, error: actorErr } = await adminClient
      .from("profiles")
      .select("*")
      .eq("id", authData.user.id)
      .single();

    if (actorErr || !actorProfile || !actorProfile.is_active) {
      return jsonResponse({ error: "Usuario inactivo o sin perfil autorizado" }, 403);
    }

    if (action === "record_login") {
      await adminClient
        .from("profiles")
        .update({ last_login_at: new Date().toISOString() })
        .eq("id", actorProfile.id);

      await adminClient.from("audit_logs").insert({
        actor_id: actorProfile.id,
        actor_name: actorProfile.full_name,
        actor_dui_masked: actorProfile.dui_masked,
        action: "LOGIN",
        entity_type: "session",
        entity_id: actorProfile.id,
        summary: `Inicio de sesión (${actorProfile.role})`,
      });

      return jsonResponse({ ok: true, profile: actorProfile });
    }

    // Everything below is STRICTLY Superadmin only (server-enforced anti-bypass)
    if (actorProfile.role !== "superadmin") {
      await adminClient.from("audit_logs").insert({
        actor_id: actorProfile.id,
        actor_name: actorProfile.full_name,
        actor_dui_masked: actorProfile.dui_masked,
        action: "UNAUTHORIZED_ADMIN_ATTEMPT",
        entity_type: "security",
        entity_id: action ?? "unknown",
        summary: `Intento no autorizado de acción Superadmin: ${action}`,
      });
      return jsonResponse({ error: "Acceso restringido a Superadmin" }, 403);
    }

    if (action === "list") {
      const { data: users, error } = await adminClient
        .from("profiles")
        .select("id, dui_masked, full_name, role, is_active, phone, last_login_at, created_at, updated_at")
        .order("created_at", { ascending: false });

      if (error) return jsonResponse({ error: error.message }, 400);
      return jsonResponse({ users });
    }

    if (action === "create") {
      const cleanDui = normalizeDui(String(body.dui ?? ""));
      const password = String(body.password ?? "");
      const fullName = String(body.full_name ?? "").trim();
      const role = body.role === "superadmin" ? "superadmin" : "admin";
      const phone = body.phone ? String(body.phone).trim() : null;

      if (cleanDui.length !== 9) {
        return jsonResponse({ error: "El DUI debe tener exactamente 9 dígitos" }, 400);
      }
      if (password.length < 8) {
        return jsonResponse({ error: "La contraseña debe tener al menos 8 caracteres" }, 400);
      }
      if (fullName.length < 3) {
        return jsonResponse({ error: "El nombre completo es obligatorio" }, 400);
      }

      const duiHash = await sha256Hex(cleanDui);
      const { data: existing } = await adminClient
        .from("profiles")
        .select("id")
        .eq("dui_hash", duiHash)
        .maybeSingle();

      if (existing) {
        return jsonResponse({ error: "Ya existe un usuario registrado con ese DUI" }, 409);
      }

      const internalEmail = `${cleanDui}@santiagodemaria.internal`;
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: internalEmail,
        password,
        email_confirm: true,
        app_metadata: { role, dui: cleanDui },
        user_metadata: { full_name: fullName },
      });

      if (createErr || !created.user) {
        return jsonResponse({ error: createErr?.message ?? "Error al crear usuario" }, 400);
      }

      const duiMasked = maskDui(cleanDui);
      const { data: inserted, error: profErr } = await adminClient
        .from("profiles")
        .insert({
          id: created.user.id,
          dui_hash: duiHash,
          dui_masked: duiMasked,
          full_name: fullName,
          role,
          phone,
          is_active: true,
          created_by: actorProfile.id,
        })
        .select("id, dui_masked, full_name, role, is_active, phone, created_at")
        .single();

      if (profErr) {
        await adminClient.auth.admin.deleteUser(created.user.id);
        return jsonResponse({ error: profErr.message }, 400);
      }

      await adminClient.from("audit_logs").insert({
        actor_id: actorProfile.id,
        actor_name: actorProfile.full_name,
        actor_dui_masked: actorProfile.dui_masked,
        action: "CREATE_USER",
        entity_type: "profile",
        entity_id: created.user.id,
        summary: `Creó ${role} "${fullName}" (DUI ${duiMasked})`,
        after_data: inserted,
      });

      return jsonResponse({ user: inserted });
    }

    if (action === "update") {
      const targetId = String(body.id ?? "");
      if (!targetId) return jsonResponse({ error: "ID de usuario requerido" }, 400);

      const { data: target, error: targetErr } = await adminClient
        .from("profiles")
        .select("*")
        .eq("id", targetId)
        .single();

      if (targetErr || !target) {
        return jsonResponse({ error: "Usuario no encontrado" }, 404);
      }

      const nextActive = typeof body.is_active === "boolean" ? body.is_active : target.is_active;
      const nextRole = body.role === "superadmin" || body.role === "admin" ? body.role : target.role;
      const nextName = typeof body.full_name === "string" && body.full_name.trim().length >= 3
        ? body.full_name.trim()
        : target.full_name;
      const nextPhone = body.phone !== undefined ? (body.phone ? String(body.phone).trim() : null) : target.phone;
      const nextPassword = typeof body.password === "string" && body.password.length > 0 ? body.password : null;

      if (targetId === actorProfile.id && (!nextActive || nextRole !== "superadmin")) {
        return jsonResponse({ error: "No puedes desactivarte ni quitarte el rol Superadmin a ti mismo" }, 400);
      }
      if (nextPassword && nextPassword.length < 8) {
        return jsonResponse({ error: "La nueva contraseña debe tener al menos 8 caracteres" }, 400);
      }

      const authUpdate: Record<string, unknown> = {
        app_metadata: { role: nextRole },
        user_metadata: { full_name: nextName },
        ban_duration: nextActive ? "none" : "876000h",
      };
      if (nextPassword) authUpdate.password = nextPassword;

      const { error: authUpdErr } = await adminClient.auth.admin.updateUserById(targetId, authUpdate);
      if (authUpdErr) {
        return jsonResponse({ error: authUpdErr.message }, 400);
      }

      const { data: updated, error: profUpdErr } = await adminClient
        .from("profiles")
        .update({
          full_name: nextName,
          role: nextRole,
          is_active: nextActive,
          phone: nextPhone,
        })
        .eq("id", targetId)
        .select("id, dui_masked, full_name, role, is_active, phone, last_login_at, created_at, updated_at")
        .single();

      if (profUpdErr) {
        return jsonResponse({ error: profUpdErr.message }, 400);
      }

      const auditAction = target.is_active !== nextActive
        ? (nextActive ? "ACTIVATE_USER" : "DEACTIVATE_USER")
        : "UPDATE_USER";

      await adminClient.from("audit_logs").insert({
        actor_id: actorProfile.id,
        actor_name: actorProfile.full_name,
        actor_dui_masked: actorProfile.dui_masked,
        action: auditAction,
        entity_type: "profile",
        entity_id: targetId,
        summary: `Actualizó usuario "${nextName}" (${target.dui_masked}): rol=${nextRole}, activo=${nextActive}${nextPassword ? ", contraseña actualizada" : ""}`,
        before_data: { full_name: target.full_name, role: target.role, is_active: target.is_active, phone: target.phone },
        after_data: { full_name: nextName, role: nextRole, is_active: nextActive, phone: nextPhone },
      });

      return jsonResponse({ user: updated });
    }

    return jsonResponse({ error: "Acción no soportada" }, 400);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "Error interno" }, 500);
  }
});
