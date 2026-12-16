window.SistemaNI = window.SistemaNI || {};

window.SistemaNI.api = (function () {
  var cfg = window.SistemaNI.CONFIG;
  var utils = window.SistemaNI.utils;

  var client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
    auth: {
      storage: window.SistemaNI.safeStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false
    }
  });

  function unwrap(res) {
    if (res.error) throw new Error(res.error.message || "Error de comunicación con Supabase");
    return res.data;
  }

  function getSession() {
    return client.auth.getSession().then(function (r) { return r.data.session; });
  }

  function signInWithDui(dui, password) {
    var clean = utils.normalizeDui(dui);
    if (clean.length !== 9) {
      return Promise.reject(new Error("Ingresa un número de DUI válido de 9 dígitos"));
    }
    return client.auth
      .signInWithPassword({ email: utils.duiToEmail(clean), password: password })
      .then(function (r) {
        if (r.error) throw new Error("DUI o contraseña incorrectos, o cuenta desactivada");
        return recordMyLogin();
      });
  }

  function recordMyLogin() {
    return client.rpc("record_my_login").then(function (r) {
      if (r.error || !r.data) {
        return client.auth.signOut().then(function () {
          throw new Error((r.error && r.error.message) || "Cuenta desactivada o sin autorización");
        });
      }
      return r.data;
    });
  }

  function signOut() {
    return client.auth.signOut();
  }

  // Públicas (sin login)
  function fetchPublicSolicitudes() {
    return client.rpc("get_public_solicitudes").then(unwrap).then(function (d) { return d || []; });
  }

  function fetchPublicCalendarEvents() {
    return client.rpc("get_public_calendar_events").then(unwrap).then(function (d) { return d || []; });
  }

  function fetchColonias() {
    return client.from("colonias_santiago").select("*").order("name", { ascending: true }).then(unwrap).then(function (d) { return d || []; });
  }

  function fetchEstructura() {
    return client.from("estructura_miembros").select("*").order("display_order", { ascending: true }).then(unwrap).then(function (d) { return d || []; });
  }

  // Privadas (Admin / Superadmin)
  function fetchSolicitudes() {
    return client.rpc("get_solicitudes_secure").then(unwrap).then(function (d) { return d || []; });
  }

  function ensureColoniaExists(name, lat, lng, isVoting, votingName) {
    var clean = String(name || "").trim();
    if (!clean) return Promise.resolve();
    return client.from("colonias_santiago").insert({
      name: clean,
      sector_type: "colonia",
      center_lat: lat,
      center_lng: lng,
      has_voting_center: Boolean(isVoting),
      voting_center_name: isVoting ? votingName : null
    }).then(function () {});
  }

  function checkGisRisks(params) {
    return client.rpc("check_gis_risks", {
      p_lat: params.lat,
      p_lng: params.lng,
      p_radius_meters: params.radius_meters,
      p_colonia_canton: params.colonia_canton,
      p_exclude_id: params.exclude_id || null
    }).then(unwrap);
  }

  function createSolicitud(payload) {
    return client.rpc("create_solicitud_secure", { p_data: payload }).then(unwrap).then(function (r) {
      broadcastLiveUpdate({ kind: "solicitud_created" });
      return r;
    });
  }

  function updateSolicitud(id, payload) {
    return client.rpc("update_solicitud_secure", { p_id: id, p_data: payload }).then(unwrap).then(function (r) {
      broadcastLiveUpdate({ kind: "solicitud_updated", id: id });
      return r;
    });
  }

  function deleteSolicitud(id) {
    return client.rpc("delete_solicitud_secure", { p_id: id }).then(unwrap).then(function (r) {
      broadcastLiveUpdate({ kind: "solicitud_deleted", id: id });
      return r;
    });
  }

  function fetchAnexos(solicitudId) {
    var q = client.from("solicitud_anexos").select("*").order("created_at", { ascending: false });
    if (solicitudId) q = q.eq("solicitud_id", solicitudId);
    return q.then(unwrap).then(function (rows) {
      rows = rows || [];
      if (!rows.length) return [];
      var paths = rows.map(function (r) { return r.storage_path; });
      return client.storage.from("solicitud-anexos").createSignedUrls(paths, 3600).then(function (signed) {
        var map = {};
        ((signed && signed.data) || []).forEach(function (item) {
          if (item.path && item.signedUrl) map[item.path] = item.signedUrl;
        });
        return rows.map(function (r) {
          r.signedUrl = map[r.storage_path] || "";
          return r;
        });
      });
    });
  }

  function uploadOptimizedAnexo(solicitudId, phase, file, userId) {
    var originalBytes = file.size;
    return utils.optimizeImage(file).then(function (opt) {
      var path = solicitudId + "/" + phase + "-" + Date.now() + "." + opt.ext;
      return client.storage
        .from("solicitud-anexos")
        .upload(path, opt.blob, { contentType: opt.mimeType, upsert: true })
        .then(function (up) {
          if (up.error) throw new Error(up.error.message);
          return client
            .from("solicitud_anexos")
            .insert({
              solicitud_id: solicitudId,
              phase: phase,
              storage_path: path,
              mime_type: opt.mimeType,
              size_bytes: opt.size,
              uploaded_by: userId
            })
            .select("*")
            .single()
            .then(unwrap);
        })
        .then(function (row) {
          return client.rpc("log_custom_audit", {
            p_action: "UPLOAD_ANEXO",
            p_entity_type: "solicitud_anexo",
            p_entity_id: row.id,
            p_summary: "Subió foto (" + phase + ") optimizada (" + Math.round(opt.size / 1024) + " KB)",
            p_after: { solicitud_id: solicitudId, phase: phase, size_bytes: opt.size }
          }).then(function () {
            return { row: row, originalBytes: originalBytes, optimizedBytes: opt.size };
          });
        });
    });
  }

  function deleteAnexo(anexo) {
    if (!anexo || !anexo.id) return Promise.resolve();
    return client
      .from("solicitud_anexos")
      .delete()
      .eq("id", anexo.id)
      .then(unwrap)
      .then(function () {
        if (anexo.storage_path) {
          return client.storage.from("solicitud-anexos").remove([anexo.storage_path]).catch(function () {});
        }
      })
      .then(function () {
        return client.rpc("log_custom_audit", {
          p_action: "DELETE_ANEXO",
          p_entity_type: "solicitud_anexo",
          p_entity_id: anexo.id,
          p_summary: "Eliminó foto (" + (anexo.phase || "anexo") + ")",
          p_after: { solicitud_id: anexo.solicitud_id }
        }).catch(function () {});
      });
  }

  // Estructura CRUD (Admin / Superadmin)
  function createEstructuraMember(payload, photoFile) {
    var p = Promise.resolve("");
    if (photoFile) {
      p = utils.optimizeImage(photoFile, 640, 0.82).then(function (opt) {
        var path = "miembros/" + Date.now() + "." + opt.ext;
        return client.storage.from("estructura-fotos").upload(path, opt.blob, { contentType: opt.mimeType, upsert: true }).then(function (up) {
          if (up.error) throw new Error(up.error.message);
          return client.storage.from("estructura-fotos").getPublicUrl(path).data.publicUrl;
        });
      });
    }
    return p.then(function (photoUrl) {
      return client.from("estructura_miembros").insert({
        full_name: payload.full_name,
        cargo: payload.cargo,
        area: payload.area || "Estructura Territorial",
        bio: payload.bio || null,
        display_order: Number(payload.display_order) || 100,
        photo_url: photoUrl || null,
        is_active: true
      }).select("*").single().then(unwrap);
    });
  }

  function updateEstructuraMember(id, payload, photoFile) {
    var p = Promise.resolve(null);
    if (photoFile) {
      p = utils.optimizeImage(photoFile, 640, 0.82).then(function (opt) {
        var path = "miembros/" + id + "-" + Date.now() + "." + opt.ext;
        return client.storage.from("estructura-fotos").upload(path, opt.blob, { contentType: opt.mimeType, upsert: true }).then(function (up) {
          if (up.error) throw new Error(up.error.message);
          return client.storage.from("estructura-fotos").getPublicUrl(path).data.publicUrl;
        });
      });
    }
    return p.then(function (photoUrl) {
      var upd = {
        full_name: payload.full_name,
        cargo: payload.cargo,
        area: payload.area || "Estructura Territorial",
        bio: payload.bio || null,
        display_order: Number(payload.display_order) || 100
      };
      if (photoUrl) upd.photo_url = photoUrl;
      return client.from("estructura_miembros").update(upd).eq("id", id).select("*").single().then(unwrap);
    });
  }

  // Inventario (Admin / Superadmin)
  function fetchInventoryItems() {
    return client.from("inventory_items").select("*").order("is_base", { ascending: false }).order("name", { ascending: true }).then(unwrap).then(function (d) { return d || []; });
  }

  function fetchInventoryMovements() {
    return client.from("inventory_movements").select("*, inventory_items(name, unit)").order("created_at", { ascending: false }).limit(80).then(unwrap).then(function (d) { return d || []; });
  }

  function inventoryCreateItem(name, unit, initialStock, minAlert) {
    return client.rpc("inventory_create_item", {
      p_name: name,
      p_unit: unit,
      p_initial_stock: Number(initialStock) || 0,
      p_min_alert: Number(minAlert) || 10
    }).then(unwrap);
  }

  function inventoryAddMovement(itemId, type, quantity, reason, solicitudId) {
    return client.rpc("inventory_add_movement", {
      p_item_id: itemId,
      p_type: type,
      p_quantity: Number(quantity),
      p_reason: reason,
      p_solicitud_id: solicitudId || null
    }).then(unwrap);
  }

  function fetchCalendarEvents() {
    return client.from("calendar_events").select("*").order("start_at", { ascending: true }).then(unwrap).then(function (d) { return d || []; });
  }

  function updateCalendarSyncStatus(eventId, syncStatus) {
    return client
      .from("calendar_events")
      .update({ sync_status: syncStatus, last_synced_at: new Date().toISOString() })
      .eq("id", eventId)
      .select("*")
      .single()
      .then(unwrap)
      .then(function (ev) {
        return client.rpc("log_custom_audit", {
          p_action: "SYNC_CALENDAR_EVENT",
          p_entity_type: "calendar_event",
          p_entity_id: eventId,
          p_summary: "Actualizó sincronización de calendario a " + syncStatus,
          p_after: { sync_status: syncStatus }
        }).then(function () { return ev; });
      });
  }

  function logCustomAudit(action, entityType, entityId, summary, afterData) {
    return client.rpc("log_custom_audit", {
      p_action: action,
      p_entity_type: entityType,
      p_entity_id: entityId,
      p_summary: summary,
      p_after: afterData || null
    });
  }

  // Superadmin-only RPCs
  function superadminListUsers() {
    return client.rpc("superadmin_list_users").then(unwrap).then(function (d) { return d || []; });
  }

  function superadminCreateUser(params) {
    return client.rpc("superadmin_create_user", {
      p_dui: params.dui,
      p_password: params.password,
      p_full_name: params.full_name,
      p_role: params.role,
      p_phone: params.phone || null
    }).then(unwrap);
  }

  function superadminUpdateUser(params) {
    return client.rpc("superadmin_update_user", {
      p_target_id: params.id,
      p_full_name: params.full_name != null ? params.full_name : null,
      p_role: params.role != null ? params.role : null,
      p_is_active: params.is_active != null ? params.is_active : null,
      p_phone: params.phone !== undefined ? params.phone : null,
      p_new_password: params.new_password || null
    }).then(unwrap);
  }

  function fetchAuditLogs(limit) {
    return client.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(limit || 150).then(unwrap).then(function (d) { return d || []; });
  }

  function fetchStrategicMetrics() {
    return client.rpc("get_strategic_territorial_metrics").then(unwrap);
  }

  function getGeminiStatus() {
    return client.rpc("superadmin_get_gemini_status").then(unwrap);
  }

  function setGeminiKey(apiKey) {
    return client.rpc("superadmin_set_gemini_key", { p_api_key: apiKey }).then(unwrap);
  }

  function runGeminiAdvisor() {
    return client.rpc("superadmin_start_gemini_advisor").then(unwrap).then(function (startRes) {
      if (!startRes.configured || !startRes.request_id) {
        return { configured: false, text: null };
      }
      var attempts = 0;
      function poll() {
        attempts += 1;
        return new Promise(function (resolve) { setTimeout(resolve, 900); }).then(function () {
          return client.rpc("superadmin_poll_gemini_advisor", { p_request_id: startRes.request_id }).then(unwrap);
        }).then(function (res) {
          if (res.ready) {
            if (res.ok && res.text) return { configured: true, text: res.text };
            return { configured: true, text: null, error: res.error || "No se recibió respuesta de Gemini" };
          }
          if (attempts >= 14) {
            return { configured: true, text: null, error: "Tiempo de espera agotado consultando Gemini" };
          }
          return poll();
        });
      }
      return poll();
    });
  }

  function askGeminiChat(question, history) {
    return client
      .rpc("ask_gemini_chat", {
        p_question: question,
        p_history: Array.isArray(history) ? history : []
      })
      .then(unwrap)
      .then(function (startRes) {
        if (!startRes.configured || !startRes.request_id) {
          return { configured: false, text: null };
        }
        var attempts = 0;
        function poll() {
          attempts += 1;
          return new Promise(function (resolve) { setTimeout(resolve, 900); })
            .then(function () {
              return client.rpc("poll_gemini_chat", { p_request_id: startRes.request_id }).then(unwrap);
            })
            .then(function (res) {
              if (res.ready) {
                if (res.ok && res.text) return { configured: true, text: res.text };
                return { configured: true, text: null, error: res.error || "No se recibió respuesta de Gemini" };
              }
              if (attempts >= 24) {
                return { configured: true, text: null, error: "Tiempo de espera agotado consultando Gemini" };
              }
              return poll();
            });
        }
        return poll();
      });
  }

  var liveChannel = null;
  function subscribeLiveUpdates(onEvent) {
    try {
      if (liveChannel) return liveChannel;
      liveChannel = client
        .channel("sni-live-calendar")
        .on("broadcast", { event: "cal_sync" }, function (msg) {
          if (typeof onEvent === "function") onEvent(msg && msg.payload ? msg.payload : {});
        })
        .subscribe();
      return liveChannel;
    } catch (e) {
      return null;
    }
  }

  function broadcastLiveUpdate(payload) {
    try {
      var ch = liveChannel || subscribeLiveUpdates();
      if (ch) {
        ch.send({ type: "broadcast", event: "cal_sync", payload: payload || { ts: Date.now() } });
      }
    } catch (e) {}
  }

  return {
    getSession: getSession,
    signInWithDui: signInWithDui,
    recordMyLogin: recordMyLogin,
    signOut: signOut,
    fetchPublicSolicitudes: fetchPublicSolicitudes,
    fetchPublicCalendarEvents: fetchPublicCalendarEvents,
    fetchColonias: fetchColonias,
    fetchEstructura: fetchEstructura,
    fetchSolicitudes: fetchSolicitudes,
    ensureColoniaExists: ensureColoniaExists,
    checkGisRisks: checkGisRisks,
    createSolicitud: createSolicitud,
    updateSolicitud: updateSolicitud,
    deleteSolicitud: deleteSolicitud,
    fetchAnexos: fetchAnexos,
    uploadOptimizedAnexo: uploadOptimizedAnexo,
    deleteAnexo: deleteAnexo,
    subscribeLiveUpdates: subscribeLiveUpdates,
    broadcastLiveUpdate: broadcastLiveUpdate,
    createEstructuraMember: createEstructuraMember,
    updateEstructuraMember: updateEstructuraMember,
    fetchInventoryItems: fetchInventoryItems,
    fetchInventoryMovements: fetchInventoryMovements,
    inventoryCreateItem: inventoryCreateItem,
    inventoryAddMovement: inventoryAddMovement,
    fetchCalendarEvents: fetchCalendarEvents,
    updateCalendarSyncStatus: updateCalendarSyncStatus,
    logCustomAudit: logCustomAudit,
    superadminListUsers: superadminListUsers,
    superadminCreateUser: superadminCreateUser,
    superadminUpdateUser: superadminUpdateUser,
    fetchAuditLogs: fetchAuditLogs,
    fetchStrategicMetrics: fetchStrategicMetrics,
    getGeminiStatus: getGeminiStatus,
    setGeminiKey: setGeminiKey,
    runGeminiAdvisor: runGeminiAdvisor,
    askGeminiChat: askGeminiChat
  };
})();
