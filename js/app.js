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
    var publicTabs = ["comunidades", "familias", "gis", "calendario", "estructura"];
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
    moveStatus: function (item, nextStatus) {
      if (!state.profile || item.status === nextStatus) return;
      state.kanbanError = null;
      if (nextStatus === "en_proceso" && (item.status === "recibida" || !item.scheduled_delivery_at)) {
        handlers.openMoveToProcess(item, false);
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
    if (state.activeTab !== "comunidades" && state.activeTab !== "familias") return;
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
          body: ev.location_text + "\nInicio: " + new Date(ev.start_at).toLocaleString("es-SV")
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

  // Refresco automático en vivo para vista pública y multi-usuario
  setInterval(function () {
    if (!document.getElementById("modal-root").innerHTML) {
      refreshAllData().catch(function () {});
    }
  }, 25000);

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
