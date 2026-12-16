window.SistemaNI = window.SistemaNI || {};

window.SistemaNI.ui = (function () {
  var utils = window.SistemaNI.utils;
  var api = window.SistemaNI.api;
  var gis = window.SistemaNI.gis;
  var cfg = window.SistemaNI.CONFIG;

  function renderNavbar(state, onNavigate) {
    var tabsEl = document.getElementById("nav-tabs");
    var nameEl = document.getElementById("nav-user-name");
    var metaEl = document.getElementById("nav-user-meta");
    if (!tabsEl || !state.profile) return;

    nameEl.textContent = state.profile.full_name;
    metaEl.textContent =
      (state.profile.role === "superadmin" ? "Superadmin" : "Administrador") +
      " · " +
      state.profile.dui_masked;

    var tabs = [
      { id: "comunidades", label: "Comunidades" },
      { id: "familias", label: "Familias" },
      { id: "gis", label: "Mapa GIS" },
      { id: "calendario", label: "Calendario" },
      { id: "reportes", label: "Reportes" }
    ];
    if (state.profile.role === "superadmin") {
      tabs.push({ id: "superadmin", label: "Panel Superadmin" });
    }

    tabsEl.innerHTML = tabs
      .map(function (t) {
        return (
          '<button type="button" data-tab="' +
          t.id +
          '" class="nav-tab ' +
          (state.activeTab === t.id ? "active" : "") +
          '">' +
          t.label +
          "</button>"
        );
      })
      .join("");

    tabsEl.querySelectorAll("[data-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        onNavigate(btn.getAttribute("data-tab"));
      });
    });
  }

  function renderKanban(container, state, tipo, handlers) {
    var scoped = state.solicitudes.filter(function (s) { return s.tipo === tipo; });
    var nowMs = Date.now();
    var q = (state.search || "").trim().toLowerCase();

    var filtered = scoped.filter(function (s) {
      if (state.onlySara && !s.sara_zelaya_present) return false;
      var sem = utils.getSemaphoreMeta(s.received_at, s.delivered_at, nowMs);
      if (state.semFilter !== "all" && sem.color !== state.semFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().indexOf(q) !== -1 ||
        s.code.toLowerCase().indexOf(q) !== -1 ||
        s.colonia_canton.toLowerCase().indexOf(q) !== -1 ||
        (s.assigned_responsible || "").toLowerCase().indexOf(q) !== -1
      );
    });

    var totalPeople = scoped.reduce(function (acc, s) { return acc + (s.benefited_people_count || 0); }, 0);
    var totalVotes = scoped.reduce(function (acc, s) { return acc + (s.adult_voters_count || 0); }, 0);
    var critical = scoped.filter(function (s) {
      return s.status !== "entregada" && utils.getSemaphoreMeta(s.received_at, s.delivered_at, nowMs).color === "rojo";
    }).length;
    var saraCount = scoped.filter(function (s) { return s.sara_zelaya_present; }).length;

    var cols = [
      { id: "recibida", title: "Recibida", sub: "Temporizador activo", badge: "badge-sky" },
      { id: "en_proceso", title: "En Proceso", sub: "Fecha y responsable asignados", badge: "badge-amarillo" },
      { id: "entregada", title: "Entregada", sub: "Cumplimiento verificado", badge: "badge-verde" }
    ];

    var html =
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      "    <div>" +
      '      <h1 style="font-size:22px;font-weight:800;">' +
      (tipo === "comunidad" ? "Gestión de Comunidades" : "Gestión de Familias") +
      "      </h1>" +
      '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">Flujo Kanban con semáforo de 30 días (Verde 0–10d · Amarillo 11–20d · Rojo 21–30+d)</p>' +
      "    </div>" +
      '    <button id="btn-new-sol" type="button" class="btn btn-primary">+ Nueva Solicitud (' +
      (tipo === "comunidad" ? "Comunidad" : "Familia") +
      ")</button>" +
      "  </div>" +
      '  <div class="kpi-grid">' +
      '    <div class="kpi-box"><div class="kpi-label">Total Solicitudes</div><div class="kpi-value">' + scoped.length + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">' + (tipo === "comunidad" ? "Personas Beneficiadas" : "Votos Proyectados") + '</div><div class="kpi-value" style="color:#0284c7;">' + (tipo === "comunidad" ? totalPeople : totalVotes) + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">Semáforo Rojo (+20d)</div><div class="kpi-value" style="color:#ef4444;">' + critical + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">Con Sara Zelaya</div><div class="kpi-value" style="color:#15803d;display:flex;align-items:center;gap:8px;"><span class="sara-dot"></span>' + saraCount + "</div></div>" +
      "  </div>" +
      '  <div class="filter-bar">' +
      '    <input id="kanban-search" type="text" class="input-glass" style="flex:1;min-width:210px;" placeholder="Buscar por código, colonia, título o responsable..." value="' + utils.escapeHtml(state.search || "") + '" />' +
      '    <div class="pill-group">' +
      ["all", "verde", "amarillo", "rojo"]
        .map(function (c) {
          return (
            '<button type="button" data-sem="' +
            c +
            '" class="pill-btn ' +
            (state.semFilter === c ? "active" : "") +
            '">' +
            (c === "all" ? "Todos" : c.charAt(0).toUpperCase() + c.slice(1)) +
            "</button>"
          );
        })
        .join("") +
      "    </div>" +
      '    <button id="btn-filter-sara" type="button" class="btn ' +
      (state.onlySara ? "btn-emerald" : "btn-soft") +
      '"><span class="sara-dot"></span>Solo Sara Zelaya</button>' +
      "  </div>" +
      "</div>";

    html += '<div class="kanban-grid">';
    cols.forEach(function (col) {
      var cards = filtered.filter(function (s) { return s.status === col.id; });
      html +=
        '<section class="glass kanban-col" data-drop-col="' +
        col.id +
        '">' +
        '  <div class="kanban-col-head">' +
        "    <div>" +
        '      <div style="font-size:14px;font-weight:800;">' + col.title + "</div>" +
        '      <div style="font-size:11px;color:#64748b;font-weight:600;">' + col.sub + "</div>" +
        "    </div>" +
        '    <span class="badge ' + col.badge + '">' + cards.length + "</span>" +
        "  </div>";

      if (!cards.length) {
        html +=
          '<div style="border:1px dashed #cbd5e1;border-radius:16px;padding:34px 12px;text-align:center;font-size:12px;font-weight:700;color:#94a3b8;">Sin solicitudes en ' +
          col.title +
          "</div>";
      } else {
        cards.forEach(function (item) {
          var sem = utils.getSemaphoreMeta(item.received_at, item.delivered_at, nowMs);
          var timer = utils.formatLiveTimer(item.received_at, item.delivered_at, nowMs);
          html +=
            '<article draggable="true" data-card-id="' +
            item.id +
            '" class="glass-strong kanban-card ' +
            sem.ringClass +
            '">' +
            '  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
            '    <span class="badge" style="background:rgba(15,23,42,0.06);color:#334155;">' + utils.escapeHtml(item.code) + "</span>" +
            '    <span class="badge ' + sem.badgeClass + '">' + utils.escapeHtml(sem.label) + "</span>" +
            "  </div>" +
            '  <h3 style="font-size:14px;font-weight:800;margin-top:8px;">' + utils.escapeHtml(item.title) + "</h3>" +
            '  <p style="font-size:12px;font-weight:600;color:#64748b;margin-top:3px;">📍 ' + utils.escapeHtml(item.colonia_canton) + " · " + item.radius_meters + "m</p>" +
            '  <p style="margin-top:8px;background:rgba(255,255,255,0.8);border-radius:12px;padding:7px 10px;font-size:11.5px;font-weight:600;color:#334155;">' +
            utils.escapeHtml(utils.formatMaterials(item)) +
            "  </p>" +
            '  <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;">' +
            (item.sara_zelaya_present ? '<span class="badge badge-sara"><span class="sara-dot"></span>Sara Zelaya</span>' : "") +
            (item.tipo === "comunidad"
              ? '<span class="badge badge-sky">👥 ' + item.benefited_people_count + " pers.</span>"
              : '<span class="badge badge-indigo">🗳️ ' + item.adult_voters_count + " votos</span>") +
            (item.is_voting_center ? '<span class="badge badge-dark">Centro Votación</span>' : "") +
            (item.overlap_detected ? '<span class="badge badge-amarillo">Solapado</span>' : "") +
            (item.concentration_alert ? '<span class="badge badge-rojo">Concentración</span>' : "") +
            "  </div>" +
            '  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:8px;border-top:1px solid rgba(148,163,184,0.25);font-size:11px;font-weight:700;color:#475569;">' +
            '    <span>⏱ <span data-timer-id="' + item.id + '">' + timer + "</span></span>" +
            (item.scheduled_delivery_at
              ? '<span style="color:#0284c7;">📅 ' + new Date(item.scheduled_delivery_at).toLocaleDateString("es-SV") + "</span>"
              : "") +
            "  </div>" +
            (col.id === "recibida"
              ? '<button type="button" data-move-process="' + item.id + '" class="btn btn-amber-soft" style="width:100%;margin-top:8px;padding:7px;">Pasar a En Proceso →</button>'
              : col.id === "en_proceso"
                ? '<button type="button" data-move-done="' + item.id + '" class="btn btn-emerald-soft" style="width:100%;margin-top:8px;padding:7px;">Marcar Entregada →</button>'
                : "") +
            "</article>";
        });
      }
      html += "</section>";
    });
    html += "</div>";

    container.innerHTML = html;

    document.getElementById("btn-new-sol").addEventListener("click", function () {
      handlers.openSolicitudModal(tipo, null);
    });

    var searchInput = document.getElementById("kanban-search");
    searchInput.addEventListener("input", function () {
      var pos = searchInput.selectionStart;
      handlers.setSearch(searchInput.value);
      var restored = document.getElementById("kanban-search");
      if (restored) {
        restored.focus();
        try { restored.setSelectionRange(pos, pos); } catch (e) {}
      }
    });

    container.querySelectorAll("[data-sem]").forEach(function (b) {
      b.addEventListener("click", function () { handlers.setSemFilter(b.getAttribute("data-sem")); });
    });

    document.getElementById("btn-filter-sara").addEventListener("click", handlers.toggleSara);

    var draggedId = null;
    container.querySelectorAll("[data-card-id]").forEach(function (card) {
      var id = card.getAttribute("data-card-id");
      card.addEventListener("dragstart", function () { draggedId = id; });
      card.addEventListener("click", function (e) {
        if (e.target.closest("[data-move-process]") || e.target.closest("[data-move-done]")) return;
        var found = state.solicitudes.find(function (x) { return x.id === id; });
        if (found) handlers.openSolicitudModal(found.tipo, found);
      });
    });

    container.querySelectorAll("[data-drop-col]").forEach(function (colEl) {
      colEl.addEventListener("dragover", function (e) { e.preventDefault(); });
      colEl.addEventListener("drop", function () {
        if (!draggedId) return;
        var nextStatus = colEl.getAttribute("data-drop-col");
        var found = state.solicitudes.find(function (x) { return x.id === draggedId; });
        draggedId = null;
        if (found) handlers.moveStatus(found, nextStatus);
      });
    });

    container.querySelectorAll("[data-move-process]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var found = state.solicitudes.find(function (x) { return x.id === btn.getAttribute("data-move-process"); });
        if (found) handlers.openMoveToProcess(found);
      });
    });

    container.querySelectorAll("[data-move-done]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var found = state.solicitudes.find(function (x) { return x.id === btn.getAttribute("data-move-done"); });
        if (found) handlers.moveStatus(found, "entregada");
      });
    });
  }

  function renderGisView(container, state, handlers) {
    var visible = state.solicitudes.filter(function (s) {
      if (state.gisTipo !== "all" && s.tipo !== state.gisTipo) return false;
      if (state.gisOverlaps && !s.overlap_detected) return false;
      if (state.gisSara && !s.sara_zelaya_present) return false;
      return true;
    });

    var cutoff = Date.now() - 30 * 86400000;
    var countsMap = {};
    state.solicitudes.forEach(function (s) {
      if (new Date(s.received_at).getTime() >= cutoff) {
        countsMap[s.colonia_canton] = (countsMap[s.colonia_canton] || 0) + 1;
      }
    });
    var coloniasCounts = Object.keys(countsMap)
      .map(function (k) { return [k, countsMap[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; });
    var overCount = coloniasCounts.filter(function (x) { return x[1] >= 5; }).length;
    var overlapCount = state.solicitudes.filter(function (s) { return s.overlap_detected; }).length;

    container.innerHTML =
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      "    <div>" +
      '      <h1 style="font-size:22px;font-weight:800;">Inteligencia Geoespacial GIS · Santiago de María</h1>' +
      '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">Radios de alcance medibles, solapamiento espacial y monitoreo de concentración por colonia</p>' +
      "    </div>" +
      '    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
      '      <div class="pill-group">' +
      ["all", "comunidad", "familia"]
        .map(function (t) {
          return (
            '<button type="button" data-gis-tipo="' + t + '" class="pill-btn ' + (state.gisTipo === t ? "active" : "") + '">' +
            (t === "all" ? "Todas" : t === "comunidad" ? "Comunidades" : "Familias") +
            "</button>"
          );
        })
        .join("") +
      "      </div>" +
      '      <button id="gis-btn-overlap" type="button" class="btn ' + (state.gisOverlaps ? "btn-amber-soft" : "btn-soft") + '">Solapamientos (' + overlapCount + ")</button>" +
      '      <button id="gis-btn-sara" type="button" class="btn ' + (state.gisSara ? "btn-emerald" : "btn-soft") + '"><span class="sara-dot"></span>Sara Zelaya</button>' +
      "    </div>" +
      "  </div>" +
      '  <div style="display:grid;grid-template-columns:2fr 1fr;gap:16px;margin-top:18px;" class="gis-layout">' +
      '    <div id="gis-overview-map" class="map-box map-box-lg"></div>' +
      '    <div style="display:flex;flex-direction:column;gap:14px;">' +
      '      <div class="sub-card">' +
      '        <h2 class="field-label">Concentración Últimos 30 Días</h2>' +
      (overCount > 0 ? '<div class="alert alert-danger" style="margin:8px 0;padding:8px 10px;">' + overCount + " sector(es) superan el umbral de 5 entregas/mes.</div>" : "") +
      '        <div style="max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin-top:8px;">' +
      (coloniasCounts.length === 0
        ? '<p style="font-size:12px;color:#64748b;">Sin intervenciones registradas en 30 días.</p>'
        : coloniasCounts
            .map(function (pair) {
              var pct = Math.min(100, (pair[1] / 5) * 100);
              var over = pair[1] >= 5;
              return (
                "<div>" +
                '  <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:700;margin-bottom:3px;">' +
                "    <span>" + utils.escapeHtml(pair[0]) + "</span>" +
                '    <span style="color:' + (over ? "#ef4444" : "#0284c7") + ';">' + pair[1] + " / 5 mes</span>" +
                "  </div>" +
                '  <div class="progress-track"><div class="progress-fill ' + (over ? "over" : "") + '" style="width:' + pct + '%;"></div></div>' +
                "</div>"
              );
            })
            .join("")) +
      "        </div>" +
      "      </div>" +
      '      <div class="sub-card">' +
      '        <h2 class="field-label">Leyenda Visual</h2>' +
      '        <div style="display:flex;flex-direction:column;gap:6px;font-size:12px;font-weight:600;color:#475569;margin-top:6px;">' +
      '          <div><span style="display:inline-block;width:10px;height:10px;border-radius:999px;background:#10b981;margin-right:6px;"></span>Verde: 0–10 días</div>' +
      '          <div><span style="display:inline-block;width:10px;height:10px;border-radius:999px;background:#f59e0b;margin-right:6px;"></span>Amarillo: 11–20 días</div>' +
      '          <div><span style="display:inline-block;width:10px;height:10px;border-radius:999px;background:#ef4444;margin-right:6px;"></span>Rojo: 21–30+ días</div>' +
      '          <div><span class="sara-dot" style="margin-right:6px;"></span>Punto verde superior: Sara Zelaya</div>' +
      "        </div>" +
      "      </div>" +
      "    </div>" +
      "  </div>" +
      "</div>";

    if (window.innerWidth <= 960) {
      var gl = container.querySelector(".gis-layout");
      if (gl) gl.style.gridTemplateColumns = "1fr";
    }

    container.querySelectorAll("[data-gis-tipo]").forEach(function (b) {
      b.addEventListener("click", function () { handlers.setGisFilter("gisTipo", b.getAttribute("data-gis-tipo")); });
    });
    document.getElementById("gis-btn-overlap").addEventListener("click", function () { handlers.toggleGisFilter("gisOverlaps"); });
    document.getElementById("gis-btn-sara").addEventListener("click", function () { handlers.toggleGisFilter("gisSara"); });

    gis.renderOverview("gis-overview-map", visible, function (sol) {
      handlers.openSolicitudModal(sol.tipo, sol);
    });
  }

  function renderCalendarView(container, state, handlers) {
    var events = state.calOnlySara
      ? state.calendarEvents.filter(function (e) { return e.sara_zelaya_present; })
      : state.calendarEvents;

    var notifSupported = typeof Notification !== "undefined";
    var notifNeedPerm = notifSupported && Notification.permission !== "granted";

    container.innerHTML =
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      "    <div>" +
      '      <h1 style="font-size:22px;font-weight:800;">Agenda y Sincronización Móvil (iOS / Android)</h1>' +
      '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">Alarma crítica programada 5 horas antes y marca visual de Sara Zelaya</p>' +
      "    </div>" +
      '    <div style="display:flex;flex-wrap:wrap;gap:8px;">' +
      (notifNeedPerm ? '<button id="btn-enable-notif" type="button" class="btn btn-amber-soft">🔔 Activar Alertas en Navegador</button>' : "") +
      '      <button id="btn-cal-sara" type="button" class="btn ' + (state.calOnlySara ? "btn-emerald" : "btn-soft") + '"><span class="sara-dot"></span>Solo Sara Zelaya</button>' +
      '      <button id="btn-export-all-ics" type="button" class="btn btn-primary" ' + (events.length === 0 ? "disabled" : "") + ">⬇ Exportar Todos (.ics iOS/Android)</button>" +
      "    </div>" +
      "  </div>" +
      '  <div style="display:flex;flex-direction:column;gap:12px;margin-top:18px;">' +
      (events.length === 0
        ? '<div class="sub-card" style="text-align:center;padding:34px;color:#64748b;font-weight:700;">No hay entregas programadas aún. Mueve una solicitud a "En Proceso" para crear su evento automáticamente.</div>'
        : events
            .map(function (ev) {
              return (
                '<div class="glass-strong ' + (ev.sara_zelaya_present ? "sem-verde" : "") + '" style="padding:18px;border-radius:20px;border-left:5px solid ' + (ev.sara_zelaya_present ? "#22c55e" : "#0284c7") + ';display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:center;">' +
                '  <div style="flex:1;min-width:250px;">' +
                '    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">' +
                (ev.sara_zelaya_present ? '<span class="badge badge-sara"><span class="sara-dot"></span>Sara Zelaya</span>' : "") +
                '      <span class="badge badge-amarillo">⏰ Alarma 5h antes</span>' +
                '      <span class="badge badge-sky">' + utils.escapeHtml(ev.sync_status.toUpperCase()) + "</span>" +
                "    </div>" +
                '    <h3 style="font-size:15px;font-weight:800;">' + utils.escapeHtml(ev.title) + "</h3>" +
                '    <p style="font-size:12px;font-weight:700;color:#475569;margin-top:3px;">' + new Date(ev.start_at).toLocaleString("es-SV", { dateStyle: "full", timeStyle: "short" }) + "</p>" +
                '    <p style="font-size:12px;color:#64748b;margin-top:2px;">📍 ' + utils.escapeHtml(ev.location_text) + "</p>" +
                '    <pre style="white-space:pre-wrap;font-family:inherit;font-size:11.5px;background:rgba(255,255,255,0.75);padding:10px;border-radius:12px;margin-top:8px;color:#334155;">' + utils.escapeHtml(ev.description) + "</pre>" +
                "  </div>" +
                '  <div style="display:flex;flex-direction:column;gap:8px;min-width:200px;">' +
                '    <a href="' + utils.buildGoogleCalendarUrl(ev) + '" target="_blank" rel="noreferrer" data-gcal-id="' + ev.id + '" class="btn btn-sky">Google Calendar ↗</a>' +
                '    <button type="button" data-ics-id="' + ev.id + '" class="btn btn-primary">Apple / Móvil (.ics)</button>' +
                '    <button type="button" data-confirm-sync="' + ev.id + '" class="btn btn-emerald-soft">✓ Confirmar Sincronizado</button>' +
                "  </div>" +
                "</div>"
              );
            })
            .join("")) +
      "  </div>" +
      "</div>";

    var notifBtn = document.getElementById("btn-enable-notif");
    if (notifBtn) {
      notifBtn.addEventListener("click", function () {
        Notification.requestPermission().then(function () { handlers.rerender(); });
      });
    }
    document.getElementById("btn-cal-sara").addEventListener("click", handlers.toggleCalSara);
    document.getElementById("btn-export-all-ics").addEventListener("click", function () {
      utils.downloadIcs(events, "agenda-santiago-de-maria.ics");
    });

    container.querySelectorAll("[data-gcal-id]").forEach(function (el) {
      el.addEventListener("click", function () {
        api.updateCalendarSyncStatus(el.getAttribute("data-gcal-id"), "sincronizado").then(handlers.refresh);
      });
    });
    container.querySelectorAll("[data-ics-id]").forEach(function (el) {
      el.addEventListener("click", function () {
        var ev = state.calendarEvents.find(function (x) { return x.id === el.getAttribute("data-ics-id"); });
        if (!ev) return;
        utils.downloadIcs([ev], "entrega-" + ev.id.slice(0, 8) + ".ics");
        api.updateCalendarSyncStatus(ev.id, "sincronizado").then(handlers.refresh);
      });
    });
    container.querySelectorAll("[data-confirm-sync]").forEach(function (el) {
      el.addEventListener("click", function () {
        api.updateCalendarSyncStatus(el.getAttribute("data-confirm-sync"), "confirmado").then(handlers.refresh);
      });
    });
  }

  function renderReportsView(container, state, handlers) {
    var days = state.reportDays || 7;
    var cutoff = Date.now() - days * 86400000;
    var periodItems = state.solicitudes.filter(function (s) {
      return new Date(s.received_at).getTime() >= cutoff;
    });

    var totals = periodItems.reduce(
      function (acc, s) {
        acc.benefited += s.benefited_people_count || 0;
        acc.votes += s.adult_voters_count || 0;
        acc.cemento += s.mat_cemento || 0;
        acc.laminas += s.mat_laminas || 0;
        acc.luminarias += s.mat_luminarias || 0;
        if (s.status === "entregada") acc.delivered += 1;
        return acc;
      },
      { benefited: 0, votes: 0, cemento: 0, laminas: 0, luminarias: 0, delivered: 0 }
    );

    var selected = state.solicitudes.find(function (s) { return s.id === state.reportSolId; }) || state.solicitudes[0] || null;
    var selectedAnexos = selected
      ? state.allAnexos.filter(function (a) { return a.solicitud_id === selected.id; })
      : [];

    container.innerHTML =
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      "    <div>" +
      '      <h1 style="font-size:22px;font-weight:800;">Reportes Semanales y Fichas con Anexos</h1>' +
      '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">Consolidado operativo de Santiago de María con fotografías Antes / Después optimizadas</p>' +
      "    </div>" +
      '    <div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;">' +
      '      <div class="pill-group">' +
      [7, 30, 90]
        .map(function (d) {
          return (
            '<button type="button" data-rep-days="' + d + '" class="pill-btn ' + (days === d ? "active" : "") + '">' +
            (d === 7 ? "Semanal (7d)" : d + " días") +
            "</button>"
          );
        })
        .join("") +
      "      </div>" +
      '      <button id="btn-export-csv" type="button" class="btn btn-sky">⬇ CSV</button>' +
      '      <button id="btn-print-rep" type="button" class="btn btn-primary">🖨 Imprimir / PDF</button>' +
      "    </div>" +
      "  </div>" +
      '  <div class="kpi-grid">' +
      '    <div class="kpi-box"><div class="kpi-label">Solicitudes (' + days + 'd)</div><div class="kpi-value">' + periodItems.length + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">Entregadas</div><div class="kpi-value" style="color:#10b981;">' + totals.delivered + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">Beneficiados</div><div class="kpi-value" style="color:#0284c7;">' + totals.benefited + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">Votos Familiares</div><div class="kpi-value" style="color:#4f46e5;">' + totals.votes + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">Cemento / Láminas</div><div class="kpi-value">' + totals.cemento + " / " + totals.laminas + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">Luminarias</div><div class="kpi-value" style="color:#d97706;">' + totals.luminarias + "</div></div>" +
      "  </div>" +
      "</div>" +
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      '    <h2 style="font-size:17px;font-weight:800;">Reporte Individual por Solicitud</h2>' +
      '    <select id="rep-sol-select" class="input-glass no-print" style="max-width:360px;">' +
      state.solicitudes
        .map(function (s) {
          return (
            '<option value="' + s.id + '" ' + (selected && selected.id === s.id ? "selected" : "") + ">" +
            utils.escapeHtml(s.code + " · " + s.title + " (" + s.colonia_canton + ")") +
            "</option>"
          );
        })
        .join("") +
      "    </select>" +
      "  </div>" +
      (!selected
        ? '<p style="margin-top:14px;font-size:12px;color:#64748b;">No hay solicitudes registradas todavía.</p>'
        : '<div class="sub-card" style="margin-top:16px;">' +
          '  <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;padding-bottom:12px;border-bottom:1px solid rgba(148,163,184,0.25);">' +
          "    <div>" +
          '      <span class="badge badge-dark">' + utils.escapeHtml(selected.code) + "</span> " +
          '      <span class="badge badge-sky">' + utils.escapeHtml(selected.tipo.toUpperCase()) + "</span> " +
          (selected.sara_zelaya_present ? '<span class="badge badge-sara"><span class="sara-dot"></span>Sara Zelaya</span>' : "") +
          '      <h3 style="font-size:18px;font-weight:800;margin-top:6px;">' + utils.escapeHtml(selected.title) + "</h3>" +
          "    </div>" +
          '    <div style="text-align:right;font-size:12px;font-weight:700;color:#475569;">' +
          "      <div>" + utils.escapeHtml(selected.colonia_canton) + "</div>" +
          "      <div>Estado: " + utils.escapeHtml(selected.status.replace("_", " ").toUpperCase()) + "</div>" +
          "    </div>" +
          "  </div>" +
          '  <div class="grid-3" style="margin-top:14px;">' +
          '    <div><div class="field-label">Materiales</div><div style="font-size:12.5px;font-weight:700;">' + utils.escapeHtml(utils.formatMaterials(selected)) + "</div></div>" +
          '    <div><div class="field-label">Impacto</div><div style="font-size:12.5px;font-weight:700;">' +
          (selected.tipo === "comunidad"
            ? selected.benefited_people_count + " personas beneficiadas"
            : selected.adult_voters_count + " votos proyectados (" + selected.family_members_total + " miembros)") +
          "</div></div>" +
          '    <div><div class="field-label">Responsable / Fecha</div><div style="font-size:12.5px;font-weight:700;">' +
          utils.escapeHtml(selected.assigned_responsible || "Sin asignar") +
          (selected.scheduled_delivery_at ? " · " + new Date(selected.scheduled_delivery_at).toLocaleDateString("es-SV") : "") +
          "</div></div>" +
          "  </div>" +
          '  <div style="margin-top:16px;">' +
          '    <div class="field-label">Evidencia Fotográfica (Antes / Después)</div>' +
          (selectedAnexos.length === 0
            ? '<p style="font-size:12px;color:#64748b;">Sin anexos fotográficos cargados para esta solicitud.</p>'
            : '<div class="grid-3">' +
              selectedAnexos
                .map(function (ax) {
                  return (
                    '<div style="border-radius:14px;overflow:hidden;background:#ffffff;border:1px solid #e2e8f0;">' +
                    (ax.signedUrl ? '<img src="' + ax.signedUrl + '" alt="' + ax.phase + '" style="width:100%;height:170px;object-fit:cover;display:block;" />' : "") +
                    '  <div style="display:flex;justify-content:space-between;padding:8px 10px;font-size:11px;font-weight:800;">' +
                    '    <span style="text-transform:uppercase;">' + utils.escapeHtml(ax.phase) + "</span>" +
                    '    <span style="color:#94a3b8;">' + Math.round(ax.size_bytes / 1024) + " KB</span>" +
                    "  </div>" +
                    "</div>"
                  );
                })
                .join("") +
              "</div>") +
          "  </div>" +
          "</div>") +
      "</div>";

    container.querySelectorAll("[data-rep-days]").forEach(function (b) {
      b.addEventListener("click", function () { handlers.setReportDays(Number(b.getAttribute("data-rep-days"))); });
    });
    var sel = document.getElementById("rep-sol-select");
    if (sel) sel.addEventListener("change", function () { handlers.setReportSolId(sel.value); });
    document.getElementById("btn-print-rep").addEventListener("click", function () { window.print(); });
    document.getElementById("btn-export-csv").addEventListener("click", function () {
      var headers = ["Código", "Tipo", "Estado", "Título", "Colonia/Cantón", "Materiales", "Beneficiados", "Votos", "Sara Zelaya", "Semáforo", "Recibida", "Entregada"];
      var rows = periodItems.map(function (s) {
        var sem = utils.getSemaphoreMeta(s.received_at, s.delivered_at);
        return [
          s.code, s.tipo, s.status,
          '"' + s.title.replace(/"/g, '""') + '"',
          '"' + s.colonia_canton.replace(/"/g, '""') + '"',
          '"' + utils.formatMaterials(s).replace(/"/g, '""') + '"',
          s.benefited_people_count, s.adult_voters_count,
          s.sara_zelaya_present ? "Sí" : "No",
          sem.color, s.received_at, s.delivered_at || ""
        ].join(",");
      });
      var csv = "\uFEFF" + [headers.join(",")].concat(rows).join("\n");
      var blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "reporte-" + days + "d-santiago-de-maria.csv";
      a.click();
      URL.revokeObjectURL(url);
      api.logCustomAudit("EXPORT_CSV_REPORT", "report", days + "d", "Exportó reporte CSV (" + days + " días, " + periodItems.length + " registros)", { count: periodItems.length });
    });
  }

  function renderSuperadminView(container, state, handlers) {
    if (!state.profile || state.profile.role !== "superadmin") {
      container.innerHTML = '<div class="glass panel alert alert-danger">Acceso restringido exclusivamente a Superadmin.</div>';
      return;
    }

    var sub = state.superSubTab || "users";
    var users = state.adminUsers || [];
    var logs = state.auditLogs || [];
    var metrics = state.strategicMetrics;

    var html =
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      "    <div>" +
      '      <h1 style="font-size:22px;font-weight:800;">Centro de Control Superadmin</h1>' +
      '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">Administradores ilimitados, auditoría inmutable e inteligencia estratégica territorial</p>' +
      "    </div>" +
      '    <div class="pill-group">' +
      '      <button type="button" data-super-tab="users" class="pill-btn ' + (sub === "users" ? "active" : "") + '">Administradores (' + users.length + ")</button>" +
      '      <button type="button" data-super-tab="audit" class="pill-btn ' + (sub === "audit" ? "active" : "") + '">Auditoría (' + logs.length + ")</button>" +
      '      <button type="button" data-super-tab="ia" class="pill-btn ' + (sub === "ia" ? "active" : "") + '">✨ IA Estratégica</button>' +
      "    </div>" +
      "  </div>" +
      (state.superMsg ? '<div class="alert alert-success" style="margin-top:12px;">' + utils.escapeHtml(state.superMsg) + "</div>" : "") +
      (state.superErr ? '<div class="alert alert-danger" style="margin-top:12px;">' + utils.escapeHtml(state.superErr) + "</div>" : "") +
      "</div>";

    if (sub === "users") {
      html +=
        '<div style="display:grid;grid-template-columns:1fr 2fr;gap:16px;" class="super-users-grid">' +
        '  <form id="form-create-admin" class="glass panel" style="display:flex;flex-direction:column;gap:12px;">' +
        '    <h2 class="field-label" style="font-size:13px;">+ Nuevo Administrador / Superadmin</h2>' +
        '    <div><label class="field-label">DUI (9 dígitos) *</label><input id="new-adm-dui" type="text" required placeholder="00000000-0" class="input-glass" /></div>' +
        '    <div><label class="field-label">Nombre Completo *</label><input id="new-adm-name" type="text" required placeholder="Nombre completo" class="input-glass" /></div>' +
        '    <div class="grid-2">' +
        '      <div><label class="field-label">Rol *</label><select id="new-adm-role" class="input-glass"><option value="admin">Administrador</option><option value="superadmin">Superadmin</option></select></div>' +
        '      <div><label class="field-label">Teléfono</label><input id="new-adm-phone" type="text" placeholder="7000-0000" class="input-glass" /></div>' +
        "    </div>" +
        '    <div><label class="field-label">Contraseña Inicial (min 8) *</label><input id="new-adm-pass" type="password" required minlength="8" placeholder="••••••••" class="input-glass" /></div>' +
        '    <button type="submit" class="btn btn-primary" style="width:100%;">Crear Cuenta</button>' +
        "  </form>" +
        '  <div class="glass panel">' +
        '    <h2 class="field-label" style="font-size:13px;margin-bottom:12px;">Cuentas Registradas (Sin Límite Fijo)</h2>' +
        '    <div style="display:flex;flex-direction:column;gap:10px;">' +
        users
          .map(function (u) {
            return (
              '<div class="sub-card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">' +
              "  <div>" +
              '    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '      <span style="font-size:14px;font-weight:800;">' + utils.escapeHtml(u.full_name) + "</span>" +
              '      <span class="badge ' + (u.role === "superadmin" ? "badge-dark" : "badge-sky") + '">' + utils.escapeHtml(u.role.toUpperCase()) + "</span>" +
              '      <span class="badge ' + (u.is_active ? "badge-verde" : "badge-rojo") + '">' + (u.is_active ? "Activo" : "Desactivado") + "</span>" +
              "    </div>" +
              '    <p style="font-size:11.5px;color:#64748b;font-weight:600;margin-top:4px;">DUI: ' + utils.escapeHtml(u.dui_masked) + (u.phone ? " · Tel: " + utils.escapeHtml(u.phone) : "") + " · Último acceso: " + (u.last_login_at ? new Date(u.last_login_at).toLocaleString("es-SV") : "Nunca") + "</p>" +
              "  </div>" +
              '  <div style="display:flex;gap:8px;">' +
              '    <button type="button" data-edit-user="' + u.id + '" class="btn btn-soft">Editar</button>' +
              (u.id !== state.profile.id
                ? '<button type="button" data-toggle-user="' + u.id + '" class="btn ' + (u.is_active ? "btn-danger-soft" : "btn-emerald-soft") + '">' + (u.is_active ? "Desactivar" : "Reactivar") + "</button>"
                : "") +
              "  </div>" +
              "</div>"
            );
          })
          .join("") +
        "    </div>" +
        '    <div id="edit-user-box"></div>' +
        "  </div>" +
        "</div>";
    } else if (sub === "audit") {
      html +=
        '<div class="glass panel">' +
        '  <h2 class="field-label" style="font-size:13px;margin-bottom:12px;">Registro Inmutable de Auditoría (Quién · Cuándo · Qué)</h2>' +
        '  <div class="table-wrap" style="max-height:540px;overflow:auto;">' +
        "    <table>" +
        "      <thead><tr><th>Cuándo</th><th>Quién</th><th>Acción</th><th>Detalle</th></tr></thead>" +
        "      <tbody>" +
        logs
          .map(function (log) {
            return (
              "<tr>" +
              '<td style="white-space:nowrap;color:#64748b;font-weight:600;">' + new Date(log.created_at).toLocaleString("es-SV") + "</td>" +
              '<td style="font-weight:700;">' + utils.escapeHtml(log.actor_name || "Sistema") + ' <span style="color:#94a3b8;font-weight:600;">(' + utils.escapeHtml(log.actor_dui_masked || "---") + ")</span></td>" +
              '<td><span class="badge" style="background:rgba(15,23,42,0.06);color:#334155;">' + utils.escapeHtml(log.action) + "</span></td>" +
              "<td>" + utils.escapeHtml(log.summary) + "</td>" +
              "</tr>"
            );
          })
          .join("") +
        "      </tbody>" +
        "    </table>" +
        "  </div>" +
        "</div>";
    } else if (sub === "ia") {
      var sectors = (metrics && metrics.sectors) || [];
      html +=
        '<div class="glass panel">' +
        '  <div class="section-header">' +
        "    <div>" +
        '      <h2 style="font-size:18px;font-weight:800;">Motor de Recomendación Estratégica (PostGIS + Gemini)</h2>' +
        '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">Evalúa cobertura territorial, centros de votación rezagados y sobreconcentración mensual</p>' +
        "    </div>" +
        '    <button id="btn-run-gemini" type="button" class="btn btn-emerald" ' + (state.geminiBusy ? "disabled" : "") + ">" +
        (state.geminiBusy ? "Consultando Gemini..." : "✨ Generar Diagnóstico con Gemini") +
        "</button>" +
        "  </div>" +
        (state.geminiText
          ? '<div class="alert alert-success" style="margin-top:14px;white-space:pre-wrap;font-size:12.5px;">' + utils.escapeHtml(state.geminiText) + "</div>"
          : "") +
        '  <form id="form-gemini-key" class="sub-card" style="margin-top:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">' +
        '    <span style="font-size:12px;font-weight:700;">Estado Gemini API: ' + (state.geminiConfigured ? "✅ Configurada en servidor (segura)" : "Sin clave") + "</span>" +
        '    <input id="input-gemini-key" type="password" class="input-glass" style="flex:1;min-width:200px;" placeholder="Actualizar GEMINI_API_KEY (opcional)..." />' +
        '    <button type="submit" class="btn btn-primary">Guardar Clave</button>' +
        "  </form>" +
        "</div>" +
        '<div class="glass panel">' +
        '  <h3 class="field-label" style="font-size:13px;margin-bottom:12px;">Ranking Estratégico por Sector (Santiago de María)</h3>' +
        '  <div class="table-wrap">' +
        "    <table>" +
        "      <thead><tr><th>Sector / Colonia</th><th>Puntaje IA</th><th>Entregas 30d</th><th>Días sin visita</th><th>Centro Votación</th><th>Recomendación</th></tr></thead>" +
        "      <tbody>" +
        sectors
          .map(function (sec) {
            var over = sec.last_30d_count >= 5;
            var high = sec.priority_score >= 45 && !over;
            return (
              "<tr>" +
              '<td style="font-weight:800;">' + utils.escapeHtml(sec.name) + ' <span style="font-size:10px;color:#94a3b8;text-transform:uppercase;">' + utils.escapeHtml(sec.sector_type) + "</span></td>" +
              '<td style="font-weight:800;color:#0284c7;">' + sec.priority_score + "</td>" +
              '<td style="font-weight:800;color:' + (over ? "#ef4444" : "#334155") + ';">' + sec.last_30d_count + "</td>" +
              "<td>" + sec.days_since_last + " d</td>" +
              "<td>" + utils.escapeHtml(sec.has_voting_center ? sec.voting_center_name || "Sí" : "—") + "</td>" +
              "<td>" +
              (over
                ? '<span class="badge badge-rojo">Concentración Alta · Equilibrar</span>'
                : high
                  ? '<span class="badge badge-verde">Prioritario · Expandir Cobertura</span>'
                  : '<span class="badge badge-sky">Cobertura Estable</span>') +
              "</td>" +
              "</tr>"
            );
          })
          .join("") +
        "      </tbody>" +
        "    </table>" +
        "  </div>" +
        "</div>";
    }

    container.innerHTML = html;

    if (window.innerWidth <= 960) {
      var sug = container.querySelector(".super-users-grid");
      if (sug) sug.style.gridTemplateColumns = "1fr";
    }

    container.querySelectorAll("[data-super-tab]").forEach(function (b) {
      b.addEventListener("click", function () { handlers.setSuperSubTab(b.getAttribute("data-super-tab")); });
    });

    if (sub === "users") {
      var duiInp = document.getElementById("new-adm-dui");
      duiInp.addEventListener("input", function () { duiInp.value = utils.formatDuiInput(duiInp.value); });

      document.getElementById("form-create-admin").addEventListener("submit", function (e) {
        e.preventDefault();
        handlers.createAdmin({
          dui: duiInp.value,
          full_name: document.getElementById("new-adm-name").value,
          role: document.getElementById("new-adm-role").value,
          phone: document.getElementById("new-adm-phone").value,
          password: document.getElementById("new-adm-pass").value
        });
      });

      container.querySelectorAll("[data-toggle-user]").forEach(function (b) {
        b.addEventListener("click", function () {
          var u = users.find(function (x) { return x.id === b.getAttribute("data-toggle-user"); });
          if (u) handlers.toggleAdminActive(u);
        });
      });

      container.querySelectorAll("[data-edit-user]").forEach(function (b) {
        b.addEventListener("click", function () {
          var u = users.find(function (x) { return x.id === b.getAttribute("data-edit-user"); });
          if (!u) return;
          var box = document.getElementById("edit-user-box");
          box.innerHTML =
            '<form id="form-edit-admin" class="alert alert-info" style="margin-top:14px;display:flex;flex-direction:column;gap:10px;">' +
            '  <strong>Editando a ' + utils.escapeHtml(u.full_name) + " (" + utils.escapeHtml(u.dui_masked) + ")</strong>" +
            '  <div class="grid-3">' +
            '    <input id="edit-adm-name" type="text" required class="input-glass" value="' + utils.escapeHtml(u.full_name) + '" />' +
            '    <select id="edit-adm-role" class="input-glass"><option value="admin" ' + (u.role === "admin" ? "selected" : "") + '>Administrador</option><option value="superadmin" ' + (u.role === "superadmin" ? "selected" : "") + ">Superadmin</option></select>" +
            '    <input id="edit-adm-phone" type="text" class="input-glass" placeholder="Teléfono" value="' + utils.escapeHtml(u.phone || "") + '" />' +
            "  </div>" +
            '  <input id="edit-adm-pass" type="password" minlength="8" class="input-glass" placeholder="Nueva contraseña (opcional)" />' +
            '  <div style="display:flex;justify-content:flex-end;gap:8px;">' +
            '    <button type="button" id="cancel-edit-adm" class="btn btn-soft">Cancelar</button>' +
            '    <button type="submit" class="btn btn-primary">Guardar Cambios</button>' +
            "  </div>" +
            "</form>";
          document.getElementById("cancel-edit-adm").addEventListener("click", function () { box.innerHTML = ""; });
          document.getElementById("form-edit-admin").addEventListener("submit", function (e) {
            e.preventDefault();
            handlers.updateAdmin({
              id: u.id,
              full_name: document.getElementById("edit-adm-name").value,
              role: document.getElementById("edit-adm-role").value,
              phone: document.getElementById("edit-adm-phone").value,
              new_password: document.getElementById("edit-adm-pass").value
            });
          });
        });
      });
    }

    if (sub === "ia") {
      document.getElementById("btn-run-gemini").addEventListener("click", handlers.runGemini);
      document.getElementById("form-gemini-key").addEventListener("submit", function (e) {
        e.preventDefault();
        handlers.saveGeminiKey(document.getElementById("input-gemini-key").value);
      });
    }
  }

  function openSolicitudModal(state, tipo, existing, onSaved) {
    var modalRoot = document.getElementById("modal-root");
    var effectiveTipo = existing ? existing.tipo : tipo;
    var colonias = state.colonias || [];
    var currentLat = existing ? existing.lat : (colonias[0] ? colonias[0].center_lat : cfg.CENTER_LAT);
    var currentLng = existing ? existing.lng : (colonias[0] ? colonias[0].center_lng : cfg.CENTER_LNG);
    var currentRadius = existing ? existing.radius_meters : (effectiveTipo === "comunidad" ? 350 : 120);
    var currentColonia = existing ? existing.colonia_canton : (colonias[0] ? colonias[0].name : "Barrio El Centro");
    var isVoting = existing ? existing.is_voting_center : false;
    var saraChoice = existing && existing.sara_zelaya_verified ? (existing.sara_zelaya_present ? "si" : "no") : "unset";
    var statusVal = existing ? existing.status : "recibida";
    var pii = (existing && existing.sensitive_payload) || {};

    modalRoot.innerHTML =
      '<div class="modal-backdrop" id="sol-backdrop">' +
      '  <div class="glass-strong modal-box">' +
      '    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding-bottom:14px;border-bottom:1px solid rgba(148,163,184,0.25);">' +
      "      <div>" +
      '        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
      '          <span class="badge badge-sky">' + (effectiveTipo === "comunidad" ? "GESTIÓN DE COMUNIDAD" : "GESTIÓN DE FAMILIA") + "</span>" +
      (existing ? '<span class="badge badge-dark">' + utils.escapeHtml(existing.code) + "</span>" : "") +
      '          <span id="sol-sara-pill" class="badge badge-sara ' + (saraChoice === "si" ? "" : "hidden") + '"><span class="sara-dot"></span>Sara Zelaya</span>' +
      "        </div>" +
      '        <h2 style="font-size:20px;font-weight:800;margin-top:8px;">' + (existing ? "Editar Solicitud " + utils.escapeHtml(existing.code) : "Nueva Solicitud · " + (effectiveTipo === "comunidad" ? "Comunidad" : "Familia")) + "</h2>" +
      "      </div>" +
      '      <button type="button" id="sol-close-x" class="btn btn-soft" style="padding:8px 12px;">✕</button>' +
      "    </div>" +
      '    <form id="sol-form" style="margin-top:16px;display:flex;flex-direction:column;gap:14px;">' +
      '      <div id="sol-risk-alerts" style="display:flex;flex-direction:column;gap:10px;"></div>' +
      '      <div class="grid-2">' +
      '        <div style="display:flex;flex-direction:column;gap:12px;">' +
      '          <div><label class="field-label">' + (effectiveTipo === "comunidad" ? "Nombre de la Comunidad / Proyecto *" : "Referencia Familiar / Alias *") + '</label><input id="sol-title" type="text" required class="input-glass" value="' + utils.escapeHtml(existing ? existing.title : "") + '" placeholder="' + (effectiveTipo === "comunidad" ? "Ej. ADESCO Colonia Santa Teresa" : "Ej. Familia Hernández Mejía") + '" /></div>' +
      '          <div class="grid-2">' +
      '            <div><label class="field-label">Sector / Colonia *</label><select id="sol-colonia-sel" class="input-glass">' +
      colonias.map(function (c) { return '<option value="' + utils.escapeHtml(c.name) + '" ' + (c.name === currentColonia ? "selected" : "") + ">" + utils.escapeHtml(c.name) + "</option>"; }).join("") +
      '              <option value="__custom__" ' + (colonias.some(function (c) { return c.name === currentColonia; }) ? "" : "selected") + ">Otro sector personalizado...</option>" +
      "            </select></div>" +
      '            <div><label class="field-label">Nombre exacto sector *</label><input id="sol-colonia" type="text" required class="input-glass" value="' + utils.escapeHtml(currentColonia) + '" /></div>' +
      "          </div>" +
      (effectiveTipo === "comunidad"
        ? '<div class="sub-card" style="display:flex;flex-direction:column;gap:10px;">' +
          '  <div class="field-label">Materiales y Alcance Comunitario</div>' +
          '  <div class="grid-3">' +
          '    <div><label class="field-label">Cemento (bolsas)</label><input id="sol-cem" type="number" min="0" class="input-glass" value="' + (existing ? existing.mat_cemento : 0) + '" /></div>' +
          '    <div><label class="field-label">Láminas</label><input id="sol-lam" type="number" min="0" class="input-glass" value="' + (existing ? existing.mat_laminas : 0) + '" /></div>' +
          '    <div><label class="field-label">Luminarias</label><input id="sol-lum" type="number" min="0" class="input-glass" value="' + (existing ? existing.mat_luminarias : 0) + '" /></div>' +
          "  </div>" +
          '  <input id="sol-otros" type="text" class="input-glass" placeholder="Otros materiales (tubería, pintura, víveres...)" value="' + utils.escapeHtml(existing && existing.mat_otros ? existing.mat_otros : "") + '" />' +
          '  <div class="grid-2">' +
          '    <div><label class="field-label">Hogares beneficiados</label><input id="sol-hogares" type="number" min="1" class="input-glass" value="' + (existing ? existing.households_count : 10) + '" /></div>' +
          '    <div><label class="field-label">Personas / hogar</label><input id="sol-pers-hogar" type="number" min="1" max="12" class="input-glass" value="' + (existing ? existing.members_per_household : 4) + '" /></div>' +
          "  </div>" +
          '  <div class="alert alert-info" style="display:flex;justify-content:space-between;align-items:center;"><span>👥 Personas beneficiadas (automático):</span><strong id="sol-auto-benef" style="font-size:16px;">' + (existing ? existing.benefited_people_count : 40) + "</strong></div>" +
          '  <div style="display:flex;justify-content:space-between;align-items:center;padding-top:6px;border-top:1px solid rgba(148,163,184,0.2);">' +
          '    <span style="font-size:12px;font-weight:700;">🗳️ ¿Es Centro de Votación?</span>' +
          '    <div style="display:flex;gap:6px;">' +
          '      <button type="button" id="vc-si" class="btn ' + (isVoting ? "btn-primary" : "btn-soft") + '" style="padding:6px 12px;">Sí</button>' +
          '      <button type="button" id="vc-no" class="btn ' + (!isVoting ? "btn-primary" : "btn-soft") + '" style="padding:6px 12px;">No</button>' +
          "    </div>" +
          "  </div>" +
          '  <input id="sol-vc-name" type="text" class="input-glass ' + (isVoting ? "" : "hidden") + '" placeholder="Especificar nombre del Centro de Votación *" value="' + utils.escapeHtml(existing && existing.voting_center_name ? existing.voting_center_name : "") + '" />' +
          "</div>"
        : '<div class="sub-card" style="display:flex;flex-direction:column;gap:10px;">' +
          '  <div class="field-label">Conteo Familiar y Proyección de Votos</div>' +
          '  <div class="grid-2">' +
          '    <div><label class="field-label">Total miembros hogar</label><input id="sol-fam-total" type="number" min="1" class="input-glass" value="' + (existing ? existing.family_members_total : 4) + '" /></div>' +
          '    <div><label class="field-label">Mayores de edad (Votos)</label><input id="sol-fam-votos" type="number" min="0" class="input-glass" value="' + (existing ? existing.adult_voters_count : 2) + '" /></div>' +
          "  </div>" +
          '  <div class="alert alert-info" style="display:flex;justify-content:space-between;align-items:center;"><span>🗳️ Conteo de votos mayores de edad:</span><strong id="sol-auto-votos" style="font-size:16px;">' + (existing ? existing.adult_voters_count : 2) + " votos</strong></div>" +
          '  <div class="grid-3">' +
          '    <div><label class="field-label">Cemento</label><input id="sol-cem" type="number" min="0" class="input-glass" value="' + (existing ? existing.mat_cemento : 0) + '" /></div>' +
          '    <div><label class="field-label">Láminas</label><input id="sol-lam" type="number" min="0" class="input-glass" value="' + (existing ? existing.mat_laminas : 0) + '" /></div>' +
          '    <div><label class="field-label">Luminarias</label><input id="sol-lum" type="number" min="0" class="input-glass" value="' + (existing ? existing.mat_luminarias : 0) + '" /></div>' +
          "  </div>" +
          '  <input id="sol-otros" type="text" class="input-glass" placeholder="Detalle adicional de ayuda familiar..." value="' + utils.escapeHtml(existing && existing.mat_otros ? existing.mat_otros : "") + '" />' +
          "</div>") +
      '          <div class="alert alert-success">' +
      '            <div class="field-label" style="color:#065f46;">Verificación Obligatoria · Sara Zelaya *</div>' +
      '            <p style="font-size:11px;margin-bottom:8px;">Confirma si Sara Zelaya asistirá o participa en esta entrega.</p>' +
      '            <div class="grid-2">' +
      '              <button type="button" id="sara-si" class="btn ' + (saraChoice === "si" ? "btn-emerald" : "btn-soft") + '"><span class="sara-dot"></span>Sí · Sara Zelaya</button>' +
      '              <button type="button" id="sara-no" class="btn ' + (saraChoice === "no" ? "btn-primary" : "btn-soft") + '">No asiste</button>' +
      "            </div>" +
      "          </div>" +
      '          <div class="sub-card" style="display:flex;flex-direction:column;gap:8px;">' +
      '            <div class="field-label">🔒 Datos Sensibles (Cifrado AES-256 en BD)</div>' +
      '            <div class="grid-2">' +
      '              <input id="pii-name" type="text" class="input-glass" placeholder="Nombre completo contacto" value="' + utils.escapeHtml(pii.beneficiary_full_name || "") + '" />' +
      '              <input id="pii-dui" type="text" class="input-glass" placeholder="DUI beneficiario" value="' + utils.escapeHtml(pii.beneficiary_dui || "") + '" />' +
      '              <input id="pii-phone" type="text" class="input-glass" placeholder="Teléfono" value="' + utils.escapeHtml(pii.beneficiary_phone || "") + '" />' +
      '              <input id="pii-addr" type="text" class="input-glass" placeholder="Dirección / referencia" value="' + utils.escapeHtml(pii.exact_address || "") + '" />' +
      "            </div>" +
      '            <textarea id="pii-notes" rows="2" class="input-glass" placeholder="Observaciones privadas de campo...">' + utils.escapeHtml(pii.notes || "") + "</textarea>" +
      "          </div>" +
      "        </div>" +
      '        <div style="display:flex;flex-direction:column;gap:12px;">' +
      '          <div class="sub-card">' +
      '            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
      '              <span class="field-label" style="margin:0;">📍 Geolocalización y Radio de Alcance</span>' +
      '              <span id="sol-rad-label" class="badge badge-sky">Radio: ' + currentRadius + " m</span>" +
      "            </div>" +
      '            <div id="sol-picker-map" class="map-box"></div>' +
      '            <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:600;color:#64748b;margin:8px 0 4px;">' +
      "              <span>Haz clic en el mapa para fijar el punto exacto</span>" +
      '              <span id="sol-coords">' + currentLat.toFixed(5) + ", " + currentLng.toFixed(5) + "</span>" +
      "            </div>" +
      '            <input id="sol-radius" type="range" min="50" max="2000" step="25" value="' + currentRadius + '" style="width:100%;" />' +
      "          </div>" +
      '          <div class="sub-card" style="display:flex;flex-direction:column;gap:10px;">' +
      '            <div class="field-label">Estado y Programación de Entrega</div>' +
      '            <div class="grid-3">' +
      ["recibida", "en_proceso", "entregada"]
        .map(function (st) {
          return '<button type="button" data-sol-st="' + st + '" class="btn ' + (statusVal === st ? "btn-primary" : "btn-soft") + '">' + st.replace("_", " ").toUpperCase() + "</button>";
        })
        .join("") +
      "            </div>" +
      '            <div class="grid-2">' +
      '              <div><label class="field-label">Fecha entrega (alarma 5h antes)</label><input id="sol-sched" type="datetime-local" class="input-glass" value="' + (existing && existing.scheduled_delivery_at ? utils.toLocalDatetimeInput(existing.scheduled_delivery_at) : "") + '" /></div>' +
      '              <div><label class="field-label">Responsable</label><input id="sol-resp" type="text" class="input-glass" placeholder="Nombre del responsable" value="' + utils.escapeHtml(existing && existing.assigned_responsible ? existing.assigned_responsible : "") + '" /></div>' +
      "            </div>" +
      "          </div>" +
      (existing
        ? '<div class="sub-card" style="display:flex;flex-direction:column;gap:10px;">' +
          '  <div class="field-label">📷 Anexos Antes / Después (WebP Optimizado)</div>' +
          '  <div class="grid-2">' +
          '    <label class="btn btn-soft" style="border:1px dashed #0284c7;">Subir Foto Antes<input id="up-antes" type="file" accept="image/*" class="hidden" /></label>' +
          '    <label class="btn btn-soft" style="border:1px dashed #10b981;">Subir Foto Después<input id="up-despues" type="file" accept="image/*" class="hidden" /></label>' +
          "  </div>" +
          '  <div id="sol-comp-info" class="hidden alert alert-success" style="padding:8px 10px;"></div>' +
          '  <div id="sol-anexos-grid" class="grid-3"></div>' +
          "</div>"
        : '<div class="alert alert-info">Podrás adjuntar fotografías optimizadas (Antes / Después) inmediatamente después de guardar la ficha inicial.</div>') +
      "        </div>" +
      "      </div>" +
      '      <div id="sol-form-error" class="alert alert-danger hidden"></div>' +
      '      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding-top:12px;border-top:1px solid rgba(148,163,184,0.25);">' +
      "        <div>" +
      (existing && state.profile.role === "superadmin"
        ? '<button type="button" id="sol-delete-btn" class="btn btn-danger-soft">🗑 Eliminar (Superadmin)</button>'
        : "") +
      "        </div>" +
      '        <div style="display:flex;gap:8px;">' +
      '          <button type="button" id="sol-cancel-btn" class="btn btn-soft">Cancelar</button>' +
      '          <button type="submit" id="sol-save-btn" class="btn btn-primary">' + (existing ? "Guardar Cambios" : "Guardar Solicitud") + "</button>" +
      "        </div>" +
      "      </div>" +
      "    </form>" +
      "  </div>" +
      "</div>";

    function closeModal() {
      gis.destroyPicker();
      modalRoot.innerHTML = "";
    }

    document.getElementById("sol-close-x").addEventListener("click", closeModal);
    document.getElementById("sol-cancel-btn").addEventListener("click", closeModal);

    var otherSols = state.solicitudes.filter(function (s) { return !existing || s.id !== existing.id; });
    var riskTimer = null;

    function refreshRisks() {
      clearTimeout(riskTimer);
      riskTimer = setTimeout(function () {
        api
          .checkGisRisks({
            lat: currentLat,
            lng: currentLng,
            radius_meters: currentRadius,
            colonia_canton: document.getElementById("sol-colonia").value,
            exclude_id: existing ? existing.id : null
          })
          .then(function (r) {
            var box = document.getElementById("sol-risk-alerts");
            if (!box) return;
            var alerts = "";
            if (r.overlap_detected) {
              alerts +=
                '<div class="alert alert-warning"><strong>⚠ Solapamiento Espacial Detectado (' +
                r.overlaps.length +
                ' proyecto(s)):</strong> El radio (' +
                currentRadius +
                " m) se cruza con: " +
                r.overlaps
                  .slice(0, 3)
                  .map(function (o) { return utils.escapeHtml(o.code + " (" + o.colonia_canton + ", a " + o.distance_meters + "m)"); })
                  .join(" · ") +
                "</div>";
            }
            if (r.concentration_alert) {
              alerts +=
                '<div class="alert alert-danger"><strong>🚨 Alerta de Concentración (' +
                r.monthly_count +
                " entregas en 30 días / umbral: " +
                r.monthly_threshold +
                "):</strong> Este sector supera el umbral mensual; otros sectores podrían estar desatendidos. Puedes revisar el historial cercano y continuar si es prioritario.</div>";
            }
            box.innerHTML = alerts;
          })
          .catch(function () {});
      }, 250);
    }

    gis.initPicker("sol-picker-map", currentLat, currentLng, currentRadius, otherSols, function (nLat, nLng) {
      currentLat = nLat;
      currentLng = nLng;
      document.getElementById("sol-coords").textContent = currentLat.toFixed(5) + ", " + currentLng.toFixed(5);
      gis.updatePicker(currentLat, currentLng, currentRadius, otherSols);
      refreshRisks();
    });
    refreshRisks();

    document.getElementById("sol-radius").addEventListener("input", function (e) {
      currentRadius = Number(e.target.value);
      document.getElementById("sol-rad-label").textContent = "Radio: " + currentRadius + " m";
      gis.updatePicker(currentLat, currentLng, currentRadius, otherSols);
      refreshRisks();
    });

    document.getElementById("sol-colonia-sel").addEventListener("change", function (e) {
      if (e.target.value === "__custom__") return;
      currentColonia = e.target.value;
      document.getElementById("sol-colonia").value = currentColonia;
      var match = colonias.find(function (c) { return c.name === currentColonia; });
      if (match) {
        currentLat = match.center_lat;
        currentLng = match.center_lng;
        document.getElementById("sol-coords").textContent = currentLat.toFixed(5) + ", " + currentLng.toFixed(5);
        gis.updatePicker(currentLat, currentLng, currentRadius, otherSols);
        if (effectiveTipo === "comunidad" && match.has_voting_center && !existing) {
          isVoting = true;
          document.getElementById("vc-si").className = "btn btn-primary";
          document.getElementById("vc-no").className = "btn btn-soft";
          var vcn = document.getElementById("sol-vc-name");
          vcn.classList.remove("hidden");
          vcn.value = match.voting_center_name || "";
        }
      }
      refreshRisks();
    });

    if (effectiveTipo === "comunidad") {
      function updateBenef() {
        var h = Math.max(0, Number(document.getElementById("sol-hogares").value) || 0);
        var m = Math.max(1, Number(document.getElementById("sol-pers-hogar").value) || 1);
        document.getElementById("sol-auto-benef").textContent = String(h * m);
      }
      document.getElementById("sol-hogares").addEventListener("input", updateBenef);
      document.getElementById("sol-pers-hogar").addEventListener("input", updateBenef);

      document.getElementById("vc-si").addEventListener("click", function () {
        isVoting = true;
        document.getElementById("vc-si").className = "btn btn-primary";
        document.getElementById("vc-no").className = "btn btn-soft";
        document.getElementById("sol-vc-name").classList.remove("hidden");
      });
      document.getElementById("vc-no").addEventListener("click", function () {
        isVoting = false;
        document.getElementById("vc-si").className = "btn btn-soft";
        document.getElementById("vc-no").className = "btn btn-primary";
        var vcn = document.getElementById("sol-vc-name");
        vcn.classList.add("hidden");
        vcn.value = "";
      });
    } else {
      var ft = document.getElementById("sol-fam-total");
      var fv = document.getElementById("sol-fam-votos");
      function syncVotes() {
        var total = Math.max(1, Number(ft.value) || 1);
        var votos = Math.min(total, Math.max(0, Number(fv.value) || 0));
        fv.value = String(votos);
        document.getElementById("sol-auto-votos").textContent = votos + " votos";
      }
      ft.addEventListener("input", syncVotes);
      fv.addEventListener("input", syncVotes);
    }

    document.getElementById("sara-si").addEventListener("click", function () {
      saraChoice = "si";
      document.getElementById("sara-si").className = "btn btn-emerald";
      document.getElementById("sara-no").className = "btn btn-soft";
      document.getElementById("sol-sara-pill").classList.remove("hidden");
    });
    document.getElementById("sara-no").addEventListener("click", function () {
      saraChoice = "no";
      document.getElementById("sara-si").className = "btn btn-soft";
      document.getElementById("sara-no").className = "btn btn-primary";
      document.getElementById("sol-sara-pill").classList.add("hidden");
    });

    modalRoot.querySelectorAll("[data-sol-st]").forEach(function (b) {
      b.addEventListener("click", function () {
        statusVal = b.getAttribute("data-sol-st");
        modalRoot.querySelectorAll("[data-sol-st]").forEach(function (x) {
          x.className = "btn " + (x.getAttribute("data-sol-st") === statusVal ? "btn-primary" : "btn-soft");
        });
      });
    });

    if (existing) {
      function loadExistingAnexos() {
        api.fetchAnexos(existing.id).then(function (list) {
          var g = document.getElementById("sol-anexos-grid");
          if (!g) return;
          g.innerHTML = list
            .map(function (ax) {
              return (
                '<div style="border-radius:12px;overflow:hidden;background:#ffffff;border:1px solid #e2e8f0;">' +
                (ax.signedUrl ? '<img src="' + ax.signedUrl + '" style="width:100%;height:78px;object-fit:cover;display:block;" />' : "") +
                '<div style="display:flex;justify-content:space-between;padding:4px 6px;font-size:10px;font-weight:800;"><span>' +
                ax.phase.toUpperCase() +
                "</span><span>" +
                Math.round(ax.size_bytes / 1024) +
                " KB</span></div></div>"
              );
            })
            .join("");
        });
      }
      loadExistingAnexos();

      ["antes", "despues"].forEach(function (phase) {
        var inp = document.getElementById("up-" + phase);
        if (!inp) return;
        inp.addEventListener("change", function () {
          var file = inp.files && inp.files[0];
          if (!file) return;
          api
            .uploadOptimizedAnexo(existing.id, phase, file, state.profile.id)
            .then(function (res) {
              var info = document.getElementById("sol-comp-info");
              info.classList.remove("hidden");
              info.textContent =
                'Foto "' + phase + '" optimizada: ' + Math.round(res.originalBytes / 1024) + " KB → " + Math.round(res.optimizedBytes / 1024) + " KB";
              loadExistingAnexos();
            })
            .catch(function (err) {
              var errBox = document.getElementById("sol-form-error");
              errBox.classList.remove("hidden");
              errBox.textContent = err.message;
            });
        });
      });

      var delBtn = document.getElementById("sol-delete-btn");
      if (delBtn) {
        delBtn.addEventListener("click", function () {
          if (!window.confirm("¿Eliminar permanentemente la solicitud " + existing.code + "?")) return;
          api.deleteSolicitud(existing.id).then(function () {
            closeModal();
            onSaved();
          });
        });
      }
    }

    document.getElementById("sol-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var errBox = document.getElementById("sol-form-error");
      errBox.classList.add("hidden");

      if (saraChoice === "unset") {
        errBox.textContent = "Debes completar el campo obligatorio de verificación de Sara Zelaya (Sí o No).";
        errBox.classList.remove("hidden");
        return;
      }
      if (effectiveTipo === "comunidad" && isVoting && !document.getElementById("sol-vc-name").value.trim()) {
        errBox.textContent = "Especifica el nombre del Centro de Votación.";
        errBox.classList.remove("hidden");
        return;
      }
      var schedVal = document.getElementById("sol-sched").value;
      var respVal = document.getElementById("sol-resp").value.trim();
      if (statusVal === "en_proceso" && (!schedVal || !respVal)) {
        errBox.textContent = "Para estado 'En Proceso' debes asignar fecha/hora de entrega y responsable.";
        errBox.classList.remove("hidden");
        return;
      }

      var saveBtn = document.getElementById("sol-save-btn");
      saveBtn.disabled = true;
      saveBtn.textContent = "Guardando...";

      var payload = {
        tipo: effectiveTipo,
        status: statusVal,
        title: document.getElementById("sol-title").value.trim(),
        colonia_canton: document.getElementById("sol-colonia").value.trim(),
        lat: currentLat,
        lng: currentLng,
        radius_meters: currentRadius,
        mat_cemento: Math.max(0, Number(document.getElementById("sol-cem").value) || 0),
        mat_laminas: Math.max(0, Number(document.getElementById("sol-lam").value) || 0),
        mat_luminarias: Math.max(0, Number(document.getElementById("sol-lum").value) || 0),
        mat_otros: document.getElementById("sol-otros").value.trim(),
        is_voting_center: effectiveTipo === "comunidad" ? isVoting : false,
        voting_center_name: effectiveTipo === "comunidad" && isVoting ? document.getElementById("sol-vc-name").value.trim() : "",
        households_count: effectiveTipo === "comunidad" ? Math.max(1, Number(document.getElementById("sol-hogares").value) || 1) : 1,
        members_per_household: effectiveTipo === "comunidad" ? Math.max(1, Number(document.getElementById("sol-pers-hogar").value) || 4) : 1,
        benefited_people_count:
          effectiveTipo === "comunidad"
            ? Number(document.getElementById("sol-auto-benef").textContent)
            : Math.max(1, Number(document.getElementById("sol-fam-total").value) || 1),
        family_members_total: effectiveTipo === "familia" ? Math.max(1, Number(document.getElementById("sol-fam-total").value) || 1) : 1,
        adult_voters_count: effectiveTipo === "familia" ? Math.max(0, Number(document.getElementById("sol-fam-votos").value) || 0) : 0,
        sara_zelaya_verified: true,
        sara_zelaya_present: saraChoice === "si",
        scheduled_delivery_at: schedVal ? new Date(schedVal).toISOString() : null,
        assigned_responsible: respVal || null,
        beneficiary_full_name: document.getElementById("pii-name").value.trim(),
        beneficiary_dui: document.getElementById("pii-dui").value.trim(),
        beneficiary_phone: document.getElementById("pii-phone").value.trim(),
        exact_address: document.getElementById("pii-addr").value.trim(),
        notes: document.getElementById("pii-notes").value.trim()
      };

      var req = existing ? api.updateSolicitud(existing.id, payload) : api.createSolicitud(payload);
      req
        .then(function () {
          closeModal();
          onSaved();
        })
        .catch(function (err) {
          errBox.textContent = err.message;
          errBox.classList.remove("hidden");
          saveBtn.disabled = false;
          saveBtn.textContent = existing ? "Guardar Cambios" : "Guardar Solicitud";
        });
    });
  }

  function openMoveToProcessModal(solicitud, defaultResponsible, onConfirm) {
    var modalRoot = document.getElementById("modal-root");
    modalRoot.innerHTML =
      '<div class="modal-backdrop">' +
      '  <div class="glass-strong modal-box modal-box-sm">' +
      '    <div style="display:flex;justify-content:space-between;align-items:flex-start;">' +
      '      <div><span class="badge badge-amarillo">Pasar a En Proceso</span><h3 style="font-size:18px;font-weight:800;margin-top:6px;">' + utils.escapeHtml(solicitud.code + " · " + solicitud.title) + "</h3></div>" +
      '      <button type="button" id="mp-close" class="btn btn-soft" style="padding:6px 10px;">✕</button>' +
      "    </div>" +
      '    <form id="mp-form" style="margin-top:16px;display:flex;flex-direction:column;gap:12px;">' +
      '      <div><label class="field-label">Fecha y Hora de Entrega *</label><input id="mp-date" type="datetime-local" required class="input-glass" value="' + utils.toLocalDatetimeInput(solicitud.scheduled_delivery_at) + '" /></div>' +
      '      <div><label class="field-label">Responsable Asignado *</label><input id="mp-resp" type="text" required class="input-glass" value="' + utils.escapeHtml(solicitud.assigned_responsible || defaultResponsible) + '" /></div>' +
      '      <label class="alert alert-success" style="display:flex;justify-content:space-between;align-items:center;cursor:pointer;">' +
      '        <span><span class="sara-dot" style="margin-right:6px;"></span><strong>Asistencia Sara Zelaya</strong></span>' +
      '        <input id="mp-sara" type="checkbox" ' + (solicitud.sara_zelaya_present ? "checked" : "") + ' style="width:18px;height:18px;" />' +
      "      </label>" +
      '      <div class="alert alert-info">🔔 Al guardar se creará automáticamente el evento en el calendario móvil con <strong>alarma crítica 5 horas antes</strong>.</div>' +
      '      <div id="mp-err" class="alert alert-danger hidden"></div>' +
      '      <div style="display:flex;justify-content:flex-end;gap:8px;">' +
      '        <button type="button" id="mp-cancel" class="btn btn-soft">Cancelar</button>' +
      '        <button type="submit" id="mp-save" class="btn btn-primary">Programar y Crear Evento</button>' +
      "      </div>" +
      "    </form>" +
      "  </div>" +
      "</div>";

    function close() { modalRoot.innerHTML = ""; }
    document.getElementById("mp-close").addEventListener("click", close);
    document.getElementById("mp-cancel").addEventListener("click", close);

    document.getElementById("mp-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var saveBtn = document.getElementById("mp-save");
      saveBtn.disabled = true;
      onConfirm({
        scheduled_delivery_at: new Date(document.getElementById("mp-date").value).toISOString(),
        assigned_responsible: document.getElementById("mp-resp").value.trim(),
        sara_zelaya_present: document.getElementById("mp-sara").checked
      })
        .then(close)
        .catch(function (err) {
          var er = document.getElementById("mp-err");
          er.textContent = err.message;
          er.classList.remove("hidden");
          saveBtn.disabled = false;
        });
    });
  }

  return {
    renderNavbar: renderNavbar,
    renderKanban: renderKanban,
    renderGisView: renderGisView,
    renderCalendarView: renderCalendarView,
    renderReportsView: renderReportsView,
    renderSuperadminView: renderSuperadminView,
    openSolicitudModal: openSolicitudModal,
    openMoveToProcessModal: openMoveToProcessModal
  };
})();
