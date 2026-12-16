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
    allAnexos: [],
    search: "",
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
    strategicMetrics: null,
    geminiConfigured: false,
    geminiText: null,
    geminiBusy: false,
    superMsg: null,
    superErr: null
  };

  var loadingEl = document.getElementById("loading-screen");
  var loginEl = document.getElementById("login-screen");
  var shellEl = document.getElementById("app-shell");
  var mainEl = document.getElementById("main-content");

  function showView(screen) {
    loadingEl.classList.toggle("hidden", screen !== "loading");
    loginEl.classList.toggle("hidden", screen !== "login");
    shellEl.classList.toggle("hidden", screen !== "app");
  }

  function syncTabFromHash() {
    var h = (window.location.hash || "").replace(/^#\/?/, "");
    var allowed = ["comunidades", "familias", "gis", "calendario", "reportes", "superadmin"];
    if (allowed.indexOf(h) !== -1) {
      if (h === "superadmin" && (!state.profile || state.profile.role !== "superadmin")) {
        state.activeTab = "comunidades";
        window.location.hash = "#comunidades";
      } else {
        state.activeTab = h;
      }
    } else {
      state.activeTab = "comunidades";
    }
  }

  function navigateTo(tab) {
    if (tab === "superadmin" && (!state.profile || state.profile.role !== "superadmin")) {
      tab = "comunidades";
    }
    state.activeTab = tab;
    window.location.hash = "#" + tab;
    renderCurrentTab();
  }

  function refreshAllData() {
    return Promise.all([
      api.fetchSolicitudes(),
      api.fetchColonias(),
      api.fetchCalendarEvents(),
      api.fetchAnexos()
    ]).then(function (res) {
      state.solicitudes = res[0];
      state.colonias = res[1];
      state.calendarEvents = res[2];
      state.allAnexos = res[3];
      if (!state.reportSolId && state.solicitudes.length) {
        state.reportSolId = state.solicitudes[0].id;
      }
      if (state.profile && state.profile.role === "superadmin" && state.activeTab === "superadmin") {
        return loadSuperadminData().then(renderCurrentTab);
      }
      renderCurrentTab();
    });
  }

  function loadSuperadminData() {
    if (!state.profile || state.profile.role !== "superadmin") return Promise.resolve();
    return Promise.all([
      api.superadminListUsers(),
      api.fetchAuditLogs(150),
      api.fetchStrategicMetrics(),
      api.getGeminiStatus()
    ])
      .then(function (res) {
        state.adminUsers = res[0];
        state.auditLogs = res[1];
        state.strategicMetrics = res[2];
        state.geminiConfigured = Boolean(res[3] && res[3].configured);
      })
      .catch(function (err) {
        state.superErr = err.message;
      });
  }

  var handlers = {
    setSearch: function (val) { state.search = val; renderCurrentTab(); },
    setSemFilter: function (val) { state.semFilter = val; renderCurrentTab(); },
    toggleSara: function () { state.onlySara = !state.onlySara; renderCurrentTab(); },
    openSolicitudModal: function (tipo, item) {
      ui.openSolicitudModal(state, tipo, item, refreshAllData);
    },
    openMoveToProcess: function (item) {
      ui.openMoveToProcessModal(item, state.profile.full_name, function (data) {
        return api
          .updateSolicitud(item.id, {
            status: "en_proceso",
            scheduled_delivery_at: data.scheduled_delivery_at,
            assigned_responsible: data.assigned_responsible,
            sara_zelaya_present: data.sara_zelaya_present,
            sara_zelaya_verified: true
          })
          .then(refreshAllData);
      });
    },
    moveStatus: function (item, nextStatus) {
      if (item.status === nextStatus) return;
      if (nextStatus === "en_proceso" && (!item.scheduled_delivery_at || !item.assigned_responsible)) {
        handlers.openMoveToProcess(item);
        return;
      }
      api.updateSolicitud(item.id, { status: nextStatus }).then(refreshAllData);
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
      state.superMsg = null;
      state.superErr = null;
      api
        .setGeminiKey(key)
        .then(function (r) {
          state.geminiConfigured = Boolean(r && r.configured);
          state.superMsg = state.geminiConfigured ? "Clave Gemini almacenada de forma segura en servidor." : "Clave Gemini eliminada.";
          renderCurrentTab();
        })
        .catch(function (err) {
          state.superErr = err.message;
          renderCurrentTab();
        });
    },
    runGemini: function () {
      state.geminiBusy = true;
      state.superErr = null;
      renderCurrentTab();
      api
        .runGeminiAdvisor()
        .then(function (r) {
          state.geminiBusy = false;
          if (!r.configured) {
            state.superErr = "Configura una clave Gemini API gratuita primero.";
          } else if (r.text) {
            state.geminiText = r.text;
          } else {
            state.superErr = r.error || "No se obtuvo respuesta de Gemini";
          }
          return loadSuperadminData();
        })
        .then(renderCurrentTab)
        .catch(function (err) {
          state.geminiBusy = false;
          state.superErr = err.message;
          renderCurrentTab();
        });
    }
  };

  function renderCurrentTab() {
    if (!state.profile) return;
    ui.renderNavbar(state, navigateTo);

    if (state.activeTab === "comunidades") {
      ui.renderKanban(mainEl, state, "comunidad", handlers);
    } else if (state.activeTab === "familias") {
      ui.renderKanban(mainEl, state, "familia", handlers);
    } else if (state.activeTab === "gis") {
      ui.renderGisView(mainEl, state, handlers);
    } else if (state.activeTab === "calendario") {
      ui.renderCalendarView(mainEl, state, handlers);
    } else if (state.activeTab === "reportes") {
      ui.renderReportsView(mainEl, state, handlers);
    } else if (state.activeTab === "superadmin") {
      if (!state.adminUsers.length && state.profile.role === "superadmin") {
        loadSuperadminData().then(function () {
          ui.renderSuperadminView(mainEl, state, handlers);
        });
      } else {
        ui.renderSuperadminView(mainEl, state, handlers);
      }
    }
  }

  // Live 1-second timer update for Kanban cards without re-rendering DOM
  setInterval(function () {
    if (!state.profile || (state.activeTab !== "comunidades" && state.activeTab !== "familias")) return;
    var nowMs = Date.now();
    state.solicitudes.forEach(function (s) {
      var el = document.querySelector('[data-timer-id="' + s.id + '"]');
      if (el) el.textContent = utils.formatLiveTimer(s.received_at, s.delivered_at, nowMs);
    });
  }, 1000);

  // Check active 5-hour delivery alarms in browser notifications
  setInterval(function () {
    if (!state.profile || typeof Notification === "undefined" || Notification.permission !== "granted") return;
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

  // Login form
  var duiField = document.getElementById("login-dui");
  duiField.addEventListener("input", function () {
    duiField.value = utils.formatDuiInput(duiField.value);
  });

  document.getElementById("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var errEl = document.getElementById("login-error");
    var btn = document.getElementById("login-submit");
    errEl.classList.add("hidden");
    btn.disabled = true;
    btn.textContent = "Verificando acceso...";

    api
      .signInWithDui(duiField.value, document.getElementById("login-password").value)
      .then(function (prof) {
        state.profile = prof;
        syncTabFromHash();
        showView("app");
        return refreshAllData();
      })
      .catch(function (err) {
        errEl.textContent = err.message || "Error al iniciar sesión";
        errEl.classList.remove("hidden");
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = "Ingresar al Sistema";
      });
  });

  document.getElementById("logout-btn").addEventListener("click", function () {
    api.signOut().then(function () {
      state.profile = null;
      showView("login");
    });
  });

  window.addEventListener("hashchange", function () {
    if (!state.profile) return;
    syncTabFromHash();
    renderCurrentTab();
  });

  // Boot sequence
  api
    .getSession()
    .then(function (session) {
      if (!session) {
        showView("login");
        return;
      }
      return api.recordMyLogin().then(function (prof) {
        state.profile = prof;
        syncTabFromHash();
        showView("app");
        return refreshAllData();
      });
    })
    .catch(function () {
      showView("login");
    });
})();
