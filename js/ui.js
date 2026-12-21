window.SistemaNI = window.SistemaNI || {};

window.SistemaNI.ui = (function () {
  var utils = window.SistemaNI.utils;
  var api = window.SistemaNI.api;
  var gis = window.SistemaNI.gis;
  var cfg = window.SistemaNI.CONFIG;

  var niTapCount = 0;
  var niTapTimer = null;

  function renderNavbar(state, onNavigate, onOpenLogin) {
    var tabsEl = document.getElementById("nav-tabs");
    var chipEl = document.getElementById("nav-user-chip");
    var nameEl = document.getElementById("nav-user-name");
    var metaEl = document.getElementById("nav-user-meta");
    var niBadge = document.getElementById("nav-ni-badge");
    var logoutBtn = document.getElementById("logout-btn");
    if (!tabsEl) return;

    var isStaff = Boolean(state.profile);
    chipEl.classList.toggle("hidden", !isStaff);
    logoutBtn.classList.toggle("hidden", !isStaff);

    if (niBadge && !niBadge._sniTapBound) {
      niBadge._sniTapBound = true;
      niBadge.addEventListener("click", function (e) {
        e.preventDefault();
        if (state.profile) return;
        niTapCount += 1;
        clearTimeout(niTapTimer);
        niTapTimer = setTimeout(function () { niTapCount = 0; }, 4500);
        if (niTapCount >= 10) {
          niTapCount = 0;
          clearTimeout(niTapTimer);
          onOpenLogin();
        }
      });
    }

    if (isStaff) {
      nameEl.textContent = state.profile.full_name;
      metaEl.textContent =
        (state.profile.role === "superadmin" ? "Superadmin" : "Administrador") +
        " · " +
        state.profile.dui_masked;
    }

    var comCount = state.solicitudes.filter(function (s) { return s.tipo === "comunidad"; }).length;
    var famCount = state.solicitudes.filter(function (s) { return s.tipo === "familia"; }).length;
    var bacCount = state.solicitudes.filter(function (s) { return s.tipo === "bacheo"; }).length;

    var tabs = [
      { id: "comunidades", label: "Comunidades (" + comCount + ")" },
      { id: "familias", label: "Familias (" + famCount + ")" },
      { id: "bacheo", label: "Bacheo (" + bacCount + ")" },
      { id: "gis", label: "Mapa GIS" },
      { id: "calendario", label: "Calendario" },
      { id: "estructura", label: "Estructura" }
    ];
    if (isStaff) {
      tabs.push({ id: "inventario", label: "Inventario" });
      tabs.push({ id: "reportes", label: "Reportes" });
      tabs.push({ id: "ia", label: "✨ IA" });
    }
    if (isStaff && state.profile.role === "superadmin") {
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

  function openLoginModal(onSuccess) {
    var modalRoot = document.getElementById("modal-root");
    modalRoot.innerHTML =
      '<div class="modal-backdrop" id="login-backdrop">' +
      '  <div class="glass-strong modal-box modal-box-sm" style="padding:30px;">' +
      '    <div style="display:flex;justify-content:space-between;align-items:flex-start;">' +
      '      <div style="display:flex;align-items:center;gap:12px;">' +
      '        <div class="brand-icon" style="width:46px;height:46px;font-size:18px;border-radius:14px;">NI</div>' +
      "        <div>" +
      '          <h2 style="font-size:18px;font-weight:800;">Acceso Administrativo</h2>' +
      '          <p style="font-size:11.5px;color:#64748b;font-weight:600;">Administrador o Superadmin (DUI)</p>' +
      "        </div>" +
      "      </div>" +
      '      <button type="button" id="login-close-x" class="btn btn-soft" style="padding:6px 10px;">✕</button>' +
      "    </div>" +
      '    <form id="modal-login-form" style="margin-top:20px;display:flex;flex-direction:column;gap:14px;">' +
      '      <div><label class="field-label">Número de DUI</label><input id="m-login-dui" type="text" inputmode="numeric" placeholder="00000000-0" required class="input-glass" /></div>' +
      '      <div><label class="field-label">Contraseña</label><input id="m-login-pass" type="password" placeholder="••••••••" required class="input-glass" /></div>' +
      '      <div id="m-login-err" class="alert alert-danger hidden"></div>' +
      '      <button id="m-login-btn" type="submit" class="btn btn-primary" style="width:100%;padding:12px;">Ingresar</button>' +
      "    </form>" +
      "  </div>" +
      "</div>";

    function close() { modalRoot.innerHTML = ""; }
    document.getElementById("login-close-x").addEventListener("click", close);

    var duiInp = document.getElementById("m-login-dui");
    duiInp.focus();
    duiInp.addEventListener("input", function () {
      duiInp.value = utils.formatDuiInput(duiInp.value);
    });

    document.getElementById("modal-login-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var errEl = document.getElementById("m-login-err");
      var btn = document.getElementById("m-login-btn");
      errEl.classList.add("hidden");
      btn.disabled = true;
      btn.textContent = "Verificando...";

      api
        .signInWithDui(duiInp.value, document.getElementById("m-login-pass").value)
        .then(function (prof) {
          close();
          onSuccess(prof);
        })
        .catch(function (err) {
          errEl.textContent = err.message;
          errEl.classList.remove("hidden");
          btn.disabled = false;
          btn.textContent = "Ingresar";
        });
    });
  }

  function renderKanban(container, state, tipo, handlers) {
    var canEdit = Boolean(state.profile);
    var scoped = state.solicitudes.filter(function (s) { return s.tipo === tipo; });
    var nowMs = Date.now();
    var q = (state.search || "").trim().toLowerCase();

    var filtered = scoped.filter(function (s) {
      if (state.onlySara && !s.sara_zelaya_present) return false;
      if (tipo !== "bacheo" && state.originFilter !== "all" && (s.origin_type || "estructura") !== state.originFilter) return false;
      if (tipo !== "bacheo") {
        var sem = utils.getSemaphoreMeta(s.received_at, s.delivered_at, nowMs);
        if (state.semFilter !== "all" && sem.color !== state.semFilter) return false;
      }
      if (!q) return true;
      return (
        s.title.toLowerCase().indexOf(q) !== -1 ||
        s.code.toLowerCase().indexOf(q) !== -1 ||
        s.colonia_canton.toLowerCase().indexOf(q) !== -1 ||
        (s.assigned_responsible || "").toLowerCase().indexOf(q) !== -1 ||
        (s.gestor_nombre || "").toLowerCase().indexOf(q) !== -1
      );
    });

    var totalPeople = scoped.reduce(function (acc, s) { return acc + (s.benefited_people_count || 0); }, 0);
    var totalVotes = scoped.reduce(function (acc, s) { return acc + (s.adult_voters_count || 0); }, 0);
    var totalHouseholds = scoped.reduce(function (acc, s) { return acc + (s.households_count || 0); }, 0);
    var totalAsfalto = scoped.reduce(function (acc, s) {
      if (Array.isArray(s.materials_json)) {
        var found = s.materials_json.find(function (m) { return m && m.slug === "asfalto"; });
        if (found) return acc + (Number(found.quantity) || 0);
      }
      return acc + (s.mat_asfalto || 0);
    }, 0);
    var critical = scoped.filter(function (s) {
      return s.status !== "entregada" && utils.getSemaphoreMeta(s.received_at, s.delivered_at, nowMs).color === "rojo";
    }).length;
    var saraCount = scoped.filter(function (s) { return s.sara_zelaya_present; }).length;

    var allCom = state.solicitudes.filter(function (s) { return s.tipo === "comunidad"; }).length;
    var allFam = state.solicitudes.filter(function (s) { return s.tipo === "familia"; }).length;
    var allBac = state.solicitudes.filter(function (s) { return s.tipo === "bacheo"; }).length;

    var cols = tipo === "bacheo"
      ? [
          { id: "en_proceso", title: "Programado / En Proceso", sub: "Fecha predispuesta para ejecutar el bacheo", badge: "badge-amarillo" },
          { id: "entregada", title: "Bacheo Finalizado", sub: "Completado con fotos Antes / Después", badge: "badge-verde" }
        ]
      : [
          { id: "recibida", title: "Recibida", sub: "Temporizador activo", badge: "badge-sky" },
          { id: "en_proceso", title: "En Proceso", sub: "Fecha y responsable asignados", badge: "badge-amarillo" },
          { id: "entregada", title: "Entregada", sub: "Cumplimiento verificado", badge: "badge-verde" }
        ];

    var viewTitle = tipo === "comunidad" ? "Gestión de Comunidades" : tipo === "familia" ? "Gestión de Familias" : "Gestión de Bacheo";
    var newBtnLabel = tipo === "comunidad" ? "+ Nueva Solicitud (Comunidad)" : tipo === "familia" ? "+ Nueva Solicitud (Familia)" : "+ Nuevo Punto de Bacheo";
    var secondKpiLabel = tipo === "comunidad" ? "Personas Beneficiadas" : tipo === "familia" ? "Votos Proyectados" : "Viviendas Beneficiadas";
    var secondKpiVal = tipo === "comunidad" ? totalPeople : tipo === "familia" ? totalVotes : totalHouseholds;
    var thirdKpiLabel = tipo === "bacheo" ? "Bolsas de Asfalto" : "Semáforo Rojo (+20d)";
    var thirdKpiVal = tipo === "bacheo" ? totalAsfalto : critical;
    var thirdKpiColor = tipo === "bacheo" ? "#d97706" : "#ef4444";

    var html =
      '<div class="glass panel" style="padding:12px 18px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">' +
      '  <div style="font-size:11.5px;font-weight:800;color:#475569;text-transform:uppercase;letter-spacing:0.04em;">Dashboard General · Total Activo (' + state.solicitudes.length + ")</div>" +
      '  <div style="display:flex;flex-wrap:wrap;gap:6px;">' +
      '    <button type="button" data-dash-jump="comunidades" class="badge ' + (tipo === "comunidad" ? "badge-dark" : "badge-sky") + '" style="cursor:pointer;">Comunidades: ' + allCom + "</button>" +
      '    <button type="button" data-dash-jump="familias" class="badge ' + (tipo === "familia" ? "badge-dark" : "badge-indigo") + '" style="cursor:pointer;">Familias: ' + allFam + "</button>" +
      '    <button type="button" data-dash-jump="bacheo" class="badge ' + (tipo === "bacheo" ? "badge-dark" : "badge-amarillo") + '" style="cursor:pointer;">🛣️ Bacheo: ' + allBac + "</button>" +
      "  </div>" +
      "</div>" +
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      "    <div>" +
      '      <h1 style="font-size:22px;font-weight:800;">' +
      viewTitle +
      (!canEdit ? ' <span class="badge badge-sky" style="vertical-align:middle;">Vista Pública</span>' : "") +
      "      </h1>" +
      '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">' +
      (tipo === "bacheo"
        ? "Flujo directo de 2 etapas: Fecha programada de bacheo → Finalizado (fotos Antes / Después)"
        : "Flujo Kanban con semáforo de 30 días (Verde 0–10d · Amarillo 11–20d · Rojo 21–30+d)") +
      "</p>" +
      "    </div>" +
      (canEdit
        ? '<button id="btn-new-sol" type="button" class="btn btn-primary">' + newBtnLabel + "</button>"
        : '<span style="font-size:11.5px;font-weight:700;color:#64748b;">Solo lectura pública · Inicia sesión como Admin para registrar</span>') +
      "  </div>" +
      (state.kanbanError ? '<div class="alert alert-danger" style="margin-top:12px;">' + utils.escapeHtml(state.kanbanError) + "</div>" : "") +
      '  <div class="kpi-grid">' +
      '    <div class="kpi-box"><div class="kpi-label">' + (tipo === "bacheo" ? "Total Bacheos" : "Total Solicitudes") + '</div><div class="kpi-value">' + scoped.length + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">' + secondKpiLabel + '</div><div class="kpi-value" style="color:#0891b2;">' + secondKpiVal + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">' + thirdKpiLabel + '</div><div class="kpi-value" style="color:' + thirdKpiColor + ';">' + thirdKpiVal + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">Con Sara Zelaya</div><div class="kpi-value" style="color:#15803d;display:flex;align-items:center;gap:8px;"><span class="sara-dot"></span>' + saraCount + "</div></div>" +
      "  </div>" +
      '  <div class="filter-bar">' +
      '    <input id="kanban-search" type="text" class="input-glass" style="flex:1;min-width:210px;" placeholder="Buscar por código, colonia, título, ' + (tipo === "bacheo" ? "coordinador" : "gestor") + '..." value="' + utils.escapeHtml(state.search || "") + '" />' +
      (tipo !== "bacheo"
        ? '    <div class="pill-group">' +
          ["all", "estructura", "consejo"]
            .map(function (o) {
              return (
                '<button type="button" data-orig="' + o + '" class="pill-btn ' + (state.originFilter === o ? "active" : "") + '">' +
                (o === "all" ? "Todo Origen" : o === "estructura" ? "Estructura" : "Consejo") +
                "</button>"
              );
            })
            .join("") +
          "    </div>"
        : "") +
      (tipo !== "bacheo"
        ? '    <div class="pill-group">' +
          ["all", "verde", "amarillo", "rojo"]
            .map(function (c) {
              return (
                '<button type="button" data-sem="' + c + '" class="pill-btn ' + (state.semFilter === c ? "active" : "") + '">' +
                (c === "all" ? "Semáforo" : c.charAt(0).toUpperCase() + c.slice(1)) +
                "</button>"
              );
            })
            .join("") +
          "    </div>"
        : "") +
      '    <button id="btn-filter-sara" type="button" class="btn ' + (state.onlySara ? "btn-emerald" : "btn-soft") + '"><span class="sara-dot"></span>Sara Zelaya</button>' +
      "  </div>" +
      "</div>";

    html += '<div class="kanban-grid ' + (tipo === "bacheo" ? "kanban-grid-2" : "") + '">';
    cols.forEach(function (col) {
      var cards = filtered.filter(function (s) {
        if (tipo === "bacheo" && col.id === "en_proceso") {
          return s.status === "en_proceso" || s.status === "recibida";
        }
        return s.status === col.id;
      });
      html +=
        '<section class="glass kanban-col" data-drop-col="' + col.id + '">' +
        '  <div class="kanban-col-head">' +
        "    <div>" +
        '      <div style="font-size:14px;font-weight:800;">' + col.title + "</div>" +
        '      <div style="font-size:11px;color:#64748b;font-weight:600;">' + col.sub + "</div>" +
        "    </div>" +
        '    <span class="badge ' + col.badge + '">' + cards.length + "</span>" +
        "  </div>";

      if (!cards.length) {
        html += '<div style="border:1px dashed #cbd5e1;border-radius:16px;padding:34px 12px;text-align:center;font-size:12px;font-weight:700;color:#94a3b8;">Sin solicitudes en ' + col.title + "</div>";
      } else {
        cards.forEach(function (item) {
          var isBac = item.tipo === "bacheo";
          var sem = utils.getSemaphoreMeta(item.received_at, item.delivered_at, nowMs);
          var timer = utils.formatLiveTimer(item.received_at, item.delivered_at, nowMs);
          var orig = item.origin_type === "consejo" ? "Consejo" : "Estructura";
          var cardRingClass = isBac ? (item.status === "entregada" ? "bacheo-done" : "bacheo-prog") : sem.ringClass;
          var thirdBadgeHtml = isBac
            ? '<span class="badge ' + (item.status === "entregada" ? "badge-verde" : "badge-amarillo") + '">' + (item.status === "entregada" ? "FINALIZADO" : "PROGRAMADO") + "</span>"
            : '<span class="badge ' + sem.badgeClass + '">' + utils.escapeHtml(sem.label) + "</span>";
          html +=
            '<article ' + (canEdit ? 'draggable="true"' : "") + ' data-card-id="' + item.id + '" class="glass-strong kanban-card ' + cardRingClass + '">' +
            '  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '    <span class="badge" style="background:rgba(15,23,42,0.06);color:#334155;">' + utils.escapeHtml(item.code) + "</span>" +
            '    <span class="badge ' + (item.origin_type === "consejo" ? "badge-purple" : "badge-sky") + '">' + orig + "</span>" +
            thirdBadgeHtml +
            "  </div>" +
            '  <h3 style="font-size:14px;font-weight:800;margin-top:8px;">' + utils.escapeHtml(item.title) + "</h3>" +
            '  <p style="font-size:12px;font-weight:600;color:#64748b;margin-top:3px;">📍 ' + utils.escapeHtml(item.colonia_canton) + " · " + item.radius_meters + "m</p>" +
            (item.gestor_nombre ? '<p style="font-size:11px;font-weight:600;color:#475569;margin-top:2px;">' + (isBac ? "Coordinó: " : "Gestionó: ") + utils.escapeHtml(item.gestor_nombre) + "</p>" : "") +
            '  <p style="margin-top:8px;background:rgba(255,255,255,0.82);border-radius:12px;padding:7px 10px;font-size:11.5px;font-weight:600;color:#334155;">' +
            utils.escapeHtml(utils.formatMaterials(item)) +
            "  </p>" +
            '  <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;">' +
            (item.sara_zelaya_present ? '<span class="badge badge-sara"><span class="sara-dot"></span>Sara Zelaya</span>' : "") +
            (item.tipo === "comunidad"
              ? '<span class="badge badge-sky">👥 ' + item.benefited_people_count + " pers.</span>"
              : item.tipo === "familia"
                ? '<span class="badge badge-indigo">🗳️ ' + item.adult_voters_count + " votos</span>"
                : '<span class="badge badge-amarillo">🏠 ' + (item.households_count || 0) + " viv.</span>") +
            (item.is_voting_center ? '<span class="badge badge-dark">Beneficia Centro Votación</span>' : "") +
            (item.is_postponed && item.status === "en_proceso" ? '<span class="badge badge-amarillo">Pospuesta</span>' : "") +
            (item.overlap_detected ? '<span class="badge badge-amarillo">Solapado</span>' : "") +
            (item.concentration_alert ? '<span class="badge badge-rojo">Concentración</span>' : "") +
            "  </div>" +
            '  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:8px;border-top:1px solid rgba(148,163,184,0.25);font-size:11px;font-weight:700;color:#475569;">' +
            (isBac
              ? (item.scheduled_delivery_at
                  ? '<span style="color:#0891b2;">📅 ' + utils.formatDateTime12h(item.scheduled_delivery_at) + "</span>"
                  : "<span>📅 Fecha programada</span>") +
                (item.delivered_at ? '<span style="color:#059669;">✅ ' + utils.formatDateOnly(item.delivered_at) + "</span>" : "")
              : '    <span>⏱ <span data-timer-id="' + item.id + '">' + timer + "</span></span>" +
                (item.scheduled_delivery_at
                  ? '<span style="color:#0891b2;">📅 ' + utils.formatDateOnly(item.scheduled_delivery_at) + "</span>"
                  : "")) +
            "  </div>" +
            (canEdit && col.id === "recibida"
              ? '<button type="button" data-move-process="' + item.id + '" class="btn btn-amber-soft" style="width:100%;margin-top:8px;padding:7px;">Pasar a En Proceso →</button>'
              : canEdit && col.id === "en_proceso"
                ? '<div class="grid-2" style="margin-top:8px;gap:6px;">' +
                  '  <button type="button" data-postpone-id="' + item.id + '" class="btn btn-amber-soft" style="padding:7px;">Posponer</button>' +
                  '  <button type="button" data-move-done="' + item.id + '" class="btn btn-emerald-soft" style="padding:7px;">' + (item.tipo === "bacheo" ? "Finalizar Bacheo →" : "Entregada →") + "</button>" +
                  "</div>"
                : "") +
            "</article>";
        });
      }
      html += "</section>";
    });
    html += "</div>";

    container.innerHTML = html;

    container.querySelectorAll("[data-dash-jump]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (handlers.navigateTo) handlers.navigateTo(b.getAttribute("data-dash-jump"));
      });
    });

    if (canEdit) {
      document.getElementById("btn-new-sol").addEventListener("click", function () {
        handlers.openSolicitudModal(tipo, null);
      });
    }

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

    container.querySelectorAll("[data-orig]").forEach(function (b) {
      b.addEventListener("click", function () { handlers.setOriginFilter(b.getAttribute("data-orig")); });
    });
    container.querySelectorAll("[data-sem]").forEach(function (b) {
      b.addEventListener("click", function () { handlers.setSemFilter(b.getAttribute("data-sem")); });
    });
    document.getElementById("btn-filter-sara").addEventListener("click", handlers.toggleSara);

    var draggedId = null;
    container.querySelectorAll("[data-card-id]").forEach(function (card) {
      var id = card.getAttribute("data-card-id");
      if (canEdit) card.addEventListener("dragstart", function () { draggedId = id; });
      card.addEventListener("click", function (e) {
        if (e.target.closest("[data-move-process]") || e.target.closest("[data-move-done]") || e.target.closest("[data-postpone-id]")) return;
        var found = state.solicitudes.find(function (x) { return x.id === id; });
        if (!found) return;
        if (canEdit) {
          if (found.status === "entregada") openEntregadaFichaModal(state, found, handlers);
          else handlers.openSolicitudModal(found.tipo, found);
        } else {
          openPublicDetailModal(found, handlers);
        }
      });
    });

    if (canEdit) {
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
          if (found) handlers.openMoveToProcess(found, false);
        });
      });

      container.querySelectorAll("[data-postpone-id]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          var found = state.solicitudes.find(function (x) { return x.id === btn.getAttribute("data-postpone-id"); });
          if (found) handlers.openMoveToProcess(found, true);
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
  }

  function buildGpsActionBarHtml(s, jumpBtnId) {
    var nav = utils.buildNavigationUrls(s.lat, s.lng);
    return (
      '<div class="ficha-nav-bar">' +
      '  <div>' +
      '    <div class="field-label" style="margin:0;color:#0e7490;">Cómo llegar al punto exacto</div>' +
      '    <div style="font-size:11.5px;font-weight:700;color:#475569;margin-top:2px;">📍 ' + utils.escapeHtml(s.colonia_canton) + " (" + nav.coordsText + ")</div>" +
      "  </div>" +
      '  <div class="ficha-nav-actions">' +
      '    <a href="' + nav.googleMaps + '" target="_blank" rel="noreferrer" class="btn btn-gmaps" style="padding:8px 12px;">🗺️ Google Maps</a>' +
      '    <a href="' + nav.waze + '" target="_blank" rel="noreferrer" class="btn btn-waze" style="padding:8px 12px;">🚗 Waze</a>' +
      (jumpBtnId ? '    <button type="button" id="' + jumpBtnId + '" class="btn btn-primary" style="padding:8px 12px;">📍 Ver en Mapa GIS</button>' : "") +
      "  </div>" +
      "</div>"
    );
  }

  function openPublicDetailModal(s, handlers) {
    var modalRoot = document.getElementById("modal-root");
    var sem = utils.getSemaphoreMeta(s.received_at, s.delivered_at);
    var statusLabel = s.tipo === "bacheo"
      ? (s.status === "entregada" ? "✓ BACHEO FINALIZADO" : "PROGRAMADO / EN PROCESO")
      : s.status.replace("_", " ").toUpperCase();
    var statusBadgeClass = s.status === "entregada" ? "badge-verde" : s.status === "en_proceso" ? "badge-amarillo" : "badge-sky";
    var impactText = s.tipo === "comunidad"
      ? (s.households_count || 0) + " hogares · " + (s.benefited_people_count || 0) + " personas beneficiadas"
      : s.tipo === "bacheo"
        ? (s.households_count || 0) + " viviendas beneficiadas"
        : (s.adult_voters_count || 0) + " votos mayores de edad";
    var tipoBadge = s.tipo === "comunidad" ? "COMUNIDAD" : s.tipo === "familia" ? "FAMILIA" : "🛣️ BACHEO";

    modalRoot.innerHTML =
      '<div class="modal-backdrop" id="pub-det-backdrop">' +
      '  <div class="glass-strong modal-box" style="max-width:680px;display:flex;flex-direction:column;gap:14px;">' +
      '    <div class="ficha-hero">' +
      "      <div>" +
      '        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">' +
      '          <span class="badge badge-dark">' + utils.escapeHtml(s.code) + "</span>" +
      '          <span class="badge ' + (s.tipo === "bacheo" ? "badge-amarillo" : "badge-sky") + '">' + tipoBadge + "</span>" +
      (s.tipo !== "bacheo"
        ? '          <span class="badge ' + (s.origin_type === "consejo" ? "badge-purple" : "badge-sky") + '">' + (s.origin_type === "consejo" ? "CONSEJO" : "ESTRUCTURA") + "</span>"
        : "") +
      '          <span class="badge ' + statusBadgeClass + '">' + utils.escapeHtml(statusLabel) + "</span>" +
      (s.tipo !== "bacheo" ? '          <span class="badge ' + sem.badgeClass + '">' + utils.escapeHtml(sem.label) + "</span>" : "") +
      (s.sara_zelaya_present ? '          <span class="badge badge-sara"><span class="sara-dot"></span>Sara Zelaya</span>' : "") +
      "        </div>" +
      '        <h3 style="font-size:21px;font-weight:800;margin-top:10px;color:#0f172a;line-height:1.25;">' + utils.escapeHtml(s.title) + "</h3>" +
      '        <p style="font-size:12.5px;font-weight:700;color:#475569;margin-top:4px;">📍 ' + utils.escapeHtml(s.colonia_canton) + " · Radio de cobertura " + s.radius_meters + " m</p>" +
      "      </div>" +
      '      <button type="button" id="pub-det-x" class="btn btn-soft" style="padding:7px 11px;">✕</button>' +
      "    </div>" +
      '    <div class="ficha-stat-grid">' +
      '      <div class="sub-card">' +
      '        <div class="field-label">Alcance e Impacto</div>' +
      '        <div style="font-size:14px;font-weight:800;color:#0f172a;">' + utils.escapeHtml(impactText) + "</div>" +
      (s.is_voting_center
        ? '<div style="font-size:12px;font-weight:700;color:#0e7490;margin-top:6px;">🗳️ Centro de Votación: ' + utils.escapeHtml(s.voting_center_name || "Sí") + "</div>"
        : "") +
      "      </div>" +
      '      <div class="sub-card">' +
      '        <div class="field-label">' + (s.tipo === "bacheo" ? "Coordinación y Agenda" : "Gestión y Fechas") + "</div>" +
      (s.gestor_nombre
        ? '<div style="font-size:12.5px;font-weight:700;color:#0f172a;">' + (s.tipo === "bacheo" ? "Coordinó: " : "Gestionó: ") + utils.escapeHtml(s.gestor_nombre) + "</div>"
        : "") +
      '        <div style="font-size:11.5px;color:#475569;margin-top:4px;">📥 Registro: ' + utils.formatDateTime12h(s.received_at) + "</div>" +
      (s.scheduled_delivery_at
        ? '<div style="font-size:11.5px;color:#0891b2;font-weight:700;margin-top:3px;">📅 Programada: ' + utils.formatDateTime12h(s.scheduled_delivery_at) + "</div>"
        : "") +
      (s.delivered_at
        ? '<div style="font-size:11.5px;color:#059669;font-weight:700;margin-top:3px;">✅ Finalizada: ' + utils.formatDateTime12h(s.delivered_at) + "</div>"
        : "") +
      "      </div>" +
      "    </div>" +
      '    <div class="sub-card">' +
      '      <div class="field-label">Materiales Asignados / Utilizados</div>' +
      '      <div style="font-size:13.5px;font-weight:700;color:#0f172a;">' + utils.escapeHtml(utils.formatMaterials(s)) + "</div>" +
      "    </div>" +
      buildGpsActionBarHtml(s, "pub-jump-gis") +
      '    <div style="display:flex;justify-content:flex-end;">' +
      '      <button type="button" id="pub-det-close-btn" class="btn btn-soft">Cerrar Ficha</button>' +
      "    </div>" +
      "  </div>" +
      "</div>";

    function close() {
      modalRoot.innerHTML = "";
    }
    document.getElementById("pub-det-x").addEventListener("click", close);
    document.getElementById("pub-det-close-btn").addEventListener("click", close);
    document.getElementById("pub-det-backdrop").addEventListener("click", function (e) {
      if (e.target.id === "pub-det-backdrop") close();
    });
    var jumpBtn = document.getElementById("pub-jump-gis");
    if (jumpBtn) {
      jumpBtn.addEventListener("click", function () {
        close();
        if (handlers && handlers.focusOnGis) handlers.focusOnGis(s.id);
      });
    }
  }

  function renderGisView(container, state, handlers) {
    var canEdit = Boolean(state.profile);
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
      ["all", "comunidad", "familia", "bacheo"]
        .map(function (t) {
          return (
            '<button type="button" data-gis-tipo="' + t + '" class="pill-btn ' + (state.gisTipo === t ? "active" : "") + '">' +
            (t === "all" ? "Todas" : t === "comunidad" ? "Comunidades" : t === "familia" ? "Familias" : "Bacheo") +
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
                '    <span style="color:' + (over ? "#ef4444" : "#0891b2") + ';">' + pair[1] + " / 5 mes</span>" +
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
      '          <div><span style="display:inline-block;width:10px;height:10px;border-radius:999px;background:#06b6d4;margin-right:6px;"></span>Cyan: Bacheo Programado</div>' +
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

    gis.renderOverview("gis-overview-map", visible, canEdit, function (sol) {
      if (canEdit) {
        if (sol.status === "entregada") openEntregadaFichaModal(state, sol, handlers);
        else handlers.openSolicitudModal(sol.tipo, sol);
      } else {
        openPublicDetailModal(sol, handlers);
      }
    }, state.focusSolicitudId);
    state.focusSolicitudId = null;
  }

  function renderCalendarView(container, state, handlers) {
    var canEdit = Boolean(state.profile);
    var activeEvents = state.calendarEvents.filter(function (e) { return e.sync_status !== "cancelado"; });
    var events = state.calOnlySara
      ? activeEvents.filter(function (e) { return e.sara_zelaya_present; })
      : activeEvents;

    var platform = utils.detectDevicePlatform();
    var feedHost = cfg.SUPABASE_URL.replace(/^https?:\/\//, "");
    var feedPath = "/functions/v1/calendar-feed/agenda-ni.ics";
    var liveFeedHttps = cfg.SUPABASE_URL + feedPath;
    var liveFeedWebcal = "webcal://" + feedHost + feedPath;
    var googleCidUrl = "https://calendar.google.com/calendar/r?cid=" + encodeURIComponent(liveFeedHttps);

    var store = window.SistemaNI.safeStorage;
    var iosConnected = store.getItem("sni_cal_iphone_connected") === "1";
    var androidConnected = store.getItem("sni_cal_android_connected") === "1";
    var pcLocalConnected = store.getItem("sni_cal_pc_local_connected") === "1";
    var pcGcalConnected = store.getItem("sni_cal_pc_gcal_connected") === "1";
    var feedCopied = store.getItem("sni_cal_feed_copied") === "1";

    var headerTitle = "Calendario de Entregas";
    var headerSub = "Conexión directa con tu calendario local y alarma automática 5 horas antes";
    var connectControlsHtml = "";
    var infoBannerHtml = "";

    if (platform.os === "ios") {
      headerTitle = "Calendario de Entregas · iPhone";
      headerSub = "Conexión directa a Apple Calendar con alarma automática 5 horas antes";
      connectControlsHtml =
        '      <button id="btn-cal-sara" type="button" class="btn ' + (state.calOnlySara ? "btn-emerald" : "btn-soft") + '"><span class="sara-dot"></span>Solo Sara Zelaya</button>' +
        '      <a id="btn-connect-ios" href="' + liveFeedWebcal + '" class="btn ' + (iosConnected ? "btn-connected" : "btn-cyan") + '">' + (iosConnected ? "✓ Conectado al Calendario" : "📲 Conectar Calendario") + "</a>";
      infoBannerHtml =
        '  <div class="alert alert-info" style="margin-top:14px;">' +
        '    <div>📱 <strong>iPhone / iPad detectado:</strong> Toca <strong>Conectar Calendario</strong> una sola vez para suscribirte al feed oficial vigente. No necesitas volver a conectarte cuando se agreguen nuevas actividades o bacheos: tu iPhone se actualiza solo según <strong>Ajustes → Calendario → Cuentas → Obtener datos</strong> (recomendado: <strong>Cada 15 minutos</strong>) o al deslizar hacia abajo dentro de <strong>Calendarios</strong>.</div>' +
        '    <div style="margin-top:8px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;">' +
        '      <button id="btn-copy-feed-fallback" type="button" class="btn btn-soft" style="padding:5px 10px;font-size:11.5px;">🔗 Si abriste desde WhatsApp/Instagram y no abrió, copiar enlace</button>' +
        '      <span id="copy-feed-ok" class="hidden" style="color:#065f46;font-weight:800;font-size:12px;">¡Enlace copiado! Pégalo en Ajustes → Calendario → Cuentas → Añadir cuenta → Otra → Añadir calendario suscrito.</span>' +
        "    </div>" +
        "  </div>";
    } else if (platform.os === "android") {
      headerTitle = "Calendario de Entregas · Android";
      headerSub = "Conexión directa a tu calendario con alarma 5 horas antes";
      connectControlsHtml =
        '      <button id="btn-cal-sara" type="button" class="btn ' + (state.calOnlySara ? "btn-emerald" : "btn-soft") + '"><span class="sara-dot"></span>Solo Sara Zelaya</button>' +
        '      <button id="btn-connect-android" type="button" class="btn ' + (androidConnected ? "btn-connected" : "btn-sky") + '">' + (androidConnected ? "✓ Conectado al Calendario" : "📅 Conectar Calendario") + "</button>";
      infoBannerHtml =
        '  <div class="alert alert-info" style="margin-top:14px;">' +
        '    <div>🤖 <strong>Android detectado:</strong> Toca <strong>Conectar Calendario</strong> para copiar el enlace vivo de suscripción y abrir Google Calendar directamente.</div>' +
        '    <div id="android-guide-box" class="' + (androidConnected ? "" : "hidden") + '" style="margin-top:10px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.72);border:1px solid rgba(14,165,233,0.28);font-size:12px;color:#0f172a;">' +
        '      <div id="copy-feed-ok" style="color:#065f46;font-weight:800;margin-bottom:6px;">✓ Enlace de suscripción copiado al portapapeles.</div>' +
        '      <div style="line-height:1.5;">1. Si Google Calendar no muestra el botón <strong>Añadir</strong> automáticamente, abre el menú <strong>⋮</strong> en Chrome y activa <strong>Sitio para computadora</strong>, ve a <strong>Otros calendarios (+) → Desde URL</strong> y pega el enlace.<br>2. Si usas un calendario local en Android (Outlook / Samsung / ICSx⁵), puedes probar <a href="' + liveFeedWebcal + '" style="color:#0369a1;font-weight:800;text-decoration:underline;">abrir protocolo local aquí</a> o <button id="btn-copy-feed-fallback" type="button" style="color:#0369a1;font-weight:800;text-decoration:underline;background:none;border:none;padding:0;cursor:pointer;">copiar el enlace manualmente</button>.</div>' +
        "    </div>" +
        "  </div>";
    } else {
      var isMac = platform.pcKind === "mac";
      headerTitle = "Calendario de Entregas · PC (" + platform.label + ")";
      headerSub = "Conecta la agenda en tiempo real en tu computadora con alarma 5 horas antes";
      connectControlsHtml =
        '      <button id="btn-cal-sara" type="button" class="btn ' + (state.calOnlySara ? "btn-emerald" : "btn-soft") + '"><span class="sara-dot"></span>Solo Sara Zelaya</button>' +
        (isMac
          ? '      <a id="btn-connect-pc-local" href="' + liveFeedWebcal + '" class="btn ' + (pcLocalConnected ? "btn-connected" : "btn-cyan") + '">' + (pcLocalConnected ? "✓ Conectado a Apple Calendar" : "💻 Conectar en Apple Calendar") + "</a>" +
            '      <a id="btn-connect-pc-gcal" href="' + googleCidUrl + '" target="_blank" rel="noreferrer" class="btn ' + (pcGcalConnected ? "btn-connected" : "btn-sky") + '">' + (pcGcalConnected ? "✓ Conectado a Google Calendar" : "📅 Conectar en Google Calendar") + "</a>"
          : '      <a id="btn-connect-pc-gcal" href="' + googleCidUrl + '" target="_blank" rel="noreferrer" class="btn ' + (pcGcalConnected ? "btn-connected" : "btn-sky") + '">' + (pcGcalConnected ? "✓ Conectado a Google Calendar" : "📅 Conectar con Google Calendar") + "</a>" +
            '      <a id="btn-connect-pc-local" href="' + liveFeedWebcal + '" class="btn ' + (pcLocalConnected ? "btn-connected" : "btn-cyan") + '">' + (pcLocalConnected ? "✓ Conectado en App Local" : "💻 Conectar en Outlook / App Local") + "</a>") +
        '      <button id="btn-copy-feed" type="button" class="btn ' + (feedCopied ? "btn-connected" : "btn-soft") + '">' + (feedCopied ? "✓ URL Copiada" : "🔗 Copiar URL") + "</button>";
      infoBannerHtml =
        '  <div class="alert alert-info" style="margin-top:14px;">💻 <strong>PC (' + utils.escapeHtml(platform.label) + ') detectada:</strong> Puedes conectar la agenda en 1 clic con <strong>Google Calendar</strong>, vincularla directamente en tu aplicación local (<strong>' + (isMac ? "Apple Calendar" : "Outlook / Calendario") + '</strong> vía <code>webcal://</code>) o copiar la URL oficial para cualquier cliente de escritorio. <span id="copy-feed-ok" class="hidden" style="color:#065f46;font-weight:800;margin-left:6px;">¡URL copiada al portapapeles!</span></div>';
    }

    container.innerHTML =
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      "    <div>" +
      '      <h1 style="font-size:22px;font-weight:800;">' + headerTitle + "</h1>" +
      '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">' + headerSub + "</p>" +
      "    </div>" +
      '    <div style="display:flex;flex-wrap:wrap;gap:8px;">' +
      connectControlsHtml +
      "    </div>" +
      "  </div>" +
      infoBannerHtml +
      (state.calOnlySara && activeEvents.length > events.length
        ? '<div class="alert alert-warning" style="margin-top:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">' +
          '  <span>Filtro <strong>Solo Sara Zelaya</strong> activo: se están ocultando ' + (activeEvents.length - events.length) + " actividad(es) programada(s) (como bacheos o entregas sin Sara Zelaya).</span>" +
          '  <button id="btn-cal-show-all" type="button" class="btn btn-soft" style="padding:5px 10px;font-size:11.5px;">Ver todas las actividades</button>' +
          "</div>"
        : "") +
      '  <div style="display:flex;flex-direction:column;gap:12px;margin-top:16px;">' +
      (events.length === 0
        ? '<div class="sub-card" style="text-align:center;padding:34px;color:#64748b;font-weight:700;">No hay entregas activas programadas aún.</div>'
        : events
            .map(function (ev) {
              var evConnected =
                store.getItem("sni_cal_ev_" + ev.id) === "1" ||
                ev.sync_status === "sincronizado" ||
                ev.sync_status === "confirmado";
              var linkedSol = (state.solicitudes || []).find(function (s) { return s.id === ev.solicitud_id; });
              var evTipo = linkedSol ? linkedSol.tipo : ((ev.title || "").indexOf("[BACHEO]") !== -1 ? "bacheo" : "comunidad");
              var evTipoLabel = evTipo === "bacheo" ? "🛣️ BACHEO" : (evTipo === "familia" ? "👨‍👩‍👧‍👦 FAMILIA" : "🏘️ COMUNIDAD");
              var evTipoClass = evTipo === "bacheo" ? "badge-amarillo" : "badge-sky";
              return (
                '<div class="glass-strong" style="padding:18px;border-radius:20px;border-left:5px solid ' + (ev.sara_zelaya_present ? "#22c55e" : "#06b6d4") + ';display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:center;">' +
                '  <div style="flex:1;min-width:250px;">' +
                '    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">' +
                '      <span class="badge ' + evTipoClass + '">' + evTipoLabel + "</span>" +
                (ev.sara_zelaya_present ? '<span class="badge badge-sara"><span class="sara-dot"></span>Sara Zelaya</span>' : "") +
                '      <span class="badge badge-rojo">🚨 Alarma Crítica 5h antes</span>' +
                '      <span class="badge ' + (evConnected ? "badge-verde" : "badge-sky") + '">' + (evConnected ? "CONECTADO · " : "") + utils.escapeHtml(ev.sync_status.toUpperCase()) + "</span>" +
                "    </div>" +
                '    <h3 style="font-size:15px;font-weight:800;">' + utils.escapeHtml(ev.title) + "</h3>" +
                '    <p style="font-size:12px;font-weight:700;color:#475569;margin-top:3px;">' + utils.formatDateTime12h(ev.start_at, "full") + "</p>" +
                '    <p style="font-size:12px;color:#64748b;margin-top:2px;">📍 ' + utils.escapeHtml(ev.location_text) + "</p>" +
                '    <pre style="white-space:pre-wrap;font-family:inherit;font-size:11.5px;background:rgba(255,255,255,0.75);padding:10px;border-radius:12px;margin-top:8px;color:#334155;">' + utils.escapeHtml(ev.description) + "</pre>" +
                "  </div>" +
                (canEdit
                  ? '  <div style="display:flex;flex-direction:column;gap:8px;min-width:205px;">' +
                    '    <button type="button" data-confirm-sync="' + ev.id + '" class="btn ' + (evConnected ? "btn-connected" : "btn-emerald-soft") + '">' + (evConnected ? "✓ Sincronizado" : "✓ Confirmar Sincronizado") + "</button>" +
                    "  </div>"
                  : "") +
                "</div>"
              );
            })
            .join("")) +
      "  </div>" +
      "</div>";

    document.getElementById("btn-cal-sara").addEventListener("click", handlers.toggleCalSara);
    var calShowAllBtn = document.getElementById("btn-cal-show-all");
    if (calShowAllBtn) {
      calShowAllBtn.addEventListener("click", handlers.toggleCalSara);
    }

    var iosBtn = document.getElementById("btn-connect-ios");
    if (iosBtn) {
      iosBtn.addEventListener("click", function () {
        store.setItem("sni_cal_iphone_connected", "1");
        setTimeout(function () { handlers.rerender(); }, 200);
      });
    }

    var androidBtn = document.getElementById("btn-connect-android");
    if (androidBtn) {
      androidBtn.addEventListener("click", function () {
        store.setItem("sni_cal_android_connected", "1");
        utils.copyToClipboard(liveFeedHttps).catch(function () {});
        window.open(googleCidUrl, "_blank", "noopener");
        var guide = document.getElementById("android-guide-box");
        if (guide) guide.classList.remove("hidden");
        setTimeout(function () { handlers.rerender(); }, 250);
      });
    }

    var pcLocalBtn = document.getElementById("btn-connect-pc-local");
    if (pcLocalBtn) {
      pcLocalBtn.addEventListener("click", function () {
        store.setItem("sni_cal_pc_local_connected", "1");
        setTimeout(function () { handlers.rerender(); }, 200);
      });
    }

    var pcGcalBtn = document.getElementById("btn-connect-pc-gcal");
    if (pcGcalBtn) {
      pcGcalBtn.addEventListener("click", function () {
        store.setItem("sni_cal_pc_gcal_connected", "1");
        setTimeout(function () { handlers.rerender(); }, 200);
      });
    }

    var copyFeedBtn = document.getElementById("btn-copy-feed");
    if (copyFeedBtn) {
      copyFeedBtn.addEventListener("click", function () {
        store.setItem("sni_cal_feed_copied", "1");
        utils
          .copyToClipboard(liveFeedHttps)
          .then(function () {
            handlers.rerender();
            var ok = document.getElementById("copy-feed-ok");
            if (ok) ok.classList.remove("hidden");
          })
          .catch(function () {
            window.prompt("Copia este enlace de calendario:", liveFeedHttps);
            handlers.rerender();
          });
      });
    }

    var copyFallbackBtn = document.getElementById("btn-copy-feed-fallback");
    if (copyFallbackBtn) {
      copyFallbackBtn.addEventListener("click", function () {
        utils
          .copyToClipboard(liveFeedHttps)
          .then(function () {
            var ok = document.getElementById("copy-feed-ok");
            if (ok) ok.classList.remove("hidden");
          })
          .catch(function () {
            window.prompt("Copia este enlace de calendario:", liveFeedHttps);
          });
      });
    }

    container.querySelectorAll("[data-confirm-sync]").forEach(function (el) {
      el.addEventListener("click", function () {
        var evId = el.getAttribute("data-confirm-sync");
        store.setItem("sni_cal_ev_" + evId, "1");
        api.updateCalendarSyncStatus(evId, "confirmado").then(handlers.refresh);
      });
    });
  }

  function renderEstructuraView(container, state, handlers) {
    var canEdit = Boolean(state.profile);
    var members = state.estructura || [];

    container.innerHTML =
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      "    <div>" +
      '      <h1 style="font-size:22px;font-weight:800;">Estructura Territorial · Santiago de María</h1>' +
      '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">Equipo organizativo, cargos y coordinación territorial (Vista Pública)</p>' +
      "    </div>" +
      (canEdit ? '<button id="btn-new-member" type="button" class="btn btn-primary">+ Agregar Integrante</button>' : "") +
      "  </div>" +
      '  <div class="estructura-grid">' +
      (members.length === 0
        ? '<div class="sub-card">Sin integrantes registrados aún.</div>'
        : members
            .map(function (m) {
              var initials = (m.full_name || "NI")
                .split(" ")
                .slice(0, 2)
                .map(function (p) { return p[0] || ""; })
                .join("")
                .toUpperCase();
              return (
                '<article class="glass-strong member-card">' +
                '  <div class="member-avatar" data-initials="' + utils.escapeHtml(initials) + '">' +
                (m.photo_url
                  ? '<img src="' + utils.escapeHtml(m.photo_url) + '" alt="' + utils.escapeHtml(m.full_name) + '" onerror="this.parentElement.textContent=this.parentElement.getAttribute(\'data-initials\')" />'
                  : utils.escapeHtml(initials)) +
                "  </div>" +
                '  <span class="badge badge-sky">' + utils.escapeHtml(m.area || "Estructura") + "</span>" +
                '  <h3 style="font-size:16px;font-weight:800;">' + utils.escapeHtml(m.full_name) + "</h3>" +
                '  <p style="font-size:12.5px;font-weight:700;color:#0891b2;">' + utils.escapeHtml(m.cargo) + "</p>" +
                (m.bio ? '<p style="font-size:11.5px;color:#64748b;line-height:1.45;">' + utils.escapeHtml(m.bio) + "</p>" : "") +
                (canEdit ? '<button type="button" data-edit-member="' + m.id + '" class="btn btn-soft" style="margin-top:6px;padding:6px 12px;">Editar / Foto</button>' : "") +
                "</article>"
              );
            })
            .join("")) +
      "  </div>" +
      "</div>";

    if (canEdit) {
      document.getElementById("btn-new-member").addEventListener("click", function () {
        openEstructuraModal(null, handlers.refresh);
      });
      container.querySelectorAll("[data-edit-member]").forEach(function (b) {
        b.addEventListener("click", function () {
          var m = members.find(function (x) { return x.id === b.getAttribute("data-edit-member"); });
          if (m) openEstructuraModal(m, handlers.refresh);
        });
      });
    }
  }

  function openEstructuraModal(existing, onSaved) {
    var modalRoot = document.getElementById("modal-root");
    modalRoot.innerHTML =
      '<div class="modal-backdrop">' +
      '  <div class="glass-strong modal-box modal-box-sm">' +
      '    <div style="display:flex;justify-content:space-between;align-items:center;">' +
      '      <h3 style="font-size:18px;font-weight:800;">' + (existing ? "Editar Integrante" : "Nuevo Integrante de Estructura") + "</h3>" +
      '      <button type="button" id="est-x" class="btn btn-soft" style="padding:6px 10px;">✕</button>' +
      "    </div>" +
      '    <form id="est-form" style="margin-top:16px;display:flex;flex-direction:column;gap:12px;">' +
      '      <div><label class="field-label">Nombre Completo *</label><input id="est-name" type="text" required class="input-glass" value="' + utils.escapeHtml(existing ? existing.full_name : "") + '" /></div>' +
      '      <div><label class="field-label">Cargo / Rol *</label><input id="est-cargo" type="text" required class="input-glass" value="' + utils.escapeHtml(existing ? existing.cargo : "") + '" /></div>' +
      '      <div class="grid-2">' +
      '        <div><label class="field-label">Área</label><input id="est-area" type="text" class="input-glass" value="' + utils.escapeHtml(existing ? existing.area : "Estructura Territorial") + '" /></div>' +
      '        <div><label class="field-label">Orden</label><input id="est-order" type="number" min="1" class="input-glass" value="' + (existing ? existing.display_order : 10) + '" /></div>' +
      "      </div>" +
      '      <div><label class="field-label">Descripción breve</label><textarea id="est-bio" rows="2" class="input-glass">' + utils.escapeHtml(existing && existing.bio ? existing.bio : "") + "</textarea></div>" +
      '      <div><label class="field-label">Fotografía (se optimiza automáticamente)</label><input id="est-photo" type="file" accept="image/*" class="input-glass" /></div>' +
      '      <div id="est-err" class="alert alert-danger hidden"></div>' +
      '      <div style="display:flex;justify-content:flex-end;gap:8px;">' +
      '        <button type="button" id="est-cancel" class="btn btn-soft">Cancelar</button>' +
      '        <button type="submit" id="est-save" class="btn btn-primary">Guardar</button>' +
      "      </div>" +
      "    </form>" +
      "  </div>" +
      "</div>";

    function close() { modalRoot.innerHTML = ""; }
    document.getElementById("est-x").addEventListener("click", close);
    document.getElementById("est-cancel").addEventListener("click", close);

    document.getElementById("est-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var saveBtn = document.getElementById("est-save");
      saveBtn.disabled = true;
      var payload = {
        full_name: document.getElementById("est-name").value.trim(),
        cargo: document.getElementById("est-cargo").value.trim(),
        area: document.getElementById("est-area").value.trim(),
        display_order: Number(document.getElementById("est-order").value) || 100,
        bio: document.getElementById("est-bio").value.trim()
      };
      var file = document.getElementById("est-photo").files[0] || null;
      var req = existing ? api.updateEstructuraMember(existing.id, payload, file) : api.createEstructuraMember(payload, file);
      req
        .then(function () { close(); onSaved(); })
        .catch(function (err) {
          var er = document.getElementById("est-err");
          er.textContent = err.message;
          er.classList.remove("hidden");
          saveBtn.disabled = false;
        });
    });
  }

  function renderInventarioView(container, state, handlers) {
    if (!state.profile) {
      container.innerHTML = '<div class="glass panel alert alert-danger">Inicia sesión como Administrador o Superadmin para acceder al Inventario.</div>';
      return;
    }

    var items = state.inventoryItems || [];
    var movements = state.inventoryMovements || [];

    container.innerHTML =
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      "    <div>" +
      '      <h1 style="font-size:22px;font-weight:800;">Inventario de Materiales</h1>' +
      '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">Control de ingresos, egresos y existencias (Bolsas de Asfalto, Cemento, Láminas, Lámparas y nuevos materiales)</p>' +
      "    </div>" +
      '    <button id="btn-new-inv-item" type="button" class="btn btn-primary">+ Agregar Nuevo Material</button>' +
      "  </div>" +
      (state.invMsg ? '<div class="alert alert-success" style="margin-top:12px;">' + utils.escapeHtml(state.invMsg) + "</div>" : "") +
      (state.invErr ? '<div class="alert alert-danger" style="margin-top:12px;">' + utils.escapeHtml(state.invErr) + "</div>" : "") +
      '  <div class="inventory-grid">' +
      items
        .map(function (it) {
          var low = it.stock_current <= it.min_alert;
          return (
            '<div class="glass-strong" style="padding:18px;border-radius:22px;display:flex;flex-direction:column;gap:10px;">' +
            '  <div style="display:flex;justify-content:space-between;align-items:center;">' +
            '    <span class="badge ' + (it.is_base ? "badge-sky" : "badge-indigo") + '">' + (it.is_base ? "Base" : "Adicional") + "</span>" +
            '    <span class="badge ' + (low ? "badge-rojo" : "badge-verde") + '">' + (low ? "Stock Bajo" : "Disponible") + "</span>" +
            "  </div>" +
            '  <h3 style="font-size:16px;font-weight:800;">' + utils.escapeHtml(it.name) + "</h3>" +
            '  <div style="font-size:28px;font-weight:800;color:' + (low ? "#ef4444" : "#0891b2") + ';">' + it.stock_current + ' <span style="font-size:13px;color:#64748b;font-weight:700;">' + utils.escapeHtml(it.unit) + "</span></div>" +
            '  <div class="grid-2">' +
            '    <button type="button" data-inv-mov="ingreso" data-inv-id="' + it.id + '" class="btn btn-emerald-soft">+ Ingreso</button>' +
            '    <button type="button" data-inv-mov="egreso" data-inv-id="' + it.id + '" class="btn btn-danger-soft">- Egreso</button>' +
            "  </div>" +
            "</div>"
          );
        })
        .join("") +
      "  </div>" +
      "</div>" +
      '<div class="glass panel">' +
      '  <h2 class="field-label" style="font-size:13px;margin-bottom:12px;">Historial Reciente de Movimientos</h2>' +
      '  <div class="table-wrap">' +
      "    <table>" +
      "      <thead><tr><th>Fecha</th><th>Material</th><th>Movimiento</th><th>Cantidad</th><th>Motivo</th></tr></thead>" +
      "      <tbody>" +
      (movements.length === 0
        ? '<tr><td colspan="5" style="text-align:center;color:#64748b;">Sin movimientos registrados todavía.</td></tr>'
        : movements
            .map(function (mv) {
              var itemName = (mv.inventory_items && mv.inventory_items.name) || "Material";
              var unit = (mv.inventory_items && mv.inventory_items.unit) || "";
              return (
                "<tr>" +
                '<td style="white-space:nowrap;color:#64748b;">' + utils.formatDateTime12h(mv.created_at) + "</td>" +
                '<td style="font-weight:800;">' + utils.escapeHtml(itemName) + "</td>" +
                '<td><span class="badge ' + (mv.movement_type === "ingreso" ? "badge-verde" : "badge-rojo") + '">' + mv.movement_type.toUpperCase() + "</span></td>" +
                '<td style="font-weight:800;">' + (mv.movement_type === "ingreso" ? "+" : "-") + mv.quantity + " " + utils.escapeHtml(unit) + "</td>" +
                "<td>" + utils.escapeHtml(mv.reason) + "</td>" +
                "</tr>"
              );
            })
            .join("")) +
      "      </tbody>" +
      "    </table>" +
      "  </div>" +
      "</div>";

    document.getElementById("btn-new-inv-item").addEventListener("click", function () {
      openNewMaterialModal(handlers.refresh);
    });

    container.querySelectorAll("[data-inv-mov]").forEach(function (b) {
      b.addEventListener("click", function () {
        var item = items.find(function (x) { return x.id === b.getAttribute("data-inv-id"); });
        if (item) openMovementModal(item, b.getAttribute("data-inv-mov"), handlers.refresh);
      });
    });
  }

  function openNewMaterialModal(onSaved) {
    var modalRoot = document.getElementById("modal-root");
    modalRoot.innerHTML =
      '<div class="modal-backdrop">' +
      '  <div class="glass-strong modal-box modal-box-sm">' +
      '    <div style="display:flex;justify-content:space-between;align-items:center;">' +
      '      <h3 style="font-size:18px;font-weight:800;">Agregar Nuevo Material</h3>' +
      '      <button type="button" id="nm-x" class="btn btn-soft" style="padding:6px 10px;">✕</button>' +
      "    </div>" +
      '    <form id="nm-form" style="margin-top:16px;display:flex;flex-direction:column;gap:12px;">' +
      '      <div><label class="field-label">Nombre del Material *</label><input id="nm-name" type="text" required class="input-glass" placeholder="Ej. Víveres, Tubería PVC, Pintura..." /></div>' +
      '      <div class="grid-3">' +
      '        <div><label class="field-label">Unidad</label><input id="nm-unit" type="text" class="input-glass" value="unidades" /></div>' +
      '        <div><label class="field-label">Stock Inicial</label><input id="nm-stock" type="text" inputmode="numeric" placeholder="0" class="input-glass" /></div>' +
      '        <div><label class="field-label">Alerta Mín.</label><input id="nm-min" type="text" inputmode="numeric" placeholder="10" class="input-glass" /></div>' +
      "      </div>" +
      '      <div id="nm-err" class="alert alert-danger hidden"></div>' +
      '      <div style="display:flex;justify-content:flex-end;gap:8px;">' +
      '        <button type="button" id="nm-cancel" class="btn btn-soft">Cancelar</button>' +
      '        <button type="submit" id="nm-save" class="btn btn-primary">Guardar Material</button>' +
      "      </div>" +
      "    </form>" +
      "  </div>" +
      "</div>";

    utils.bindCleanNumeric(document.getElementById("nm-stock"));
    utils.bindCleanNumeric(document.getElementById("nm-min"));
    function close() { modalRoot.innerHTML = ""; }
    document.getElementById("nm-x").addEventListener("click", close);
    document.getElementById("nm-cancel").addEventListener("click", close);

    document.getElementById("nm-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var saveBtn = document.getElementById("nm-save");
      saveBtn.disabled = true;
      api
        .inventoryCreateItem(
          document.getElementById("nm-name").value,
          document.getElementById("nm-unit").value,
          Number(document.getElementById("nm-stock").value) || 0,
          Number(document.getElementById("nm-min").value) || 10
        )
        .then(function () { close(); onSaved(); })
        .catch(function (err) {
          var er = document.getElementById("nm-err");
          er.textContent = err.message;
          er.classList.remove("hidden");
          saveBtn.disabled = false;
        });
    });
  }

  function openMovementModal(item, type, onSaved) {
    var modalRoot = document.getElementById("modal-root");
    modalRoot.innerHTML =
      '<div class="modal-backdrop">' +
      '  <div class="glass-strong modal-box modal-box-sm">' +
      '    <div style="display:flex;justify-content:space-between;align-items:center;">' +
      '      <h3 style="font-size:18px;font-weight:800;">' + (type === "ingreso" ? "Ingreso" : "Egreso") + " · " + utils.escapeHtml(item.name) + "</h3>" +
      '      <button type="button" id="mv-x" class="btn btn-soft" style="padding:6px 10px;">✕</button>' +
      "    </div>" +
      '    <p style="font-size:12px;color:#64748b;margin-top:4px;">Stock actual: <strong>' + item.stock_current + " " + utils.escapeHtml(item.unit) + "</strong></p>" +
      '    <form id="mv-form" style="margin-top:16px;display:flex;flex-direction:column;gap:12px;">' +
      '      <div><label class="field-label">Cantidad (' + utils.escapeHtml(item.unit) + ") *</label><input id=\"mv-qty\" type=\"text\" inputmode=\"numeric\" placeholder=\"0\" required class=\"input-glass\" /></div>" +
      '      <div><label class="field-label">Motivo / Referencia *</label><input id="mv-reason" type="text" required class="input-glass" placeholder="' + (type === "ingreso" ? "Compra / Donación recibida" : "Entrega comunitaria / familiar") + '" /></div>' +
      '      <div id="mv-err" class="alert alert-danger hidden"></div>' +
      '      <div style="display:flex;justify-content:flex-end;gap:8px;">' +
      '        <button type="button" id="mv-cancel" class="btn btn-soft">Cancelar</button>' +
      '        <button type="submit" id="mv-save" class="btn btn-primary">Registrar ' + (type === "ingreso" ? "Ingreso" : "Egreso") + "</button>" +
      "      </div>" +
      "    </form>" +
      "  </div>" +
      "</div>";

    var qtyEl = document.getElementById("mv-qty");
    utils.bindCleanNumeric(qtyEl);
    qtyEl.focus();
    function close() { modalRoot.innerHTML = ""; }
    document.getElementById("mv-x").addEventListener("click", close);
    document.getElementById("mv-cancel").addEventListener("click", close);

    document.getElementById("mv-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var saveBtn = document.getElementById("mv-save");
      saveBtn.disabled = true;
      api
        .inventoryAddMovement(item.id, type, Number(qtyEl.value) || 0, document.getElementById("mv-reason").value)
        .then(function () { close(); onSaved(); })
        .catch(function (err) {
          var er = document.getElementById("mv-err");
          er.textContent = err.message;
          er.classList.remove("hidden");
          saveBtn.disabled = false;
        });
    });
  }

  function renderReportsView(container, state, handlers) {
    if (!state.profile) {
      container.innerHTML = '<div class="glass panel alert alert-danger">Los reportes son exclusivos para Administrador y Superadmin.</div>';
      return;
    }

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
        acc.asfalto += s.mat_asfalto || 0;
        if (s.status === "entregada") acc.delivered += 1;
        return acc;
      },
      { benefited: 0, votes: 0, cemento: 0, laminas: 0, luminarias: 0, asfalto: 0, delivered: 0 }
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
          return '<button type="button" data-rep-days="' + d + '" class="pill-btn ' + (days === d ? "active" : "") + '">' + (d === 7 ? "Semanal (7d)" : d + " días") + "</button>";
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
      '    <div class="kpi-box"><div class="kpi-label">Beneficiados</div><div class="kpi-value" style="color:#0891b2;">' + totals.benefited + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">Votos Familiares</div><div class="kpi-value" style="color:#4f46e5;">' + totals.votes + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">Cemento / Láminas</div><div class="kpi-value">' + totals.cemento + " / " + totals.laminas + "</div></div>" +
      '    <div class="kpi-box"><div class="kpi-label">Lámparas / Asfalto</div><div class="kpi-value" style="color:#d97706;">' + totals.luminarias + " / " + totals.asfalto + "</div></div>" +
      "  </div>" +
      "</div>" +
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      '    <h2 style="font-size:17px;font-weight:800;">Reporte Individual por Solicitud</h2>' +
      '    <select id="rep-sol-select" class="input-glass no-print" style="max-width:360px;">' +
      state.solicitudes
        .map(function (s) {
          return '<option value="' + s.id + '" ' + (selected && selected.id === s.id ? "selected" : "") + ">" + utils.escapeHtml(s.code + " · " + s.title + " (" + s.colonia_canton + ")") + "</option>";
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
          '      <span class="badge ' + (selected.origin_type === "consejo" ? "badge-purple" : "badge-sky") + '">' + (selected.origin_type === "consejo" ? "CONSEJO" : "ESTRUCTURA") + "</span> " +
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
            : selected.tipo === "bacheo"
              ? (selected.households_count || 0) + " viviendas beneficiadas (Bacheo)"
              : selected.adult_voters_count + " votos proyectados (" + selected.family_members_total + " miembros)") +
          "</div></div>" +
          '    <div><div class="field-label">Gestor / Responsable</div><div style="font-size:12.5px;font-weight:700;">' +
          utils.escapeHtml(selected.gestor_nombre || "—") + " · " + utils.escapeHtml(selected.assigned_responsible || "Sin asignar") +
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
      var headers = ["Código", "Tipo", "Origen", "Estado", "Título", "Colonia/Cantón", "Gestionó", "Materiales", "Beneficiados", "Votos", "Sara Zelaya", "Semáforo", "Recibida", "Entregada"];
      var rows = periodItems.map(function (s) {
        var sem = utils.getSemaphoreMeta(s.received_at, s.delivered_at);
        return [
          s.code, s.tipo, s.origin_type || "estructura", s.status,
          '"' + s.title.replace(/"/g, '""') + '"',
          '"' + s.colonia_canton.replace(/"/g, '""') + '"',
          '"' + (s.gestor_nombre || "").replace(/"/g, '""') + '"',
          '"' + utils.formatMaterials(s).replace(/"/g, '""') + '"',
          s.benefited_people_count, s.adult_voters_count,
          s.sara_zelaya_present ? "Sí" : "No",
          s.tipo === "bacheo" ? "N/A (Programado)" : sem.color, s.received_at, s.delivered_at || ""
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

    var html =
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      "    <div>" +
      '      <h1 style="font-size:22px;font-weight:800;">Panel Superadmin</h1>' +
      '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">Administradores ilimitados y registro inmutable de auditoría</p>' +
      "    </div>" +
      '    <div class="pill-group">' +
      '      <button type="button" data-super-tab="users" class="pill-btn ' + (sub === "users" ? "active" : "") + '">Administradores (' + users.length + ")</button>" +
      '      <button type="button" data-super-tab="audit" class="pill-btn ' + (sub === "audit" ? "active" : "") + '">Auditoría (' + logs.length + ")</button>" +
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
              '    <p style="font-size:11.5px;color:#64748b;font-weight:600;margin-top:4px;">DUI: ' + utils.escapeHtml(u.dui_masked) + (u.phone ? " · Tel: " + utils.escapeHtml(u.phone) : "") + " · Último acceso: " + (u.last_login_at ? utils.formatDateTime12h(u.last_login_at) : "Nunca") + "</p>" +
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
              '<td style="white-space:nowrap;color:#64748b;font-weight:600;">' + utils.formatDateTime12h(log.created_at) + "</td>" +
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
  }

  function renderIaView(container, state, handlers) {
    if (!state.profile) {
      container.innerHTML = '<div class="glass panel alert alert-danger">Inicia sesión como Administrador o Superadmin para acceder al Asistente IA.</div>';
      return;
    }

    var msgs = state.chatMessages || [];
    var quickPrompts = [
      "¿Qué solicitud de comunidad o familia nos conviene priorizar hoy según inventario, semáforos y votos?",
      "Compara nuestras solicitudes recibidas y en proceso contra el stock actual de inventario.",
      "¿Qué colonias, barrios o cantones con centro de votación están descuidados y debemos atender primero?",
      "Resume las actividades próximas del calendario y dime dónde hay solapamiento o concentración alta."
    ];

    var stockBadge = (state.inventoryItems || [])
      .slice(0, 6)
      .map(function (it) {
        var qty = it.stock_current != null ? it.stock_current : 0;
        return it.name + ": " + qty + " " + it.unit;
      })
      .join(" · ");

    var activeCalCount = (state.calendarEvents || []).filter(function (ev) {
      return ev.sync_status !== "cancelado";
    }).length;

    function formatAiInline(rawLine) {
      var safe = utils.escapeHtml(rawLine);
      safe = safe.replace(/`([^`]+)`/g, '<span class="ai-code">$1</span>');
      safe = safe.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      safe = safe.replace(/__([^_]+)__/g, "<strong>$1</strong>");
      // Remove any leftover standalone markdown asterisks
      safe = safe.replace(/\*/g, "");
      return safe;
    }

    function formatAiMessageHtml(text) {
      var lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
      var blocks = [];
      var listItems = [];
      var listTag = null;

      function flushList() {
        if (listItems.length) {
          blocks.push("<" + listTag + ' class="ai-list">' + listItems.join("") + "</" + listTag + ">");
          listItems = [];
          listTag = null;
        }
      }

      lines.forEach(function (raw) {
        var line = raw.trim();
        if (!line) {
          flushList();
          return;
        }
        // Strip markdown headings (#, ##, ###...)
        var headingMatch = line.match(/^#{1,6}\s*(.+)$/);
        if (headingMatch) {
          flushList();
          blocks.push('<div class="ai-heading">' + formatAiInline(headingMatch[1]) + "</div>");
          return;
        }
        // Bullet list (-, *, •)
        var bulletMatch = line.match(/^(?:[-*•])\s+(.+)$/);
        if (bulletMatch) {
          if (listTag !== "ul") { flushList(); listTag = "ul"; }
          listItems.push("<li>" + formatAiInline(bulletMatch[1]) + "</li>");
          return;
        }
        // Ordered list (1., 2.)
        var olMatch = line.match(/^\d+[.)]\s+(.+)$/);
        if (olMatch) {
          if (listTag !== "ol") { flushList(); listTag = "ol"; }
          listItems.push("<li>" + formatAiInline(olMatch[1]) + "</li>");
          return;
        }
        flushList();
        // Standalone bold section line without trailing prose
        if (/^\*\*[^*]+\*\*:?$/.test(line) || /^([A-ZÁÉÍÓÚÑ0-9][^.:]{2,50}):$/.test(line)) {
          var cleanTitle = line.replace(/^\*\*|\*\*$/g, "").replace(/^#+\s*/, "");
          blocks.push('<div class="ai-heading">' + formatAiInline(cleanTitle) + "</div>");
        } else {
          blocks.push("<p>" + formatAiInline(line.replace(/^#+\s*/, "")) + "</p>");
        }
      });

      flushList();
      return '<div class="ai-rich">' + blocks.join("") + "</div>";
    }

    container.innerHTML =
      '<div class="glass panel">' +
      '  <div class="section-header">' +
      "    <div>" +
      '      <h1 style="font-size:22px;font-weight:800;">✨ Asistente Estratégico IA (Gemini)</h1>' +
      '      <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:3px;">Acceso en vivo a todas las solicitudes (comunidades y familias), inventario, mapa de colonias, semáforos, calendario y estructura</p>' +
      "    </div>" +
      '    <div style="display:flex;gap:8px;flex-wrap:wrap;">' +
      '      <button type="button" id="btn-ia-clear" class="btn btn-soft" ' + (msgs.length && !state.chatBusy ? "" : "disabled") + ">Limpiar Chat</button>" +
      "    </div>" +
      "  </div>" +
      '  <div class="alert alert-info" style="margin-top:12px;font-size:11.5px;">' +
      "    <strong>Contexto en vivo conectado:</strong> " +
      state.solicitudes.length + " solicitudes · " +
      activeCalCount + " eventos en calendario · " +
      (state.colonias || []).length + " sectores · " +
      (stockBadge ? "Inventario [" + utils.escapeHtml(stockBadge) + "]" : "Sin inventario") +
      "  </div>" +
      (state.iaMsg ? '<div class="alert alert-success" style="margin-top:10px;">' + utils.escapeHtml(state.iaMsg) + "</div>" : "") +
      (state.chatError ? '<div class="alert alert-danger" style="margin-top:10px;">' + utils.escapeHtml(state.chatError) + "</div>" : "") +
      "</div>" +
      '<div class="glass panel">' +
      '  <div class="field-label" style="margin-bottom:8px;">Preguntas Estratégicas Rápidas</div>' +
      '  <div class="chat-chips">' +
      quickPrompts
        .map(function (q, idx) {
          return '<button type="button" class="chat-chip" data-ia-prompt="' + idx + '"' + (state.chatBusy ? " disabled" : "") + ">" + utils.escapeHtml(q) + "</button>";
        })
        .join("") +
      "  </div>" +
      '  <div id="ia-chat-scroll" class="chat-messages">' +
      (msgs.length === 0
        ? '<div style="margin:auto;text-align:center;max-width:520px;color:#475569;padding:24px 10px;">' +
          '  <div style="font-size:28px;margin-bottom:8px;">✨</div>' +
          '  <div style="font-size:15px;font-weight:800;color:#0f172a;">Pregunta cualquier decisión estratégica de Santiago de María</div>' +
          '  <p style="font-size:12.5px;margin-top:6px;">Cada consulta lee automáticamente las últimas actas agregadas al instante, las existencias reales en inventario, el semáforo de 30 días, centros de votación y actividades en calendario.</p>' +
          "</div>"
        : msgs
            .map(function (m) {
              var isUser = m.role === "user";
              return (
                '<div class="chat-bubble ' + (isUser ? "chat-bubble-user" : "chat-bubble-ai") + '">' +
                '  <div class="chat-meta">' + (isUser ? utils.escapeHtml(state.profile.full_name) : "Gemini IA · Sistema NI") + "</div>" +
                (isUser ? utils.escapeHtml(m.text) : formatAiMessageHtml(m.text)) +
                "</div>"
              );
            })
            .join("")) +
      (state.chatBusy
        ? '<div class="chat-bubble chat-bubble-ai"><div class="chat-meta">Gemini IA · Sistema NI</div>Consultando todo el sistema en tiempo real y evaluando estrategia...</div>'
        : "") +
      "  </div>" +
      '  <form id="form-ia-chat" class="chat-input-row">' +
      '    <input id="input-ia-msg" type="text" class="input-glass" placeholder="Pregunta sobre inventario, prioridades entre proyectos, colonias descuidadas o eventos..." ' + (state.chatBusy ? "disabled" : "") + ' required />' +
      '    <button type="submit" class="btn btn-primary" ' + (state.chatBusy ? "disabled" : "") + ">" + (state.chatBusy ? "Pensando..." : "Enviar") + "</button>" +
      "  </form>" +
      (state.profile.role === "superadmin"
        ? '<form id="form-gemini-key-ia" class="sub-card" style="margin-top:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">' +
          '  <span style="font-size:11.5px;font-weight:700;">Gemini API (Superadmin): ' + (state.geminiConfigured ? "✅ Conectada en servidor" : "⚠️ Sin clave") + "</span>" +
          '  <input id="input-gemini-key-ia" type="password" class="input-glass" style="flex:1;min-width:200px;" placeholder="Actualizar GEMINI_API_KEY (opcional)..." />' +
          '  <button type="submit" class="btn btn-soft">Guardar Clave</button>' +
          "</form>"
        : "") +
      "</div>";

    var scrollBox = document.getElementById("ia-chat-scroll");
    if (scrollBox) scrollBox.scrollTop = scrollBox.scrollHeight;

    document.getElementById("btn-ia-clear").addEventListener("click", function () {
      handlers.clearChat();
    });

    container.querySelectorAll("[data-ia-prompt]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-ia-prompt"));
        if (quickPrompts[idx]) handlers.sendChatMessage(quickPrompts[idx]);
      });
    });

    document.getElementById("form-ia-chat").addEventListener("submit", function (e) {
      e.preventDefault();
      var inp = document.getElementById("input-ia-msg");
      var text = inp.value.trim();
      if (!text) return;
      inp.value = "";
      handlers.sendChatMessage(text);
    });

    var keyForm = document.getElementById("form-gemini-key-ia");
    if (keyForm) {
      keyForm.addEventListener("submit", function (e) {
        e.preventDefault();
        handlers.saveGeminiKey(document.getElementById("input-gemini-key-ia").value);
      });
    }
  }

  function openSolicitudModal(state, tipo, existing, onSaved) {
    var modalRoot = document.getElementById("modal-root");
    var effectiveTipo = existing ? existing.tipo : tipo;
    var isBacheo = effectiveTipo === "bacheo";
    var colonias = state.colonias || [];
    var estructura = state.estructura || [];

    var currentLat = existing ? existing.lat : (colonias[0] ? colonias[0].center_lat : cfg.CENTER_LAT);
    var currentLng = existing ? existing.lng : (colonias[0] ? colonias[0].center_lng : cfg.CENTER_LNG);
    var hasUserPinned = Boolean(existing);
    var currentRadius = existing ? existing.radius_meters : (effectiveTipo === "comunidad" ? 350 : 120);
    var currentColonia = existing ? existing.colonia_canton : "";
    var originType = isBacheo ? "estructura" : (existing ? (existing.origin_type || "estructura") : "unset");
    var gestorTipo = existing ? (existing.gestor_tipo || "estructura") : "unset";
    var gestorEstId = existing ? (existing.gestor_estructura_id || "") : "";
    var isVotingChoice = existing ? (existing.is_voting_center ? "si" : "no") : "unset";
    var saraChoice = existing && existing.sara_zelaya_verified ? (existing.sara_zelaya_present ? "si" : "no") : "unset";
    var statusVal = existing ? existing.status : (isBacheo ? "en_proceso" : "recibida");
    var isPostponed = existing ? Boolean(existing.is_postponed) : false;
    var pii = (existing && existing.sensitive_payload) || {};
    var currentStep = 1;
    var stepOrigin = isBacheo ? 0 : 1;
    var stepGestor = isBacheo ? 1 : 2;
    var stepMap = isBacheo ? 2 : 3;
    var stepMats = isBacheo ? 3 : 4;
    var stepDates = isBacheo ? 4 : 5;
    var totalSteps = isBacheo ? 4 : 5;

    var stepNames = isBacheo
      ? [
          "Coordinador / Cuadrilla",
          "Tramo de Bacheo y Mapa GIS",
          "Asfalto, Viviendas y Centro de Votación",
          "Fecha Programada y Foto Antes"
        ]
      : [
          "Tipo de Solicitud y Entrega",
          "Quién Gestionó la Solicitud",
          "Ubicación y Mapa GIS",
          "Materiales, Alcance y Solicitante",
          "Estado del Acta y Seguimiento"
        ];

    function blankIfZero(n) { return n && n > 0 ? String(n) : ""; }
    var invItems = state.inventoryItems || [];
    var existingMatMap = {};
    if (existing && Array.isArray(existing.materials_json)) {
      existing.materials_json.forEach(function (m) {
        if (m && m.item_id) existingMatMap[m.item_id] = m.quantity;
      });
    }
    function getExistingQty(invItem) {
      if (existingMatMap[invItem.id] != null) return existingMatMap[invItem.id];
      if (!existing) return 0;
      if (invItem.slug === "cemento") return existing.mat_cemento || 0;
      if (invItem.slug === "laminas") return existing.mat_laminas || 0;
      if (invItem.slug === "lamparas") return existing.mat_luminarias || 0;
      if (invItem.slug === "asfalto") return existing.mat_asfalto || 0;
      return 0;
    }

    var visibleInvItems = isBacheo
      ? invItems.filter(function (it) { return it.slug === "asfalto"; })
      : invItems;

    var dynamicMaterialsHtml =
      '<div class="sub-card" style="display:flex;flex-direction:column;gap:8px;">' +
      '  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
      '    <div class="field-label" style="margin:0;">' + (isBacheo ? "Bolsas de Asfalto (Aproximado inicial) *" : "Materiales y Existencias en Inventario") + "</div>" +
      '    <span style="font-size:10.5px;color:#64748b;font-weight:700;">' + (isBacheo ? "Estimado · Se confirma y descuenta al finalizar" : "Se descuenta al pasar a En Proceso") + "</span>" +
      "  </div>" +
      (visibleInvItems.length === 0
        ? '<p style="font-size:12px;color:#64748b;">No hay materiales configurados en Inventario.</p>'
        : visibleInvItems
            .map(function (it) {
              var qty = getExistingQty(it);
              var noStock = (it.stock_current || 0) <= 0;
              return (
                '<div class="mat-row">' +
                '  <div><div style="font-size:12.5px;font-weight:800;color:#0f172a;">' + utils.escapeHtml(it.name) + '</div><div style="font-size:10.5px;color:#64748b;font-weight:600;">Unidad: ' + utils.escapeHtml(it.unit) + "</div></div>" +
                '  <span class="badge ' + (noStock ? "badge-rojo" : "badge-verde") + '">Existencia: ' + it.stock_current + "</span>" +
                '  <input type="text" inputmode="numeric" placeholder="0" data-mat-item-id="' + it.id + '" data-mat-slug="' + utils.escapeHtml(it.slug) + '" class="input-glass" style="padding:7px 10px;text-align:center;" value="' + blankIfZero(qty) + '" />' +
                "</div>"
              );
            })
            .join("")) +
      (!isBacheo
        ? '  <input id="sol-otros" type="text" class="input-glass" placeholder="Detalle u otros recursos adicionales..." value="' + utils.escapeHtml(existing && existing.mat_otros ? existing.mat_otros : "") + '" />'
        : "") +
      "</div>";

    modalRoot.innerHTML =
      '<div class="modal-backdrop" id="sol-backdrop">' +
      '  <div class="glass-strong modal-box modal-box-wizard">' +
      '    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding-bottom:10px;border-bottom:1px solid rgba(148,163,184,0.25);">' +
      "      <div>" +
      '        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
      '          <span class="badge ' + (effectiveTipo === "bacheo" ? "badge-amarillo" : "badge-sky") + '">' + (effectiveTipo === "comunidad" ? "SOLICITUD DE COMUNIDAD" : effectiveTipo === "familia" ? "SOLICITUD DE FAMILIA" : "PUNTO DE BACHEO") + "</span>" +
      (existing ? '<span class="badge badge-dark">' + utils.escapeHtml(existing.code) + "</span>" : "") +
      '          <span id="sol-sara-pill" class="badge badge-sara ' + (saraChoice === "si" ? "" : "hidden") + '"><span class="sara-dot"></span>Sara Zelaya</span>' +
      "        </div>" +
      '        <h2 style="font-size:19px;font-weight:800;margin-top:6px;">' +
      (existing
        ? (effectiveTipo === "bacheo" ? "Editar Bacheo " : "Editar Solicitud ") + utils.escapeHtml(existing.code)
        : effectiveTipo === "bacheo"
          ? "Registro de Bacheo Vial"
          : "Registro Formal · " + (effectiveTipo === "comunidad" ? "Comunidad" : "Familia")) +
      "</h2>" +
      "      </div>" +
      '      <button type="button" id="sol-close-x" class="btn btn-soft" style="padding:8px 12px;">✕</button>' +
      "    </div>" +
      '    <div class="wizard-bar">' +
      '      <div id="wiz-dots" class="wizard-dots"></div>' +
      '      <div id="wiz-step-label" class="wizard-step-label"></div>' +
      "    </div>" +
      '    <form id="sol-form" style="margin-top:10px;display:flex;flex-direction:column;gap:14px;">' +
      (!isBacheo
        ? '      <div data-wiz-pane="' + stepOrigin + '" class="sub-card" style="display:flex;flex-direction:column;gap:12px;">' +
          '        <div class="field-label">1. Selecciona el Origen de la Solicitud / Entrega *</div>' +
          '        <p style="font-size:12px;color:#64748b;margin-top:-6px;">Indica si esta gestión proviene de Estructura o del Consejo.</p>' +
          '        <div class="grid-2">' +
          '          <button type="button" id="orig-est" class="btn ' + (originType === "estructura" ? "btn-primary" : "btn-soft") + '" style="padding:16px;">Estructura</button>' +
          '          <button type="button" id="orig-con" class="btn ' + (originType === "consejo" ? "btn-primary" : "btn-soft") + '" style="padding:16px;">Consejo</button>' +
          "        </div>" +
          "      </div>"
        : "") +
      // PASO Gestor / Coordinador
      '      <div data-wiz-pane="' + stepGestor + '" class="sub-card ' + (isBacheo ? "" : "hidden") + '" style="display:flex;flex-direction:column;gap:12px;">' +
      '        <div class="field-label">' + stepGestor + ". " + (isBacheo ? "¿Quién coordina / ejecuta este bacheo?" : "¿Quién gestionó la solicitud?") + " *</div>" +
      '        <div class="grid-2">' +
      '          <button type="button" id="gest-est-btn" class="btn ' + (gestorTipo === "estructura" ? "btn-primary" : "btn-soft") + '">Miembro de Estructura</button>' +
      '          <button type="button" id="gest-ext-btn" class="btn ' + (gestorTipo === "externo" ? "btn-primary" : "btn-soft") + '">Miembro Externo</button>' +
      "        </div>" +
      '        <div id="gest-est-wrap" class="' + (gestorTipo === "estructura" ? "" : "hidden") + '">' +
      '          <label class="field-label">Integrante de Estructura *</label>' +
      '          <select id="gest-est-sel" class="input-glass">' +
      '            <option value="" ' + (!gestorEstId ? "selected" : "") + ">Selecciona un integrante...</option>" +
      estructura.map(function (m) {
        return '<option value="' + m.id + '" ' + (m.id === gestorEstId ? "selected" : "") + ">" + utils.escapeHtml(m.full_name + " — " + m.cargo) + "</option>";
      }).join("") +
      '            <option value="__manual__">Escribir nombre manualmente...</option>' +
      "          </select>" +
      '          <input id="gest-est-manual" type="text" class="input-glass ' + (gestorEstId === "__manual__" || (existing && existing.gestor_tipo === "estructura" && !gestorEstId) ? "" : "hidden") + '" style="margin-top:8px;" placeholder="Nombre completo del miembro de estructura *" value="' + utils.escapeHtml(existing && existing.gestor_nombre ? existing.gestor_nombre : "") + '" />' +
      "        </div>" +
      '        <div id="gest-ext-wrap" class="' + (gestorTipo === "externo" ? "" : "hidden") + '" style="display:flex;flex-direction:column;gap:8px;">' +
      '          <input id="gest-ext-name" type="text" class="input-glass" placeholder="Nombre completo del miembro externo *" value="' + utils.escapeHtml(gestorTipo === "externo" && existing ? existing.gestor_nombre : "") + '" />' +
      '          <input id="gest-ext-phone" type="text" class="input-glass" placeholder="Número de contacto *" value="' + utils.escapeHtml(pii.gestor_contacto || "") + '" />' +
      "        </div>" +
      "      </div>" +
      // PASO Mapa GIS
      '      <div data-wiz-pane="' + stepMap + '" class="hidden" style="display:flex;flex-direction:column;gap:12px;">' +
      '        <div id="sol-risk-alerts" style="display:flex;flex-direction:column;gap:8px;"></div>' +
      (effectiveTipo === "comunidad"
        ? '<div><label class="field-label">Nombre de la Comunidad / Proyecto *</label><input id="sol-title" type="text" class="input-glass" value="' + utils.escapeHtml(existing ? existing.title : "") + '" placeholder="Ej. ADESCO Cantón Cerro Verde" /></div>'
        : effectiveTipo === "bacheo"
          ? '<div><label class="field-label">Tramo / Calle / Punto de Bacheo *</label><input id="sol-title" type="text" class="input-glass" value="' + utils.escapeHtml(existing ? existing.title : "") + '" placeholder="Ej. Calle Principal entrada a Barrio El Centro" /></div>'
          : "") +
      '        <div class="combo-wrap">' +
      '          <label class="field-label">' + stepMap + ". Colonia, Barrio, Cantón o Caserío (Buscador o manual) *</label>" +
      '          <input id="sol-colonia" type="text" autocomplete="off" class="input-glass" placeholder="Busca barrio, colonia o cantón (o escribe uno nuevo)..." value="' + utils.escapeHtml(currentColonia) + '" />' +
      '          <div id="sol-colonia-list" class="combo-list hidden"></div>' +
      "        </div>" +
      '        <div id="sol-map-card" class="sub-card">' +
      '          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">' +
      '            <span class="field-label" style="margin:0;">📍 Geolocalización y Radio de Alcance</span>' +
      '            <span id="sol-rad-label" class="badge badge-sky">Radio: ' + currentRadius + " m</span>" +
      "          </div>" +
      '          <div id="sol-picker-map" class="map-box"></div>' +
      '          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:11px;font-weight:600;color:#64748b;margin:8px 0 4px;">' +
      "            <span>Haz clic en el mapa para fijar el punto exacto</span>" +
      '            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
      '              <span id="sol-coords">' + currentLat.toFixed(5) + ", " + currentLng.toFixed(5) + "</span>" +
      '              <a id="sol-gmaps-link" href="' + utils.buildNavigationUrls(currentLat, currentLng).googleMaps + '" target="_blank" rel="noreferrer" class="btn btn-gmaps" style="padding:4px 8px;font-size:10.5px;">Google Maps ↗</a>' +
      '              <a id="sol-waze-link" href="' + utils.buildNavigationUrls(currentLat, currentLng).waze + '" target="_blank" rel="noreferrer" class="btn btn-waze" style="padding:4px 8px;font-size:10.5px;">Waze ↗</a>' +
      "            </div>" +
      "          </div>" +
      '          <input id="sol-radius" type="range" min="50" max="2000" step="25" value="' + currentRadius + '" style="width:100%;" />' +
      "        </div>" +
      "      </div>" +
      // PASO Materiales y Alcance
      '      <div data-wiz-pane="' + stepMats + '" class="hidden" style="display:flex;flex-direction:column;gap:12px;">' +
      dynamicMaterialsHtml +
      (effectiveTipo === "comunidad"
        ? '<div class="sub-card" style="display:flex;flex-direction:column;gap:10px;">' +
          '  <div class="field-label">Alcance Comunitario y Centro de Votación *</div>' +
          '  <div class="grid-2">' +
          '    <div><label class="field-label">Hogares beneficiados *</label><input id="sol-hogares" type="text" inputmode="numeric" placeholder="0" class="input-glass" value="' + (existing ? blankIfZero(existing.households_count) : "") + '" /></div>' +
          '    <div><label class="field-label">Personas beneficiadas *</label><input id="sol-pers-hogar" type="text" inputmode="numeric" placeholder="0" class="input-glass" value="' + (existing ? blankIfZero(existing.benefited_people_count || existing.members_per_household) : "") + '" /></div>' +
          "  </div>" +
          '  <div class="alert alert-info" style="display:flex;justify-content:space-between;align-items:center;"><span>👥 Total personas beneficiadas:</span><strong id="sol-auto-benef" style="font-size:16px;">' + (existing ? existing.benefited_people_count : 0) + "</strong></div>" +
          '  <div style="display:flex;justify-content:space-between;align-items:center;padding-top:6px;border-top:1px solid rgba(148,163,184,0.2);">' +
          '    <span style="font-size:12px;font-weight:700;">🗳️ ¿Beneficia a algún Centro de Votación? *</span>' +
          '    <div style="display:flex;gap:6px;">' +
          '      <button type="button" id="vc-si" class="btn ' + (isVotingChoice === "si" ? "btn-primary" : "btn-soft") + '" style="padding:6px 12px;">Sí</button>' +
          '      <button type="button" id="vc-no" class="btn ' + (isVotingChoice === "no" ? "btn-primary" : "btn-soft") + '" style="padding:6px 12px;">No</button>' +
          "    </div>" +
          "  </div>" +
          '  <input id="sol-vc-name" type="text" class="input-glass ' + (isVotingChoice === "si" ? "" : "hidden") + '" placeholder="Especificar Centro de Votación beneficiado *" value="' + utils.escapeHtml(existing && existing.voting_center_name ? existing.voting_center_name : "") + '" />' +
          "</div>"
        : effectiveTipo === "familia"
          ? '<div class="sub-card" style="display:flex;flex-direction:column;gap:10px;">' +
            '  <div class="field-label">Conteo Electoral Familiar *</div>' +
            '  <div><label class="field-label">Miembros mayores de edad (Conteo de votos) *</label><input id="sol-fam-votos" type="text" inputmode="numeric" placeholder="0" class="input-glass" value="' + (existing ? blankIfZero(existing.adult_voters_count) : "") + '" /></div>' +
            '  <div class="alert alert-info" style="display:flex;justify-content:space-between;align-items:center;"><span>🗳️ Votos mayores de edad:</span><strong id="sol-auto-votos" style="font-size:16px;">' + (existing ? existing.adult_voters_count : 0) + " votos</strong></div>" +
            "</div>"
          : '<div class="sub-card" style="display:flex;flex-direction:column;gap:10px;">' +
            '  <div class="field-label">Viviendas y Centro de Votación Beneficiados *</div>' +
            '  <div><label class="field-label">¿Cuántas viviendas beneficia este bacheo? *</label><input id="sol-hogares" type="text" inputmode="numeric" placeholder="0" class="input-glass" value="' + (existing ? String(existing.households_count || 0) : "") + '" /></div>' +
            '  <div style="display:flex;justify-content:space-between;align-items:center;padding-top:6px;border-top:1px solid rgba(148,163,184,0.2);">' +
            '    <span style="font-size:12px;font-weight:700;">🗳️ ¿Beneficia a algún Centro de Votación? *</span>' +
            '    <div style="display:flex;gap:6px;">' +
            '      <button type="button" id="vc-si" class="btn ' + (isVotingChoice === "si" ? "btn-primary" : "btn-soft") + '" style="padding:6px 12px;">Sí</button>' +
            '      <button type="button" id="vc-no" class="btn ' + (isVotingChoice === "no" ? "btn-primary" : "btn-soft") + '" style="padding:6px 12px;">No</button>' +
            "    </div>" +
            "  </div>" +
            '  <input id="sol-vc-name" type="text" class="input-glass ' + (isVotingChoice === "si" ? "" : "hidden") + '" placeholder="Especificar Centro de Votación beneficiado *" value="' + utils.escapeHtml(existing && existing.voting_center_name ? existing.voting_center_name : "") + '" />' +
            "</div>") +
      (effectiveTipo !== "bacheo"
        ? '        <div class="sub-card" style="display:flex;flex-direction:column;gap:8px;">' +
          '          <div class="field-label">Datos del Beneficiario / Solicitante</div>' +
          '          <div class="grid-2">' +
          '            <div><label class="field-label">Nombre del Beneficiario *</label><input id="pii-name" type="text" class="input-glass" placeholder="Nombre completo del solicitante" value="' + utils.escapeHtml(pii.beneficiary_full_name || (effectiveTipo === "familia" && existing ? existing.title : "")) + '" /></div>' +
          '            <div><label class="field-label">Teléfono del Solicitante</label><input id="pii-phone" type="text" class="input-glass" placeholder="7000-0000" value="' + utils.escapeHtml(pii.beneficiary_phone || "") + '" /></div>' +
          "          </div>" +
          '          <div><label class="field-label">Observaciones del Acta (opcional)</label><textarea id="pii-notes" rows="2" class="input-glass" placeholder="Notas u observaciones del acta...">' + utils.escapeHtml(pii.notes || "") + "</textarea></div>" +
          "        </div>"
        : '        <div class="sub-card" style="display:flex;flex-direction:column;gap:8px;">' +
          '          <label class="field-label">Observaciones del Bacheo / Ruta (opcional)</label>' +
          '          <textarea id="pii-notes" rows="2" class="input-glass" placeholder="Ej. Bacheo continuo hacia la salida norte, tramos dañados...">' + utils.escapeHtml(pii.notes || "") + "</textarea>" +
          "        </div>") +
      "      </div>" +
      // PASO Programación / Estado y Evidencia
      '      <div data-wiz-pane="' + stepDates + '" class="hidden" style="display:flex;flex-direction:column;gap:12px;">' +
      '        <div class="sub-card" style="display:flex;flex-direction:column;gap:10px;">' +
      '          <div class="field-label">' + stepDates + ". " + (isBacheo ? "Fecha Programada de Bacheo y Evidencia Inicial" : "Estado del Acta y Fechas") + "</div>" +
      (existing
        ? '        <div class="' + (effectiveTipo === "bacheo" ? "grid-2" : "grid-3") + '">' +
          (effectiveTipo === "bacheo" ? ["en_proceso", "entregada"] : ["recibida", "en_proceso", "entregada"])
            .map(function (st) {
              var lbl = effectiveTipo === "bacheo" ? (st === "en_proceso" ? "PROGRAMADO / EN PROCESO" : "FINALIZADO") : st.replace("_", " ").toUpperCase();
              return '<button type="button" data-sol-st="' + st + '" class="btn ' + (statusVal === st ? "btn-primary" : "btn-soft") + '">' + lbl + "</button>";
            })
            .join("") +
          "        </div>"
        : effectiveTipo === "bacheo"
          ? '        <div class="alert alert-info" style="padding:10px 12px;">Estado inicial directo: <strong>PROGRAMADO / EN PROCESO</strong> · Define la fecha para hacer el bacheo y adjunta la foto del Antes (o podrás subir Antes y Después al finalizar).</div>'
          : '        <div class="alert alert-info" style="padding:10px 12px;">Estado inicial: <strong>RECIBIDA</strong> · El semáforo de 30 días iniciará desde la fecha y hora de recepción del acta.</div>') +
      '          <div id="step5-received-wrap">' +
      '            <label class="field-label">Fecha y hora de recepción del acta (12h a. m. / p. m.) *</label>' +
      utils.render12hPickerHtml("sol-received", existing ? existing.received_at : new Date().toISOString(), false) +
      "          </div>" +
      '          <div id="step5-delivery-wrap" class="hidden" style="display:flex;flex-direction:column;gap:8px;">' +
      '            <div><label class="field-label">' + (effectiveTipo === "bacheo" ? "Fecha y hora programada del bacheo (12h · alarma 5h antes) *" : "Fecha y hora programada de entrega (12h · alarma 5h antes) *") + "</label>" +
      utils.render12hPickerHtml("sol-sched", existing && existing.scheduled_delivery_at ? existing.scheduled_delivery_at : "", !existing && effectiveTipo === "bacheo") +
      "            </div>" +
      '            <div class="alert alert-success">' +
      '              <div class="field-label" style="color:#065f46;">Verificación Obligatoria · Sara Zelaya *</div>' +
      '              <p style="font-size:11px;margin-bottom:8px;">Confirma si Sara Zelaya asistirá o participa en esta actividad programada.</p>' +
      '              <div class="grid-2">' +
      '                <button type="button" id="sara-si" class="btn ' + (saraChoice === "si" ? "btn-emerald" : "btn-soft") + '"><span class="sara-dot"></span>Sí · Sara Zelaya</button>' +
      '                <button type="button" id="sara-no" class="btn ' + (saraChoice === "no" ? "btn-primary" : "btn-soft") + '">No asiste</button>' +
      "              </div>" +
      "            </div>" +
      (!existing && effectiveTipo === "bacheo"
        ? '        <div class="sub-card" style="display:flex;flex-direction:column;gap:8px;">' +
          '          <div class="field-label" style="margin:0;">📷 Foto del Antes (Opcional al programar; requerida o agregable al finalizar)</div>' +
          '          <label class="btn btn-soft" style="border:1px dashed #06b6d4;cursor:pointer;">📷 Seleccionar Foto Antes<input id="sol-bacheo-antes" type="file" accept="image/*" class="hidden" /></label>' +
          '          <div id="sol-bacheo-antes-name" style="font-size:11.5px;font-weight:700;color:#0891b2;"></div>' +
          "        </div>"
        : "") +
      (existing
        ? '            <label style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;cursor:pointer;">' +
          '              <input id="sol-postponed" type="checkbox" ' + (isPostponed ? "checked" : "") + ' style="width:16px;height:16px;" />' +
          "              <span>Marcar entrega como pospuesta</span>" +
          "            </label>"
        : "") +
      "          </div>" +
      '          <div id="step5-resp-chip" class="alert alert-info" style="padding:8px 12px;"></div>' +
      "        </div>" +
      '        <div id="step5-anexos-wrap" class="sub-card hidden" style="display:flex;flex-direction:column;gap:10px;">' +
      '          <div class="field-label">📷 Anexos de Entrega (Fotos Antes / Después — WebP Optimizado)</div>' +
      '          <div class="grid-2">' +
      '            <label class="btn btn-soft" style="border:1px dashed #06b6d4;">Subir Foto Antes<input id="up-antes" type="file" accept="image/*" class="hidden" /></label>' +
      '            <label class="btn btn-soft" style="border:1px dashed #10b981;">Subir Foto Después<input id="up-despues" type="file" accept="image/*" class="hidden" /></label>' +
      "          </div>" +
      '          <div id="sol-comp-info" class="hidden alert alert-success" style="padding:8px 10px;"></div>' +
      '          <div id="sol-anexos-grid" class="grid-3"></div>' +
      "        </div>" +
      "      </div>" +
      '      <div id="sol-form-error" class="alert alert-danger hidden"></div>' +
      '      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding-top:12px;border-top:1px solid rgba(148,163,184,0.25);">' +
      '        <div style="display:flex;gap:8px;align-items:center;">' +
      '          <button type="button" id="wiz-prev" class="btn btn-soft hidden">← Anterior</button>' +
      (existing && state.profile.role === "superadmin"
        ? '<button type="button" id="sol-delete-btn" class="btn btn-danger-soft">🗑 Eliminar</button>'
        : "") +
      "        </div>" +
      '        <div style="display:flex;gap:8px;">' +
      '          <button type="button" id="sol-cancel-btn" class="btn btn-soft">Cancelar</button>' +
      '          <button type="button" id="wiz-next" class="btn btn-primary">Siguiente →</button>' +
      '          <button type="submit" id="sol-save-btn" class="btn btn-emerald hidden">' + (existing ? "Guardar Cambios" : isBacheo ? "Guardar Bacheo" : "Guardar Solicitud") + "</button>" +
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

    var errBox = document.getElementById("sol-form-error");
    function showStepErr(msg) {
      errBox.textContent = msg;
      errBox.classList.remove("hidden");
    }
    function clearStepErr() {
      errBox.classList.add("hidden");
    }

    function resolveGestorInfo() {
      var gNombre = "";
      var gEstId = "";
      var gContacto = "";
      if (gestorTipo === "estructura") {
        if (gestSel.value && gestSel.value !== "__manual__") {
          gEstId = gestSel.value;
          var foundM = estructura.find(function (m) { return m.id === gEstId; });
          gNombre = foundM ? foundM.full_name : "";
        } else {
          gNombre = document.getElementById("gest-est-manual").value.trim();
        }
      } else if (gestorTipo === "externo") {
        gNombre = document.getElementById("gest-ext-name").value.trim();
        gContacto = document.getElementById("gest-ext-phone").value.trim();
      }
      return { gNombre: gNombre, gEstId: gEstId, gContacto: gContacto };
    }

    function refreshStep5Visibility() {
      var recWrap = document.getElementById("step5-received-wrap");
      var delWrap = document.getElementById("step5-delivery-wrap");
      var respChip = document.getElementById("step5-resp-chip");
      var anxWrap = document.getElementById("step5-anexos-wrap");
      var g = resolveGestorInfo();

      recWrap.classList.toggle("hidden", statusVal !== "recibida");
      delWrap.classList.toggle("hidden", statusVal !== "en_proceso");
      anxWrap.classList.toggle("hidden", !existing || statusVal !== "entregada");

      respChip.innerHTML =
        statusVal === "entregada"
          ? "✓ <strong>" + (isBacheo ? "Coordinador / Cuadrilla:" : "Responsable de gestión:") + "</strong> " + utils.escapeHtml(g.gNombre || "Por definir") + (isBacheo ? " (Bacheo finalizado)" : " (Entrega completada)")
          : "👤 <strong>" + (isBacheo ? "Coordinador asignado:" : "Responsable asignado automáticamente:") + "</strong> " + utils.escapeHtml(g.gNombre || "Por definir");
    }

    function validateStep(step) {
      clearStepErr();
      if (!isBacheo && step === stepOrigin) {
        if (originType === "unset") {
          showStepErr("Selecciona si la solicitud es de Estructura o de Consejo.");
          return false;
        }
      }
      if (step === stepGestor) {
        if (gestorTipo === "unset") {
          showStepErr("Selecciona si " + (isBacheo ? "coordina" : "gestionó") + " un Miembro de Estructura o un Miembro Externo.");
          return false;
        }
        var g = resolveGestorInfo();
        if (gestorTipo === "estructura") {
          if (!g.gNombre) {
            showStepErr("Selecciona o escribe el nombre del miembro de Estructura.");
            return false;
          }
        } else {
          if (!g.gNombre || !g.gContacto) {
            showStepErr("Para miembro externo debes ingresar nombre completo y número de contacto.");
            return false;
          }
        }
      }
      if (step === stepMap) {
        if ((effectiveTipo === "comunidad" || isBacheo) && !document.getElementById("sol-title").value.trim()) {
          showStepErr(isBacheo ? "Ingresa el tramo, calle o punto del bacheo." : "Ingresa el nombre de la Comunidad / Proyecto.");
          return false;
        }
        if (!document.getElementById("sol-colonia").value.trim()) {
          showStepErr("Selecciona o escribe la colonia, barrio o cantón.");
          return false;
        }
      }
      if (step === stepMats) {
        if (effectiveTipo === "comunidad") {
          var hVal = document.getElementById("sol-hogares").value.trim();
          var pVal = document.getElementById("sol-pers-hogar").value.trim();
          if (!hVal || Number(hVal) <= 0 || !pVal || Number(pVal) <= 0) {
            showStepErr("Ingresa la cantidad de hogares beneficiados y personas beneficiadas.");
            return false;
          }
          if (isVotingChoice === "unset") {
            showStepErr("Selecciona Sí o No en '¿Beneficia a algún Centro de Votación?'.");
            return false;
          }
          if (isVotingChoice === "si" && !document.getElementById("sol-vc-name").value.trim()) {
            showStepErr("Especifica cuál Centro de Votación se beneficia.");
            return false;
          }
        } else if (isBacheo) {
          var asfInp = modalRoot.querySelector('[data-mat-slug="asfalto"]');
          if (asfInp && asfInp.value.trim() === "") {
            showStepErr("Ingresa la cantidad aproximada de bolsas de asfalto a utilizar.");
            return false;
          }
          var bhVal = document.getElementById("sol-hogares").value.trim();
          if (bhVal === "") {
            showStepErr("Ingresa cuántas viviendas beneficia este bacheo (puedes indicar 0 si no aplica).");
            return false;
          }
          if (isVotingChoice === "unset") {
            showStepErr("Selecciona Sí o No en '¿Beneficia a algún Centro de Votación?'.");
            return false;
          }
          if (isVotingChoice === "si" && !document.getElementById("sol-vc-name").value.trim()) {
            showStepErr("Especifica cuál Centro de Votación se beneficia.");
            return false;
          }
        } else if (effectiveTipo === "familia") {
          var fvStr = document.getElementById("sol-fam-votos").value.trim();
          if (fvStr === "") {
            showStepErr("Ingresa la cantidad de miembros mayores de edad (conteo de votos).");
            return false;
          }
        }
        if (!isBacheo && !document.getElementById("pii-name").value.trim()) {
          showStepErr("Ingresa el nombre del beneficiario / solicitante.");
          return false;
        }
      }
      return true;
    }

    function renderWizardStep() {
      var dotsHtml = "";
      for (var i = 1; i <= totalSteps; i++) {
        var cls = i < currentStep ? "done" : i === currentStep ? "active" : "";
        dotsHtml += '<button type="button" data-jump-step="' + i + '" class="wizard-dot ' + cls + '" title="Paso ' + i + '"></button>';
        if (i < totalSteps) {
          dotsHtml += '<div class="wizard-line ' + (i < currentStep ? "done" : "") + '"></div>';
        }
      }
      document.getElementById("wiz-dots").innerHTML = dotsHtml;
      document.getElementById("wiz-step-label").textContent = "Paso " + currentStep + " de " + totalSteps + " · " + stepNames[currentStep - 1];

      modalRoot.querySelectorAll("[data-wiz-pane]").forEach(function (pane) {
        var s = Number(pane.getAttribute("data-wiz-pane"));
        pane.classList.toggle("hidden", s !== currentStep);
      });

      document.getElementById("wiz-prev").classList.toggle("hidden", currentStep === 1);
      document.getElementById("wiz-next").classList.toggle("hidden", currentStep === totalSteps);
      document.getElementById("sol-save-btn").classList.toggle("hidden", currentStep !== totalSteps);

      if (currentStep === stepMap) {
        gis.invalidatePicker();
      }
      if (currentStep === stepDates) {
        refreshStep5Visibility();
      }

      modalRoot.querySelectorAll("[data-jump-step]").forEach(function (dot) {
        dot.addEventListener("click", function () {
          var target = Number(dot.getAttribute("data-jump-step"));
          if (target < currentStep || existing || validateStep(currentStep)) {
            currentStep = target;
            renderWizardStep();
          }
        });
      });
    }

    document.getElementById("wiz-prev").addEventListener("click", function () {
      clearStepErr();
      if (currentStep > 1) {
        currentStep -= 1;
        renderWizardStep();
      }
    });

    document.getElementById("wiz-next").addEventListener("click", function () {
      if (!validateStep(currentStep)) return;
      if (currentStep < totalSteps) {
        currentStep += 1;
        renderWizardStep();
      }
    });

    // Clean numeric inputs (no leading zeros)
    ["sol-hogares", "sol-pers-hogar", "sol-fam-votos"].forEach(function (id) {
      utils.bindCleanNumeric(document.getElementById(id));
    });
    modalRoot.querySelectorAll("[data-mat-item-id]").forEach(function (el) {
      utils.bindCleanNumeric(el);
    });

    // Origin Estructura vs Consejo (no aplica para Bacheo)
    var origEstBtn = document.getElementById("orig-est");
    var origConBtn = document.getElementById("orig-con");
    if (origEstBtn && origConBtn) {
      origEstBtn.addEventListener("click", function () {
        originType = "estructura";
        origEstBtn.className = "btn btn-primary";
        origConBtn.className = "btn btn-soft";
      });
      origConBtn.addEventListener("click", function () {
        originType = "consejo";
        origEstBtn.className = "btn btn-soft";
        origConBtn.className = "btn btn-primary";
      });
    }

    // Gestor Estructura vs Miembro Externo
    document.getElementById("gest-est-btn").addEventListener("click", function () {
      gestorTipo = "estructura";
      document.getElementById("gest-est-btn").className = "btn btn-primary";
      document.getElementById("gest-ext-btn").className = "btn btn-soft";
      document.getElementById("gest-est-wrap").classList.remove("hidden");
      document.getElementById("gest-ext-wrap").classList.add("hidden");
    });
    document.getElementById("gest-ext-btn").addEventListener("click", function () {
      gestorTipo = "externo";
      document.getElementById("gest-est-btn").className = "btn btn-soft";
      document.getElementById("gest-ext-btn").className = "btn btn-primary";
      document.getElementById("gest-est-wrap").classList.add("hidden");
      document.getElementById("gest-ext-wrap").classList.remove("hidden");
    });

    var gestSel = document.getElementById("gest-est-sel");
    gestSel.addEventListener("change", function () {
      document.getElementById("gest-est-manual").classList.toggle("hidden", gestSel.value !== "__manual__");
    });

    // Searchable Colonia / Cantón combobox
    var colInput = document.getElementById("sol-colonia");
    var colList = document.getElementById("sol-colonia-list");

    function renderColoniaMatches(queryText) {
      var q = String(queryText || "").trim().toLowerCase();
      var matches = colonias.filter(function (c) {
        return !q || c.name.toLowerCase().indexOf(q) !== -1 || c.sector_type.toLowerCase().indexOf(q) !== -1;
      });
      if (!matches.length) {
        colList.innerHTML =
          '<div style="padding:8px 10px;font-size:11.5px;color:#64748b;font-weight:700;">No está en el catálogo — se guardará como: "' +
          utils.escapeHtml(colInput.value) +
          '"</div>';
      } else {
        colList.innerHTML = matches
          .slice(0, 18)
          .map(function (c) {
            return (
              '<button type="button" class="combo-item" data-pick-col="' + utils.escapeHtml(c.name) + '">' +
              "<span>" + utils.escapeHtml(c.name) + "</span>" +
              '<span style="font-size:10px;color:#94a3b8;text-transform:uppercase;">' + utils.escapeHtml(c.sector_type) + "</span>" +
              "</button>"
            );
          })
          .join("");
        colList.querySelectorAll("[data-pick-col]").forEach(function (b) {
          b.addEventListener("mousedown", function (e) {
            e.preventDefault();
            var pickedName = b.getAttribute("data-pick-col");
            colInput.value = pickedName;
            colList.classList.add("hidden");
            var match = colonias.find(function (c) { return c.name === pickedName; });
            if (match) {
              if (!hasUserPinned) {
                currentLat = match.center_lat;
                currentLng = match.center_lng;
                var navU = utils.buildNavigationUrls(currentLat, currentLng);
                document.getElementById("sol-coords").textContent = navU.coordsText;
                var gL = document.getElementById("sol-gmaps-link"); if (gL) gL.href = navU.googleMaps;
                var wL = document.getElementById("sol-waze-link"); if (wL) wL.href = navU.waze;
                gis.updatePicker(currentLat, currentLng, currentRadius, otherSols);
              }
              if (effectiveTipo === "comunidad" && match.has_voting_center && !existing && isVotingChoice === "unset") {
                isVotingChoice = "si";
                document.getElementById("vc-si").className = "btn btn-primary";
                document.getElementById("vc-no").className = "btn btn-soft";
                var vcn = document.getElementById("sol-vc-name");
                vcn.classList.remove("hidden");
                vcn.value = match.voting_center_name || "";
              }
            }
            refreshRisks();
          });
        });
      }
      colList.classList.remove("hidden");
    }

    colInput.addEventListener("focus", function () { renderColoniaMatches(colInput.value); });
    colInput.addEventListener("input", function () { renderColoniaMatches(colInput.value); refreshRisks(); });
    colInput.addEventListener("blur", function () {
      setTimeout(function () { colList.classList.add("hidden"); }, 160);
    });

    var otherSols = state.solicitudes.filter(function (s) { return !existing || s.id !== existing.id; });
    var riskTimer = null;

    function refreshRisks() {
      clearTimeout(riskTimer);
      riskTimer = setTimeout(function () {
        if (!colInput.value.trim()) return;
        api
          .checkGisRisks({
            lat: currentLat,
            lng: currentLng,
            radius_meters: currentRadius,
            colonia_canton: colInput.value.trim(),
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
      hasUserPinned = true;
      currentLat = nLat;
      currentLng = nLng;
      var navU = utils.buildNavigationUrls(currentLat, currentLng);
      document.getElementById("sol-coords").textContent = navU.coordsText;
      var gL = document.getElementById("sol-gmaps-link"); if (gL) gL.href = navU.googleMaps;
      var wL = document.getElementById("sol-waze-link"); if (wL) wL.href = navU.waze;
      gis.updatePicker(currentLat, currentLng, currentRadius, otherSols);
      refreshRisks();
    });
    if (colInput.value.trim()) refreshRisks();

    document.getElementById("sol-radius").addEventListener("input", function (e) {
      currentRadius = Number(e.target.value);
      document.getElementById("sol-rad-label").textContent = "Radio: " + currentRadius + " m";
      gis.updatePicker(currentLat, currentLng, currentRadius, otherSols);
      refreshRisks();
    });

    if (effectiveTipo === "comunidad" || effectiveTipo === "bacheo") {
      if (effectiveTipo === "comunidad") {
        function updateBenef() {
          var p = Math.max(0, Number(document.getElementById("sol-pers-hogar").value) || 0);
          document.getElementById("sol-auto-benef").textContent = String(p);
        }
        document.getElementById("sol-hogares").addEventListener("input", updateBenef);
        document.getElementById("sol-pers-hogar").addEventListener("input", updateBenef);
      }

      document.getElementById("vc-si").addEventListener("click", function () {
        isVotingChoice = "si";
        document.getElementById("vc-si").className = "btn btn-primary";
        document.getElementById("vc-no").className = "btn btn-soft";
        document.getElementById("sol-vc-name").classList.remove("hidden");
      });
      document.getElementById("vc-no").addEventListener("click", function () {
        isVotingChoice = "no";
        document.getElementById("vc-si").className = "btn btn-soft";
        document.getElementById("vc-no").className = "btn btn-primary";
        var vcn = document.getElementById("sol-vc-name");
        vcn.classList.add("hidden");
        vcn.value = "";
      });
    } else if (effectiveTipo === "familia") {
      var fv = document.getElementById("sol-fam-votos");
      fv.addEventListener("input", function () {
        var votos = Math.max(0, Number(fv.value) || 0);
        document.getElementById("sol-auto-votos").textContent = votos + " votos";
      });
    }

    var bacheoAntesEl = document.getElementById("sol-bacheo-antes");
    if (bacheoAntesEl) {
      bacheoAntesEl.addEventListener("change", function () {
        var nm = document.getElementById("sol-bacheo-antes-name");
        if (nm) {
          nm.textContent = bacheoAntesEl.files && bacheoAntesEl.files[0] ? "✓ Foto seleccionada: " + bacheoAntesEl.files[0].name : "";
        }
      });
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
        refreshStep5Visibility();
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
              showStepErr(err.message);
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

    renderWizardStep();

    document.getElementById("sol-form").addEventListener("submit", function (e) {
      e.preventDefault();
      clearStepErr();

      var stepCheckOk = true;
      for (var stIdx = 1; stIdx < totalSteps; stIdx++) {
        if (!validateStep(stIdx)) { stepCheckOk = false; break; }
      }
      if (!stepCheckOk) return;

      var g = resolveGestorInfo();
      var gNombre = g.gNombre;
      var gEstId = g.gEstId;
      var gContacto = g.gContacto;

      if (statusVal === "en_proceso" && saraChoice === "unset") {
        showStepErr("Debes completar la verificación obligatoria de Sara Zelaya (Sí o No) al programar la entrega.");
        return;
      }

      var receivedVal = utils.read12hPickerIso("sol-received");
      var schedVal = utils.read12hPickerIso("sol-sched");
      var postponedEl = document.getElementById("sol-postponed");
      var postponedVal = postponedEl ? postponedEl.checked : false;

      if (statusVal === "recibida" && !receivedVal) {
        showStepErr("Ingresa la fecha y hora de recepción del acta.");
        return;
      }
      if (statusVal === "en_proceso" && !schedVal) {
        showStepErr("Para estado 'En Proceso' debes asignar la fecha y hora de entrega.");
        return;
      }

      var saveBtn = document.getElementById("sol-save-btn");
      saveBtn.disabled = true;
      saveBtn.textContent = "Guardando...";

      var coloniaFinal = colInput.value.trim();
      var isVotingBool = (effectiveTipo === "comunidad" || effectiveTipo === "bacheo") && isVotingChoice === "si";
      var vcFinal = isVotingBool ? document.getElementById("sol-vc-name").value.trim() : "";
      var benefNameEl = document.getElementById("pii-name");
      var benefPhoneEl = document.getElementById("pii-phone");
      var benefName = benefNameEl ? benefNameEl.value.trim() : gNombre;
      var benefPhone = benefPhoneEl ? benefPhoneEl.value.trim() : gContacto;
      var finalTitle = effectiveTipo === "familia" ? benefName : document.getElementById("sol-title").value.trim();

      var materialsList = [];
      var matCem = 0;
      var matLam = 0;
      var matLum = 0;
      var matAsf = 0;
      modalRoot.querySelectorAll("[data-mat-item-id]").forEach(function (el) {
        var q = Math.max(0, Number(el.value) || 0);
        if (q > 0) {
          materialsList.push({ item_id: el.getAttribute("data-mat-item-id"), quantity: q });
          var slug = el.getAttribute("data-mat-slug");
          if (slug === "cemento") matCem = q;
          if (slug === "laminas") matLam = q;
          if (slug === "lamparas") matLum = q;
          if (slug === "asfalto") matAsf = q;
        }
      });

      var famVotos = effectiveTipo === "familia" ? Math.max(0, Number(document.getElementById("sol-fam-votos").value) || 0) : 0;

      var payload = {
        tipo: effectiveTipo,
        origin_type: originType,
        gestor_tipo: gestorTipo,
        gestor_estructura_id: gEstId || null,
        gestor_nombre: gNombre,
        gestor_contacto: gContacto,
        status: statusVal,
        title: finalTitle,
        colonia_canton: coloniaFinal,
        lat: currentLat,
        lng: currentLng,
        radius_meters: currentRadius,
        materials: materialsList,
        mat_cemento: matCem,
        mat_laminas: matLam,
        mat_luminarias: matLum,
        mat_asfalto: matAsf,
        mat_otros: (document.getElementById("sol-otros") ? document.getElementById("sol-otros").value.trim() : ""),
        is_voting_center: isVotingBool,
        voting_center_name: vcFinal,
        households_count: (effectiveTipo === "comunidad" || effectiveTipo === "bacheo") ? Math.max(0, Number(document.getElementById("sol-hogares").value) || 0) : 0,
        members_per_household: effectiveTipo === "comunidad" ? Math.max(1, Number(document.getElementById("sol-pers-hogar").value) || 1) : 1,
        benefited_people_count:
          effectiveTipo === "comunidad"
            ? Math.max(0, Number(document.getElementById("sol-pers-hogar").value) || 0)
            : effectiveTipo === "familia"
              ? Math.max(1, famVotos)
              : 0,
        family_members_total: effectiveTipo === "familia" ? Math.max(1, famVotos) : 1,
        adult_voters_count: famVotos,
        sara_zelaya_verified: statusVal === "en_proceso" ? (saraChoice !== "unset") : (existing ? Boolean(existing.sara_zelaya_verified) : false),
        sara_zelaya_present: statusVal === "en_proceso" ? (saraChoice === "si") : (existing ? Boolean(existing.sara_zelaya_present) : false),
        received_at: receivedVal || new Date().toISOString(),
        scheduled_delivery_at: statusVal === "en_proceso" && schedVal ? schedVal : (existing ? existing.scheduled_delivery_at : null),
        assigned_responsible: gNombre,
        is_postponed: statusVal === "en_proceso" ? postponedVal : false,
        beneficiary_full_name: benefName || gNombre,
        beneficiary_phone: benefPhone || gContacto,
        exact_address: "",
        notes: document.getElementById("pii-notes").value.trim()
      };

      var bacheoAntesFile = (!existing && effectiveTipo === "bacheo" && bacheoAntesEl && bacheoAntesEl.files) ? bacheoAntesEl.files[0] : null;
      var req = existing ? api.updateSolicitud(existing.id, payload) : api.createSolicitud(payload);
      req
        .then(function (savedRes) {
          var p = api.ensureColoniaExists(coloniaFinal, currentLat, currentLng, isVotingBool, vcFinal);
          if (bacheoAntesFile && savedRes && savedRes.id) {
            return p.then(function () {
              return api.uploadOptimizedAnexo(savedRes.id, "antes", bacheoAntesFile, state.profile.id);
            });
          }
          return p;
        })
        .then(function () {
          closeModal();
          onSaved();
        })
        .catch(function (err) {
          showStepErr(err.message);
          saveBtn.disabled = false;
          saveBtn.textContent = existing ? "Guardar Cambios" : isBacheo ? "Guardar Bacheo" : "Guardar Solicitud";
        });
    });
  }

  function openMoveToProcessModal(solicitud, isPostpone, onConfirm) {
    var modalRoot = document.getElementById("modal-root");
    var respName = solicitud.gestor_nombre || solicitud.assigned_responsible || "Gestor asignado";
    var mpSaraChoice = solicitud.sara_zelaya_verified ? (solicitud.sara_zelaya_present ? "si" : "no") : "unset";
    modalRoot.innerHTML =
      '<div class="modal-backdrop">' +
      '  <div class="glass-strong modal-box modal-box-sm">' +
      '    <div style="display:flex;justify-content:space-between;align-items:flex-start;">' +
      '      <div><span class="badge badge-amarillo">' + (isPostpone ? "Posponer Entrega" : "Pasar a En Proceso") + '</span><h3 style="font-size:18px;font-weight:800;margin-top:6px;">' + utils.escapeHtml(solicitud.code + " · " + solicitud.title) + "</h3></div>" +
      '      <button type="button" id="mp-close" class="btn btn-soft" style="padding:6px 10px;">✕</button>' +
      "    </div>" +
      '    <form id="mp-form" style="margin-top:16px;display:flex;flex-direction:column;gap:12px;">' +
      '      <div class="alert alert-info" style="padding:9px 12px;">👤 <strong>Responsable (Gestor):</strong> ' + utils.escapeHtml(respName) + "</div>" +
      '      <div><label class="field-label">' + (isPostpone ? "Nueva Fecha y Hora de Entrega (12h a. m. / p. m.) *" : "Fecha y Hora de Entrega (12h a. m. / p. m.) *") + "</label>" + utils.render12hPickerHtml("mp-date", solicitud.scheduled_delivery_at, true) + "</div>" +
      '      <div class="alert alert-success">' +
      '        <div class="field-label" style="color:#065f46;">Verificación Obligatoria · Sara Zelaya *</div>' +
      '        <p style="font-size:11px;margin-bottom:8px;">Confirma si Sara Zelaya asistirá o participa en esta entrega antes de programar.</p>' +
      '        <div class="grid-2">' +
      '          <button type="button" id="mp-sara-si" class="btn ' + (mpSaraChoice === "si" ? "btn-emerald" : "btn-soft") + '"><span class="sara-dot"></span>Sí · Sara Zelaya</button>' +
      '          <button type="button" id="mp-sara-no" class="btn ' + (mpSaraChoice === "no" ? "btn-primary" : "btn-soft") + '">No asiste</button>' +
      "        </div>" +
      "      </div>" +
      '      <div class="alert alert-info">🔔 Al guardar se ' + (isPostpone ? "eliminará el evento del día anterior, se avisará del cambio y se creará el nuevo evento pospuesto" : "creará automáticamente el evento en el calendario") + ' con <strong>alarma crítica 5 horas antes</strong>.</div>' +
      '      <div id="mp-err" class="alert alert-danger hidden"></div>' +
      '      <div style="display:flex;justify-content:flex-end;gap:8px;">' +
      '        <button type="button" id="mp-cancel" class="btn btn-soft">Cancelar</button>' +
      '        <button type="submit" id="mp-save" class="btn btn-primary">' + (isPostpone ? "Guardar Nueva Fecha" : "Programar y Crear Evento") + "</button>" +
      "      </div>" +
      "    </form>" +
      "  </div>" +
      "</div>";

    function close() { modalRoot.innerHTML = ""; }
    document.getElementById("mp-close").addEventListener("click", close);
    document.getElementById("mp-cancel").addEventListener("click", close);

    document.getElementById("mp-sara-si").addEventListener("click", function () {
      mpSaraChoice = "si";
      document.getElementById("mp-sara-si").className = "btn btn-emerald";
      document.getElementById("mp-sara-no").className = "btn btn-soft";
    });
    document.getElementById("mp-sara-no").addEventListener("click", function () {
      mpSaraChoice = "no";
      document.getElementById("mp-sara-si").className = "btn btn-soft";
      document.getElementById("mp-sara-no").className = "btn btn-primary";
    });

    document.getElementById("mp-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var er = document.getElementById("mp-err");
      er.classList.add("hidden");
      if (mpSaraChoice === "unset") {
        er.textContent = "Debes completar la verificación obligatoria de Sara Zelaya (Sí o No).";
        er.classList.remove("hidden");
        return;
      }
      var pickedIso = utils.read12hPickerIso("mp-date");
      if (!pickedIso) {
        er.textContent = "Selecciona la fecha y hora de entrega.";
        er.classList.remove("hidden");
        return;
      }
      var saveBtn = document.getElementById("mp-save");
      saveBtn.disabled = true;
      onConfirm({
        scheduled_delivery_at: pickedIso,
        sara_zelaya_present: mpSaraChoice === "si"
      })
        .then(close)
        .catch(function (err) {
          er.textContent = err.message;
          er.classList.remove("hidden");
          saveBtn.disabled = false;
        });
    });
  }

  function bindAnexoManager(opts) {
    var grid = document.getElementById(opts.gridId);
    var info = document.getElementById(opts.infoId);
    var errEl = document.getElementById(opts.errId);
    var upAntes = document.getElementById(opts.upAntesId);
    var upDespues = document.getElementById(opts.upDespuesId);

    function showAnexoErr(msg) {
      if (!errEl) return;
      errEl.textContent = msg;
      errEl.classList.remove("hidden");
    }

    function reload() {
      return api.fetchAnexos(opts.solicitudId).then(function (list) {
        if (!grid) return;
        if (!list.length) {
          grid.innerHTML = '<p style="font-size:12px;color:#64748b;grid-column:1 / -1;">Sin fotos adjuntas aún. Puedes subir fotos Antes y Después en WebP optimizado.</p>';
          return;
        }
        grid.innerHTML = list
          .map(function (ax) {
            var canDel = opts.profile && (opts.profile.role === "superadmin" || ax.uploaded_by === opts.profile.id);
            return (
              '<div style="border-radius:14px;overflow:hidden;background:#ffffff;border:1px solid #e2e8f0;display:flex;flex-direction:column;">' +
              (ax.signedUrl
                ? '<a href="' + ax.signedUrl + '" target="_blank" rel="noreferrer"><img src="' + ax.signedUrl + '" style="width:100%;height:125px;object-fit:cover;display:block;" /></a>'
                : "") +
              '  <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 8px;font-size:10.5px;font-weight:800;gap:6px;">' +
              '    <span>' + utils.escapeHtml(ax.phase.toUpperCase()) + " · " + Math.round(ax.size_bytes / 1024) + " KB</span>" +
              (canDel ? '<button type="button" data-del-ax="' + ax.id + '" class="btn btn-danger-soft" style="padding:3px 7px;font-size:10px;">🗑</button>' : "") +
              "  </div>" +
              "</div>"
            );
          })
          .join("");

        grid.querySelectorAll("[data-del-ax]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            var ax = list.find(function (x) { return x.id === btn.getAttribute("data-del-ax"); });
            if (!ax) return;
            api
              .deleteAnexo(ax)
              .then(function () {
                reload();
                if (typeof opts.onChanged === "function") opts.onChanged();
              })
              .catch(function (err) { showAnexoErr(err.message); });
          });
        });
      });
    }

    reload();

    [
      { el: upAntes, phase: "antes" },
      { el: upDespues, phase: "despues" }
    ].forEach(function (pair) {
      if (!pair.el) return;
      pair.el.addEventListener("change", function () {
        var file = pair.el.files && pair.el.files[0];
        if (!file) return;
        pair.el.value = "";
        if (errEl) errEl.classList.add("hidden");
        api
          .uploadOptimizedAnexo(opts.solicitudId, pair.phase, file, opts.profile.id)
          .then(function (res) {
            if (info) {
              info.classList.remove("hidden");
              info.textContent = 'Foto "' + pair.phase + '" guardada y optimizada: ' + Math.round(res.originalBytes / 1024) + " KB → " + Math.round(res.optimizedBytes / 1024) + " KB";
            }
            return reload();
          })
          .then(function () {
            if (typeof opts.onChanged === "function") opts.onChanged();
          })
          .catch(function (err) { showAnexoErr(err.message); });
      });
    });
  }

  function openDeliverModal(state, solicitud, onConfirmed) {
    var modalRoot = document.getElementById("modal-root");
    var isBacheo = solicitud.tipo === "bacheo";
    var needSaraConfirm = !solicitud.sara_zelaya_verified;
    var dlvSaraChoice = solicitud.sara_zelaya_verified ? (solicitud.sara_zelaya_present ? "si" : "no") : "unset";
    var confirmLabel = isBacheo ? "✓ Confirmar y Finalizar Bacheo" : "✓ Confirmar y Marcar Entregada";
    var asfaltoItem = (state.inventoryItems || []).find(function (it) { return it.slug === "asfalto"; });
    var estAsfalto = Number(solicitud.mat_asfalto) || 0;
    if (!estAsfalto && Array.isArray(solicitud.materials_json)) {
      var foundAsf = solicitud.materials_json.find(function (m) { return m && m.slug === "asfalto"; });
      if (foundAsf) estAsfalto = Number(foundAsf.quantity) || 0;
    }

    modalRoot.innerHTML =
      '<div class="modal-backdrop">' +
      '  <div class="glass-strong modal-box" style="max-width:660px;">' +
      '    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">' +
      "      <div>" +
      '        <span class="badge badge-verde">' + (isBacheo ? "Finalizar Bacheo" : "Completar Entrega") + "</span> " +
      '        <span class="badge badge-dark">' + utils.escapeHtml(solicitud.code) + "</span>" +
      (solicitud.sara_zelaya_present ? ' <span class="badge badge-sara"><span class="sara-dot"></span>Sara Zelaya</span>' : "") +
      '        <h3 style="font-size:19px;font-weight:800;margin-top:6px;">' + utils.escapeHtml(solicitud.title) + "</h3>" +
      '        <p style="font-size:12px;color:#64748b;font-weight:600;margin-top:2px;">📍 ' + utils.escapeHtml(solicitud.colonia_canton) + " · " + utils.escapeHtml(utils.formatMaterials(solicitud)) + "</p>" +
      "      </div>" +
      '      <button type="button" id="dlv-close" class="btn btn-soft" style="padding:6px 10px;">✕</button>' +
      "    </div>" +
      (needSaraConfirm
        ? '    <div class="alert alert-success" style="margin-top:14px;">' +
          '      <div class="field-label" style="color:#065f46;">Verificación Obligatoria · Sara Zelaya *</div>' +
          '      <p style="font-size:11px;margin-bottom:8px;">Confirma si Sara Zelaya participó en esta entrega antes de finalizar.</p>' +
          '      <div class="grid-2">' +
          '        <button type="button" id="dlv-sara-si" class="btn btn-soft"><span class="sara-dot"></span>Sí · Sara Zelaya</button>' +
          '        <button type="button" id="dlv-sara-no" class="btn btn-soft">No asistió</button>' +
          "      </div>" +
          "    </div>"
        : "") +
      (isBacheo
        ? '    <div class="sub-card" style="margin-top:16px;display:flex;flex-direction:column;gap:8px;">' +
          '      <div class="field-label">🛢️ Validación Final de Bolsas de Asfalto Utilizadas *</div>' +
          '      <p style="font-size:11.5px;color:#475569;font-weight:600;">Estimado inicial: <strong>' + estAsfalto + " bolsas</strong> · Stock actual en Inventario: <strong>" + (asfaltoItem ? asfaltoItem.stock_current : 0) + " bolsas</strong>. Ingresa el total final utilizado (reemplaza el estimado para restarlo del inventario).</p>" +
          '      <input id="dlv-asfalto-real" type="text" inputmode="numeric" class="input-glass" placeholder="Cantidad final real utilizada..." value="' + (estAsfalto > 0 ? String(estAsfalto) : "") + '" />' +
          "    </div>"
        : "") +
      '    <div class="sub-card" style="margin-top:14px;display:flex;flex-direction:column;gap:10px;">' +
      '      <div class="field-label">📷 ' + (isBacheo ? "Fotos del Bacheo (Antes y Después de una sola vez — WebP)" : "Anexos Fotográficos de la Entrega (Antes / Después — WebP Optimizado)") + "</div>" +
      '      <div class="grid-2">' +
      '        <label class="btn btn-soft" style="border:1px dashed #06b6d4;cursor:pointer;">📷 Subir Foto Antes<input id="dlv-up-antes" type="file" accept="image/*" class="hidden" /></label>' +
      '        <label class="btn btn-soft" style="border:1px dashed #10b981;cursor:pointer;">📷 Subir Foto Después<input id="dlv-up-despues" type="file" accept="image/*" class="hidden" /></label>' +
      "      </div>" +
      '      <div id="dlv-comp-info" class="hidden alert alert-success" style="padding:8px 10px;"></div>' +
      '      <div id="dlv-anexos-grid" class="grid-3"></div>' +
      "    </div>" +
      '    <div id="dlv-err" class="alert alert-danger hidden" style="margin-top:12px;"></div>' +
      '    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">' +
      '      <button type="button" id="dlv-cancel" class="btn btn-soft">Cancelar</button>' +
      '      <button type="button" id="dlv-confirm" class="btn btn-emerald">' + confirmLabel + "</button>" +
      "    </div>" +
      "  </div>" +
      "</div>";

    var asfRealEl = document.getElementById("dlv-asfalto-real");
    if (asfRealEl) utils.bindCleanNumeric(asfRealEl);

    if (needSaraConfirm) {
      document.getElementById("dlv-sara-si").addEventListener("click", function () {
        dlvSaraChoice = "si";
        document.getElementById("dlv-sara-si").className = "btn btn-emerald";
        document.getElementById("dlv-sara-no").className = "btn btn-soft";
      });
      document.getElementById("dlv-sara-no").addEventListener("click", function () {
        dlvSaraChoice = "no";
        document.getElementById("dlv-sara-si").className = "btn btn-soft";
        document.getElementById("dlv-sara-no").className = "btn btn-primary";
      });
    }

    function close() { modalRoot.innerHTML = ""; }
    document.getElementById("dlv-close").addEventListener("click", close);
    document.getElementById("dlv-cancel").addEventListener("click", close);

    bindAnexoManager({
      solicitudId: solicitud.id,
      profile: state.profile,
      gridId: "dlv-anexos-grid",
      infoId: "dlv-comp-info",
      errId: "dlv-err",
      upAntesId: "dlv-up-antes",
      upDespuesId: "dlv-up-despues"
    });

    document.getElementById("dlv-confirm").addEventListener("click", function () {
      var er = document.getElementById("dlv-err");
      er.classList.add("hidden");
      var extraPayload = {};
      if (needSaraConfirm) {
        if (dlvSaraChoice === "unset") {
          er.textContent = "Confirma si Sara Zelaya participó en esta entrega (Sí o No).";
          er.classList.remove("hidden");
          return;
        }
        extraPayload.sara_zelaya_verified = true;
        extraPayload.sara_zelaya_present = dlvSaraChoice === "si";
      }
      if (isBacheo) {
        var rawAsf = asfRealEl ? asfRealEl.value.trim() : "";
        if (rawAsf === "") {
          er.textContent = "Confirma cuántas bolsas de asfalto se utilizaron finalmente en este bacheo.";
          er.classList.remove("hidden");
          return;
        }
        var realQty = Math.max(0, Number(rawAsf) || 0);
        extraPayload.mat_asfalto = realQty;
        extraPayload.materials = asfaltoItem && realQty > 0 ? [{ item_id: asfaltoItem.id, quantity: realQty }] : [];
      }
      var btn = document.getElementById("dlv-confirm");
      btn.disabled = true;
      btn.textContent = "Finalizando entrega...";
      onConfirmed(extraPayload)
        .then(close)
        .catch(function (err) {
          er.textContent = err.message;
          er.classList.remove("hidden");
          btn.disabled = false;
          btn.textContent = confirmLabel;
        });
    });
  }

  function openEntregadaFichaModal(state, s, handlers) {
    var modalRoot = document.getElementById("modal-root");
    var sem = utils.getSemaphoreMeta(s.received_at, s.delivered_at);
    var pii = s.sensitive_payload || {};
    var dur = utils.formatLiveTimer(s.received_at, s.delivered_at);

    modalRoot.innerHTML =
      '<div class="modal-backdrop" id="ef-backdrop">' +
      '  <div class="glass-strong modal-box modal-box-wizard">' +
      '    <div class="ficha-hero">' +
      "      <div>" +
      '        <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">' +
      '          <span class="badge badge-dark">' + utils.escapeHtml(s.code) + "</span>" +
      '          <span class="badge badge-verde">' + (s.tipo === "bacheo" ? "✓ BACHEO FINALIZADO" : "✓ ENTREGADA") + "</span>" +
      '          <span class="badge ' + (s.tipo === "bacheo" ? "badge-amarillo" : "badge-sky") + '">' + (s.tipo === "comunidad" ? "COMUNIDAD" : s.tipo === "familia" ? "FAMILIA" : "🛣️ BACHEO") + "</span>" +
      (s.tipo !== "bacheo"
        ? '          <span class="badge ' + (s.origin_type === "consejo" ? "badge-purple" : "badge-sky") + '">' + (s.origin_type === "consejo" ? "CONSEJO" : "ESTRUCTURA") + "</span>" +
          '          <span class="badge ' + sem.badgeClass + '">' + utils.escapeHtml(sem.label) + "</span>"
        : "") +
      (s.sara_zelaya_present ? '          <span class="badge badge-sara"><span class="sara-dot"></span>Sara Zelaya</span>' : "") +
      "        </div>" +
      '        <h2 style="font-size:21px;font-weight:800;margin-top:8px;">' + utils.escapeHtml(s.title) + "</h2>" +
      "      </div>" +
      '      <button type="button" id="ef-close" class="btn btn-soft" style="padding:6px 10px;">✕</button>' +
      "    </div>" +
      '    <div style="display:flex;flex-direction:column;gap:12px;margin-top:16px;">' +
      '      <div class="grid-3">' +
      '        <div class="sub-card">' +
      '          <div class="field-label">Ubicación y Cobertura</div>' +
      '          <div style="font-size:13px;font-weight:800;">📍 ' + utils.escapeHtml(s.colonia_canton) + "</div>" +
      '          <div style="font-size:11.5px;color:#64748b;margin-top:4px;">Radio GIS: ' + s.radius_meters + " m</div>" +
      (s.is_voting_center
        ? '<div style="font-size:11.5px;color:#0e7490;font-weight:700;margin-top:4px;">🗳️ Centro de Votación: ' + utils.escapeHtml(s.voting_center_name || "Sí") + "</div>"
        : "") +
      "        </div>" +
      '        <div class="sub-card">' +
      '          <div class="field-label">Impacto y Materiales</div>' +
      '          <div style="font-size:13px;font-weight:800;">' +
      (s.tipo === "comunidad"
        ? (s.households_count || 0) + " hogares · " + (s.benefited_people_count || 0) + " personas"
        : s.tipo === "bacheo"
          ? (s.households_count || 0) + " viviendas beneficiadas"
          : (s.adult_voters_count || 0) + " votos mayores de edad") +
      "          </div>" +
      '          <div style="font-size:12px;color:#334155;font-weight:600;margin-top:6px;">' + utils.escapeHtml(utils.formatMaterials(s)) + "</div>" +
      "        </div>" +
      '        <div class="sub-card">' +
      '          <div class="field-label">' + (s.tipo === "bacheo" ? "Coordinación y Responsable" : "Gestión y Solicitante") + "</div>" +
      '          <div style="font-size:12.5px;font-weight:700;">' + (s.tipo === "bacheo" ? "Coordinó: " : "Gestionó: ") + utils.escapeHtml(s.gestor_nombre || "—") + "</div>" +
      (s.tipo !== "bacheo" ? '<div style="font-size:12px;color:#475569;margin-top:3px;">Beneficiario: ' + utils.escapeHtml(pii.beneficiary_full_name || s.title) + "</div>" : "") +
      (s.tipo !== "bacheo" && pii.beneficiary_phone ? '<div style="font-size:11.5px;color:#64748b;margin-top:2px;">Tel: ' + utils.escapeHtml(pii.beneficiary_phone) + "</div>" : "") +
      "        </div>" +
      "      </div>" +
      buildGpsActionBarHtml(s, "ef-jump-gis") +
      '      <div class="sub-card">' +
      '        <div class="field-label">Línea de Tiempo</div>' +
      '        <div class="' + (s.tipo === "bacheo" ? "grid-2" : "grid-3") + '" style="font-size:12px;font-weight:700;color:#334155;">' +
      (s.tipo !== "bacheo" ? "          <div>📥 Recibida: " + utils.formatDateTime12h(s.received_at) + "</div>" : "") +
      "          <div>📅 Programada: " + (s.scheduled_delivery_at ? utils.formatDateTime12h(s.scheduled_delivery_at) : "—") + "</div>" +
      "          <div>✅ " + (s.tipo === "bacheo" ? "Finalizado: " : "Entregada: ") + (s.delivered_at ? utils.formatDateTime12h(s.delivered_at) : "—") + (s.tipo !== "bacheo" ? " (⏱ " + dur + ")" : "") + "</div>" +
      "        </div>" +
      (pii.notes ? '<div style="margin-top:8px;padding-top:8px;border-top:1px solid rgba(148,163,184,0.2);font-size:12px;color:#475569;"><strong>Observaciones:</strong> ' + utils.escapeHtml(pii.notes) + "</div>" : "") +
      "      </div>" +
      '      <div class="sub-card" style="display:flex;flex-direction:column;gap:10px;">' +
      '        <div class="section-header">' +
      '          <div class="field-label" style="margin:0;">📷 Anexos Fotográficos de Entrega (Subir / Modificar Fotos)</div>' +
      '          <div style="display:flex;gap:8px;flex-wrap:wrap;">' +
      '            <label class="btn btn-soft" style="border:1px dashed #06b6d4;padding:7px 12px;cursor:pointer;">+ Foto Antes<input id="ef-up-antes" type="file" accept="image/*" class="hidden" /></label>' +
      '            <label class="btn btn-soft" style="border:1px dashed #10b981;padding:7px 12px;cursor:pointer;">+ Foto Después<input id="ef-up-despues" type="file" accept="image/*" class="hidden" /></label>' +
      "          </div>" +
      "        </div>" +
      '        <div id="ef-comp-info" class="hidden alert alert-success" style="padding:8px 10px;"></div>' +
      '        <div id="ef-err" class="hidden alert alert-danger"></div>' +
      '        <div id="ef-anexos-grid" class="grid-3"></div>' +
      "      </div>" +
      "    </div>" +
      '    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-top:16px;padding-top:12px;border-top:1px solid rgba(148,163,184,0.25);">' +
      '      <button type="button" id="ef-edit-steps" class="btn btn-soft">✏️ Editar por pasos</button>' +
      '      <button type="button" id="ef-done" class="btn btn-primary">Cerrar</button>' +
      "    </div>" +
      "  </div>" +
      "</div>";

    function close() { modalRoot.innerHTML = ""; }
    document.getElementById("ef-close").addEventListener("click", close);
    document.getElementById("ef-done").addEventListener("click", close);
    document.getElementById("ef-backdrop").addEventListener("click", function (e) {
      if (e.target.id === "ef-backdrop") close();
    });
    var efJump = document.getElementById("ef-jump-gis");
    if (efJump) {
      efJump.addEventListener("click", function () {
        close();
        if (handlers && handlers.focusOnGis) handlers.focusOnGis(s.id);
      });
    }
    document.getElementById("ef-edit-steps").addEventListener("click", function () {
      close();
      handlers.openSolicitudModal(s.tipo, s);
    });

    bindAnexoManager({
      solicitudId: s.id,
      profile: state.profile,
      gridId: "ef-anexos-grid",
      infoId: "ef-comp-info",
      errId: "ef-err",
      upAntesId: "ef-up-antes",
      upDespuesId: "ef-up-despues",
      onChanged: function () {
        api.fetchAnexos().then(function (all) { state.allAnexos = all; }).catch(function () {});
      }
    });
  }

  return {
    renderNavbar: renderNavbar,
    openLoginModal: openLoginModal,
    renderKanban: renderKanban,
    renderGisView: renderGisView,
    renderCalendarView: renderCalendarView,
    renderEstructuraView: renderEstructuraView,
    renderInventarioView: renderInventarioView,
    renderReportsView: renderReportsView,
    renderIaView: renderIaView,
    renderSuperadminView: renderSuperadminView,
    openSolicitudModal: openSolicitudModal,
    openMoveToProcessModal: openMoveToProcessModal,
    openDeliverModal: openDeliverModal
  };
})();
