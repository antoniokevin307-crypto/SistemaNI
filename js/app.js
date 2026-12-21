window.SistemaNI = window.SistemaNI || {};

(function () {
  var api = window.SistemaNI.api;
  var utils = window.SistemaNI.utils;
  var ui = window.SistemaNI.ui;

  var state = {
    profile: null,
    activeTab: "comunidades",
    solicitudes: [],
    colonias: [],
    calendarEvents: [],
    estructura: [],
    allAnexos: [],
    inventoryItems: [],
    inventoryMovements: [],
    search: "",
    originFilter: "all",
    semFilter: "all",
    onlySara: false,
    gisTipo: "all",
    gisOverlaps: false,
    gisSara: false,
    focusSolicitudId: null,
    calOnlySara: false,
    reportDays: 7,
    reportSolId: "",
    superSubTab: "users",
    adminUsers: [],
    auditLogs: [],
    geminiConfigured: false,
    chatMessages: [],
    chatBusy: false,
    chatError: null,
    iaMsg: null,
    superMsg: null,
    superErr: null,
    invMsg: null,
    invErr: null,
    kanbanError: null
  };

  var loadingEl = document.getElementById("loading-screen");
  var shellEl = document.getElementById("app-shell");
  var mainEl = document.getElementById("main-content");

  function showApp() {
    loadingEl.classList.add("hidden");
    shellEl.classList.remove("hidden");
  }

  function syncTabFromHash() {
    var h = (window.location.hash || "").replace(/^#\/?/, "");
    var publicTabs = ["comunidades", "familias", "bacheo", "gis", "calendario", "estructura"];
    var staffTabs = ["inventario", "reportes", "ia"];
    if (publicTabs.indexOf(h) !== -1) {
      state.activeTab = h;
    } else if (staffTabs.indexOf(h) !== -1 && state.profile) {
      state.activeTab = h;
    } else if (h === "superadmin" && state.profile && state.profile.role === "superadmin") {
      state.activeTab = "superadmin";
    } else {
      state.activeTab = "comunidades";
    }
  }

  function navigateTo(tab) {
    if ((tab === "inventario" || tab === "reportes" || tab === "ia") && !state.profile) {
      ui.openLoginModal(onLoginSuccess);
      return;
    }
    if (tab === "superadmin" && (!state.profile || state.profile.role !== "superadmin")) {
      tab = "comunidades";
    }
    state.activeTab = tab;
    window.location.hash = "#" + tab;
    renderCurrentTab();
  }

  var calSeeded = false;
  var knownCalVersions = {};

  function ensureToastWrap() {
    var wrap = document.getElementById("sni-toast-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "sni-toast-wrap";
      wrap.className = "live-toast-wrap";
      document.body.appendChild(wrap);
    }
    return wrap;
  }

  function playAlertTone() {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate([240, 100, 240, 100, 340]);
      }
    } catch (e) {}
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      [0, 0.22, 0.44].forEach(function (offset, idx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(idx === 2 ? 1318.5 : 987.77, ctx.currentTime + offset);
        gain.gain.setValueAtTime(0.11, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.19);
      });
    } catch (e) {}
  }

  function showLiveCalendarToast(ev, kind) {
    var wrap = ensureToastWrap();
    var toast = document.createElement("div");
    toast.className = "live-toast";
    var label = "🚨 ALERTA CRÍTICA · Nueva Actividad";
    var accent = "#22d3ee";
    toast.style.borderColor = "rgba(6, 182, 212, 0.85)";
    if (kind === "cancelled") {
      label = "🗑️ Actividad eliminada del calendario";
      accent = "#fb7185";
      toast.style.borderColor = "rgba(251, 113, 133, 0.78)";
    } else if (kind === "postponed") {
      label = "🚨 ALERTA CRÍTICA · Evento POSPUESTO (Nueva fecha)";
      accent = "#fbbf24";
      toast.style.borderColor = "rgba(251, 191, 36, 0.85)";
    } else if (kind === "updated") {
      label = "🔄 Actividad actualizada en Calendario";
    }
    toast.innerHTML =
      '<div style="flex:1;">' +
      '  <div style="font-size:11px;font-weight:800;color:' + accent + ';text-transform:uppercase;letter-spacing:0.04em;">' + label + "</div>" +
      '  <div style="font-size:13.5px;font-weight:800;margin-top:3px;">' + utils.escapeHtml(ev.title) + "</div>" +
      '  <div style="font-size:11.5px;color:#cbd5e1;margin-top:2px;">' + utils.formatDateTime12h(ev.start_at, "full") + " · " + utils.escapeHtml(ev.location_text) + "</div>" +
      "</div>" +
      '<button type="button" style="color:#94a3b8;font-weight:800;font-size:14px;padding:2px 6px;">✕</button>';
    toast.querySelector("button").addEventListener("click", function () { toast.remove(); });
    wrap.appendChild(toast);
    setTimeout(function () { if (toast.parentNode) toast.remove(); }, 16000);
  }

  function detectCalendarChanges(events) {
    var store = window.SistemaNI.safeStorage;
    var activeEvents = (events || []).filter(function (ev) { return ev.sync_status !== "cancelado"; });
    if (!calSeeded) {
      try {
        var saved = JSON.parse(store.getItem("sni_cal_live_v2") || "{}");
        if (saved && typeof saved === "object") knownCalVersions = saved;
      } catch (e) {}
      if (Object.keys(knownCalVersions).length === 0) {
        activeEvents.forEach(function (ev) {
          knownCalVersions[ev.id] = {
            sig: ev.start_at + "|" + (ev.sequence || 0) + "|" + ev.sync_status,
            title: ev.title,
            start_at: ev.start_at,
            location_text: ev.location_text
          };
        });
        store.setItem("sni_cal_live_v2", JSON.stringify(knownCalVersions));
        calSeeded = true;
        return;
      }
      calSeeded = true;
    }

    var currentMap = {};
    var cancelledList = [];
    var activeList = [];

    activeEvents.forEach(function (ev) {
      var sig = ev.start_at + "|" + (ev.sequence || 0) + "|" + ev.sync_status;
      currentMap[ev.id] = { sig: sig, title: ev.title, start_at: ev.start_at, location_text: ev.location_text };
      var prev = knownCalVersions[ev.id];
      if (!prev) {
        var isPosp = (ev.title || "").indexOf("[POSPUESTA]") !== -1;
        activeList.push({ ev: ev, kind: isPosp ? "postponed" : "new" });
      } else if (prev.sig !== sig) {
        activeList.push({ ev: ev, kind: "updated" });
      }
    });

    Object.keys(knownCalVersions).forEach(function (oldId) {
      if (!currentMap[oldId]) {
        var oldMeta = knownCalVersions[oldId];
        if (oldMeta && oldMeta.title) {
          cancelledList.push({
            ev: { id: oldId, title: oldMeta.title, start_at: oldMeta.start_at, location_text: oldMeta.location_text || "" },
            kind: "cancelled"
          });
        }
      }
    });

    knownCalVersions = currentMap;
    store.setItem("sni_cal_live_v2", JSON.stringify(knownCalVersions));

    var ordered = cancelledList.concat(activeList);
    if (ordered.length > 0) {
      playAlertTone();
      ordered.slice(0, 4).forEach(function (item, idx) {
        setTimeout(function () {
          showLiveCalendarToast(item.ev, item.kind);
          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            try {
              var nTitle =
                item.kind === "cancelled"
                  ? "🗑️ Eliminado del calendario: "
                  : item.kind === "postponed"
                    ? "🚨 ALERTA CRÍTICA · POSPUESTA: "
                    : item.kind === "updated"
                      ? "🔄 Actividad actualizada: "
                      : "🚨 ALERTA CRÍTICA · Nueva Actividad: ";
              new Notification(nTitle + item.ev.title, {
                body: item.ev.location_text + "\nFecha: " + utils.formatDateTime12h(item.ev.start_at, "full"),
                tag: "sni-cal-" + item.ev.id,
                requireInteraction: true,
                renotify: true
              });
            } catch (e) {}
          }
        }, idx * 300);
      });
    }
  }

  function refreshAllData() {
    if (!state.profile) {
      return Promise.all([
        api.fetchPublicSolicitudes(),
        api.fetchColonias(),
        api.fetchPublicCalendarEvents(),
        api.fetchEstructura()
      ]).then(function (res) {
        state.solicitudes = res[0];
        state.colonias = res[1];
        state.calendarEvents = res[2];
        state.estructura = res[3];
        detectCalendarChanges(state.calendarEvents);
        renderCurrentTab();
      });
    }

    return Promise.all([
      api.fetchSolicitudes(),
      api.fetchColonias(),
      api.fetchCalendarEvents(),
      api.fetchEstructura(),
      api.fetchAnexos(),
      api.fetchInventoryItems(),
      api.fetchInventoryMovements()
    ]).then(function (res) {
      state.solicitudes = res[0];
      state.colonias = res[1];
      state.calendarEvents = res[2];
      state.estructura = res[3];
      state.allAnexos = res[4];
      state.inventoryItems = res[5];
      state.inventoryMovements = res[6];
      detectCalendarChanges(state.calendarEvents);
      if (!state.reportSolId && state.solicitudes.length) {
        state.reportSolId = state.solicitudes[0].id;
      }
      if (state.profile.role === "superadmin") {
        api.getGeminiStatus().then(function (st) {
          state.geminiConfigured = Boolean(st && st.configured);
          if (state.activeTab === "ia") renderCurrentTab();
        }).catch(function () {});
      }
      if (state.profile.role === "superadmin" && state.activeTab === "superadmin") {
        return loadSuperadminData().then(renderCurrentTab);
      }
      renderCurrentTab();
    });
  }

  function loadSuperadminData() {
    if (!state.profile || state.profile.role !== "superadmin") return Promise.resolve();
    return Promise.all([
      api.superadminListUsers(),
      api.fetchAuditLogs(150)
    ])
      .then(function (res) {
        state.adminUsers = res[0];
        state.auditLogs = res[1];
      })
      .catch(function (err) {
        state.superErr = err.message;
      });
  }

  function onLoginSuccess(prof) {
    state.profile = prof;
    syncTabFromHash();
    refreshAllData();
  }

  var handlers = {
    setSearch: function (val) { state.search = val; renderCurrentTab(); },
    setOriginFilter: function (val) { state.originFilter = val; renderCurrentTab(); },
    setSemFilter: function (val) { state.semFilter = val; renderCurrentTab(); },
    toggleSara: function () { state.onlySara = !state.onlySara; renderCurrentTab(); },
    openSolicitudModal: function (tipo, item) {
      if (!state.profile) return;
      ui.openSolicitudModal(state, tipo, item, refreshAllData);
    },
    openMoveToProcess: function (item, isPostpone) {
      if (!state.profile) return;
      ui.openMoveToProcessModal(item, Boolean(isPostpone), function (data) {
        return api
          .updateSolicitud(item.id, {
            status: "en_proceso",
            scheduled_delivery_at: data.scheduled_delivery_at,
            assigned_responsible: item.gestor_nombre || item.assigned_responsible || state.profile.full_name,
            is_postponed: Boolean(isPostpone),
            sara_zelaya_present: data.sara_zelaya_present,
            sara_zelaya_verified: true
          })
          .then(refreshAllData);
      });
    },
    openDeliverModal: function (item) {
      if (!state.profile) return;
      ui.openDeliverModal(state, item, function (extraPayload) {
        var payload = Object.assign({ status: "entregada" }, extraPayload || {});
        return api.updateSolicitud(item.id, payload).then(refreshAllData);
      });
    },
    moveStatus: function (item, nextStatus) {
      if (!state.profile || item.status === nextStatus) return;
      state.kanbanError = null;
      if (nextStatus === "en_proceso" && (item.status === "recibida" || !item.scheduled_delivery_at)) {
        handlers.openMoveToProcess(item, false);
        return;
      }
      if (nextStatus === "entregada") {
        handlers.openDeliverModal(item);
        return;
      }
      api.updateSolicitud(item.id, { status: nextStatus }).then(refreshAllData).catch(function (err) {
        state.kanbanError = err.message;
        renderCurrentTab();
      });
    },
    setGisFilter: function (key, val) { state[key] = val; renderCurrentTab(); },
    toggleGisFilter: function (key) { state[key] = !state[key]; renderCurrentTab(); },
    toggleCalSara: function () { state.calOnlySara = !state.calOnlySara; renderCurrentTab(); },
    setReportDays: function (d) { state.reportDays = d; renderCurrentTab(); },
    setReportSolId: function (id) { state.reportSolId = id; renderCurrentTab(); },
    refresh: refreshAllData,
    rerender: renderCurrentTab,
    navigateTo: navigateTo,
    focusOnGis: function (solicitudId) {
      state.gisTipo = "all";
      state.gisOverlaps = false;
      state.gisSara = false;
      state.focusSolicitudId = solicitudId;
      navigateTo("gis");
    },
    setSuperSubTab: function (sub) {
      state.superSubTab = sub;
      state.superMsg = null;
      state.superErr = null;
      loadSuperadminData().then(renderCurrentTab);
    },
    createAdmin: function (payload) {
      state.superMsg = null;
      state.superErr = null;
      api
        .superadminCreateUser(payload)
        .then(function () {
          state.superMsg = "Administrador creado correctamente.";
          return loadSuperadminData();
        })
        .then(renderCurrentTab)
        .catch(function (err) {
          state.superErr = err.message;
          renderCurrentTab();
        });
    },
    toggleAdminActive: function (u) {
      state.superMsg = null;
      state.superErr = null;
      api
        .superadminUpdateUser({ id: u.id, is_active: !u.is_active })
        .then(function () {
          state.superMsg = "Usuario " + u.full_name + (!u.is_active ? " reactivado." : " desactivado y sesiones revocadas.");
          return loadSuperadminData();
        })
        .then(renderCurrentTab)
        .catch(function (err) {
          state.superErr = err.message;
          renderCurrentTab();
        });
    },
    updateAdmin: function (payload) {
      state.superMsg = null;
      state.superErr = null;
      api
        .superadminUpdateUser(payload)
        .then(function () {
          state.superMsg = "Usuario actualizado correctamente.";
          return loadSuperadminData();
        })
        .then(renderCurrentTab)
        .catch(function (err) {
          state.superErr = err.message;
          renderCurrentTab();
        });
    },
    saveGeminiKey: function (key) {
      state.iaMsg = null;
      state.chatError = null;
      api
        .setGeminiKey(key)
        .then(function (r) {
          state.geminiConfigured = Boolean(r && r.configured);
          state.iaMsg = state.geminiConfigured ? "Clave Gemini almacenada de forma segura en servidor." : "Clave Gemini eliminada.";
          renderCurrentTab();
        })
        .catch(function (err) {
          state.chatError = err.message;
          renderCurrentTab();
        });
    },
    clearChat: function () {
      state.chatMessages = [];
      state.chatError = null;
      state.iaMsg = null;
      renderCurrentTab();
    },
    sendChatMessage: function (text) {
      var trimmed = String(text || "").trim();
      if (!trimmed || state.chatBusy || !state.profile) return;
      var priorHistory = state.chatMessages.slice(-8).map(function (m) {
        return { role: m.role, text: m.text };
      });
      state.chatMessages.push({ role: "user", text: trimmed });
      state.chatBusy = true;
      state.chatError = null;
      state.iaMsg = null;
      renderCurrentTab();

      api
        .askGeminiChat(trimmed, priorHistory)
        .then(function (r) {
          state.chatBusy = false;
          if (!r.configured) {
            state.chatError = "No hay una clave Gemini API configurada en el servidor (debe configurarla un Superadmin).";
          } else if (r.text) {
            state.chatMessages.push({ role: "model", text: r.text });
          } else {
            state.chatError = r.error || "No se obtuvo respuesta de Gemini.";
          }
          renderCurrentTab();
        })
        .catch(function (err) {
          state.chatBusy = false;
          state.chatError = err.message;
          renderCurrentTab();
        });
    }
  };

  function renderCurrentTab() {
    ui.renderNavbar(state, navigateTo, function () {
      ui.openLoginModal(onLoginSuccess);
    });

    if (state.activeTab === "comunidades") {
      ui.renderKanban(mainEl, state, "comunidad", handlers);
    } else if (state.activeTab === "familias") {
      ui.renderKanban(mainEl, state, "familia", handlers);
    } else if (state.activeTab === "bacheo") {
      ui.renderKanban(mainEl, state, "bacheo", handlers);
    } else if (state.activeTab === "gis") {
      ui.renderGisView(mainEl, state, handlers);
    } else if (state.activeTab === "calendario") {
      ui.renderCalendarView(mainEl, state, handlers);
    } else if (state.activeTab === "estructura") {
      ui.renderEstructuraView(mainEl, state, handlers);
    } else if (state.activeTab === "inventario") {
      ui.renderInventarioView(mainEl, state, handlers);
    } else if (state.activeTab === "reportes") {
      ui.renderReportsView(mainEl, state, handlers);
    } else if (state.activeTab === "ia") {
      ui.renderIaView(mainEl, state, handlers);
    } else if (state.activeTab === "superadmin") {
      if (!state.adminUsers.length && state.profile && state.profile.role === "superadmin") {
        loadSuperadminData().then(function () {
          ui.renderSuperadminView(mainEl, state, handlers);
        });
      } else {
        ui.renderSuperadminView(mainEl, state, handlers);
      }
    }
  }

  // Live 1-second timer update for Kanban cards
  setInterval(function () {
    if (state.activeTab !== "comunidades" && state.activeTab !== "familias" && state.activeTab !== "bacheo") return;
    var nowMs = Date.now();
    state.solicitudes.forEach(function (s) {
      var el = document.querySelector('[data-timer-id="' + s.id + '"]');
      if (el) el.textContent = utils.formatLiveTimer(s.received_at, s.delivered_at, nowMs);
    });
  }, 1000);

  // Check active 5-hour alarms in browser notifications (público + admin)
  setInterval(function () {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    var now = Date.now();
    state.calendarEvents.forEach(function (ev) {
      if (ev.sync_status === "cancelado") return;
      var diffH = (new Date(ev.start_at).getTime() - now) / 3600000;
      var key = "sni_alarm_" + ev.id + "_" + ev.start_at;
      if (diffH > 0 && diffH <= 5.05 && !window.SistemaNI.safeStorage.getItem(key)) {
        window.SistemaNI.safeStorage.setItem(key, "1");
        new Notification("Alarma 5h antes · " + ev.title, {
          body: ev.location_text + "\nInicio: " + utils.formatDateTime12h(ev.start_at, "full")
        });
      }
    });
  }, 60000);

  // Navbar colapsable con flecha izquierda arriba
  var navWrap = document.getElementById("navbar-wrap");
  var navCollapseBtn = document.getElementById("nav-collapse-btn");
  var navExpandFab = document.getElementById("nav-expand-fab");

  function setNavbarCollapsed(collapsed) {
    navWrap.classList.toggle("nav-collapsed", collapsed);
    navExpandFab.classList.toggle("hidden", !collapsed);
  }

  navCollapseBtn.addEventListener("click", function () { setNavbarCollapsed(true); });
  navExpandFab.addEventListener("click", function () { setNavbarCollapsed(false); });

  // Suscripción en tiempo real + refresco rápido en vivo (iPhone / Android / Desktop)
  api.subscribeLiveUpdates(function () {
    if (!document.getElementById("modal-root").innerHTML) {
      refreshAllData().catch(function () {});
    }
  });

  setInterval(function () {
    if (!document.getElementById("modal-root").innerHTML) {
      refreshAllData().catch(function () {});
    }
  }, 4000);

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && !document.getElementById("modal-root").innerHTML) {
      refreshAllData().catch(function () {});
    }
  });

  window.addEventListener("focus", function () {
    if (!document.getElementById("modal-root").innerHTML) {
      refreshAllData().catch(function () {});
    }
  });

  document.getElementById("logout-btn").addEventListener("click", function () {
    api.signOut().then(function () {
      state.profile = null;
      state.chatMessages = [];
      state.chatError = null;
      state.iaMsg = null;
      state.geminiConfigured = false;
      syncTabFromHash();
      refreshAllData();
    });
  });

  window.addEventListener("hashchange", function () {
    syncTabFromHash();
    renderCurrentTab();
  });

  // Evitar zoom accidental en iOS Safari fuera de los mapas GIS
  document.addEventListener("gesturestart", function (e) {
    if (!e.target || !e.target.closest || !e.target.closest(".leaflet-container")) {
      e.preventDefault();
    }
  });

  // Boot: carga vista pública inmediatamente, y restaura sesión si ya estaba autenticado
  api
    .getSession()
    .then(function (session) {
      if (!session) return null;
      return api.recordMyLogin().catch(function () { return null; });
    })
    .then(function (prof) {
      state.profile = prof;
      syncTabFromHash();
      showApp();
      return refreshAllData();
    })
    .catch(function () {
      state.profile = null;
      syncTabFromHash();
      showApp();
      return refreshAllData();
    });
})();
