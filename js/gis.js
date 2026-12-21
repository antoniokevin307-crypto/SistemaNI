window.SistemaNI = window.SistemaNI || {};

window.SistemaNI.gis = (function () {
  var cfg = window.SistemaNI.CONFIG;
  var utils = window.SistemaNI.utils;
  var overviewMap = null;
  var overviewGroup = null;
  var pickerMap = null;
  var pickerGroup = null;
  var miniMap = null;

  function makePinIcon(color, hasSara) {
    return L.divIcon({
      className: "custom-gis-pin",
      html:
        '<div style="position:relative;width:18px;height:18px;border-radius:9999px;background:' +
        color +
        ';border:3px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.35);">' +
        (hasSara
          ? '<span style="position:absolute;top:-5px;right:-5px;width:10px;height:10px;border-radius:9999px;background:#22c55e;border:2px solid #ffffff;"></span>'
          : "") +
        "</div>",
      iconSize: [18, 18],
      iconAnchor: [9, 9]
    });
  }

  function getItemVisualMeta(s) {
    if (s.tipo === "bacheo") {
      var done = s.status === "entregada";
      return {
        dotColor: done ? "#10b981" : "#06b6d4",
        label: done ? "Bacheo Finalizado" : "Bacheo Programado"
      };
    }
    var sem = utils.getSemaphoreMeta(s.received_at, s.delivered_at);
    return {
      dotColor: sem.dotColor,
      label: sem.label + " (" + s.status.replace("_", " ") + ")"
    };
  }

  function renderOverview(containerId, solicitudes, canEdit, onSelectSolicitud, focusId) {
    var el = document.getElementById(containerId);
    if (!el) return;

    if (overviewMap) {
      overviewMap.remove();
      overviewMap = null;
    }

    overviewMap = L.map(el, {
      center: [cfg.CENTER_LAT, cfg.CENTER_LNG],
      zoom: cfg.DEFAULT_ZOOM
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19
    }).addTo(overviewMap);

    overviewGroup = L.layerGroup().addTo(overviewMap);
    var markersById = {};

    solicitudes.forEach(function (s) {
      var vis = getItemVisualMeta(s);
      var nav = utils.buildNavigationUrls(s.lat, s.lng);
      var circle = L.circle([s.lat, s.lng], {
        radius: s.radius_meters,
        color: vis.dotColor,
        fillColor: vis.dotColor,
        fillOpacity: 0.16,
        weight: 2,
        dashArray: s.overlap_detected ? "5, 5" : undefined
      }).addTo(overviewGroup);

      var marker = L.marker([s.lat, s.lng], {
        icon: makePinIcon(vis.dotColor, s.sara_zelaya_present)
      }).addTo(overviewGroup);
      markersById[s.id] = { marker: marker, sol: s };

      var wrap = document.createElement("div");
      wrap.style.minWidth = "225px";
      wrap.innerHTML =
        '<div style="font-size:12px;line-height:1.45">' +
        '<div style="font-weight:800;color:#0f172a;margin-bottom:2px">' + utils.escapeHtml(s.code + " · " + s.title) + "</div>" +
        '<div style="color:#0891b2;font-weight:700;font-size:11px;margin-bottom:3px">' + (s.origin_type === "consejo" ? "Consejo" : "Estructura") + " · " + utils.escapeHtml(s.tipo.toUpperCase()) + "</div>" +
        '<div style="color:#475569;margin-bottom:4px">' + utils.escapeHtml(s.colonia_canton) + " · Radio " + s.radius_meters + "m</div>" +
        '<div style="color:#334155;margin-bottom:4px">' + utils.escapeHtml(utils.formatMaterials(s)) + "</div>" +
        (s.sara_zelaya_present
          ? '<div style="display:inline-flex;align-items:center;gap:5px;background:#dcfce7;color:#15803d;padding:2px 8px;border-radius:999px;font-weight:700;font-size:11px;margin-bottom:4px"><span style="width:7px;height:7px;border-radius:999px;background:#22c55e;display:inline-block"></span>Sara Zelaya</div>'
          : "") +
        '<div style="font-weight:700;color:' + vis.dotColor + ';margin-bottom:6px;">' + utils.escapeHtml(vis.label) + "</div>" +
        '<div style="display:flex;gap:5px;margin-bottom:5px;">' +
        '  <a href="' + nav.googleMaps + '" target="_blank" rel="noreferrer" style="flex:1;text-align:center;padding:5px 6px;border-radius:8px;background:#eff6ff;color:#1d4ed8;font-size:11px;font-weight:800;text-decoration:none;border:1px solid #bfdbfe;">Google Maps</a>' +
        '  <a href="' + nav.waze + '" target="_blank" rel="noreferrer" style="flex:1;text-align:center;padding:5px 6px;border-radius:8px;background:#ecfeff;color:#0e7490;font-size:11px;font-weight:800;text-decoration:none;border:1px solid #a5f3fc;">Waze</a>' +
        "</div>" +
        "</div>";

      if (onSelectSolicitud) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = canEdit ? "Abrir ficha completa" : "Ver ficha";
        btn.style.cssText = "width:100%;padding:6px 8px;border-radius:8px;background:#0f172a;color:#fff;font-size:11px;font-weight:700;border:none;cursor:pointer;";
        btn.onclick = function () { onSelectSolicitud(s); };
        wrap.appendChild(btn);
      }

      marker.bindPopup(wrap);
      circle.on("click", function () { marker.openPopup(); });
    });

    setTimeout(function () {
      if (!overviewMap) return;
      overviewMap.invalidateSize();
      if (focusId && markersById[focusId]) {
        var target = markersById[focusId];
        overviewMap.setView([target.sol.lat, target.sol.lng], 17, { animate: true });
        target.marker.openPopup();
      }
    }, 150);
  }

  function initPicker(containerId, lat, lng, radiusMeters, otherSolicitudes, onPick) {
    var el = document.getElementById(containerId);
    if (!el) return;

    if (pickerMap) {
      pickerMap.remove();
      pickerMap = null;
    }

    pickerMap = L.map(el, {
      center: [lat, lng],
      zoom: cfg.DEFAULT_ZOOM
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19
    }).addTo(pickerMap);

    pickerGroup = L.layerGroup().addTo(pickerMap);

    pickerMap.on("click", function (e) {
      if (onPick) {
        onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      }
    });

    updatePicker(lat, lng, radiusMeters, otherSolicitudes);
    setTimeout(function () {
      if (pickerMap) pickerMap.invalidateSize();
    }, 150);
  }

  function updatePicker(lat, lng, radiusMeters, otherSolicitudes) {
    if (!pickerMap || !pickerGroup) return;
    pickerGroup.clearLayers();

    (otherSolicitudes || []).forEach(function (s) {
      var vis = getItemVisualMeta(s);
      L.circle([s.lat, s.lng], {
        radius: s.radius_meters,
        color: vis.dotColor,
        fillColor: vis.dotColor,
        fillOpacity: 0.08,
        weight: 1
      }).addTo(pickerGroup);
    });

    L.circle([lat, lng], {
      radius: radiusMeters,
      color: "#06b6d4",
      fillColor: "#06b6d4",
      fillOpacity: 0.22,
      weight: 2.5
    }).addTo(pickerGroup);

    L.marker([lat, lng], {
      icon: makePinIcon("#06b6d4", false)
    }).addTo(pickerGroup);

    pickerMap.panTo([lat, lng], { animate: true });
  }

  function invalidatePicker() {
    if (pickerMap) {
      setTimeout(function () { pickerMap.invalidateSize(); }, 80);
    }
  }

  function destroyPicker() {
    if (pickerMap) {
      pickerMap.remove();
      pickerMap = null;
      pickerGroup = null;
    }
  }

  function renderMiniMap(containerId, sol) {
    var el = document.getElementById(containerId);
    if (!el || !sol) return;
    destroyMiniMap();
    var sem = utils.getSemaphoreMeta(sol.received_at, sol.delivered_at);
    miniMap = L.map(el, {
      center: [sol.lat, sol.lng],
      zoom: 16,
      zoomControl: true,
      attributionControl: false
    });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(miniMap);
    L.circle([sol.lat, sol.lng], {
      radius: sol.radius_meters || 200,
      color: sem.dotColor,
      fillColor: sem.dotColor,
      fillOpacity: 0.2,
      weight: 2
    }).addTo(miniMap);
    L.marker([sol.lat, sol.lng], {
      icon: makePinIcon(sem.dotColor, sol.sara_zelaya_present)
    }).addTo(miniMap);
    setTimeout(function () {
      if (miniMap) miniMap.invalidateSize();
    }, 140);
  }

  function destroyMiniMap() {
    if (miniMap) {
      miniMap.remove();
      miniMap = null;
    }
  }

  return {
    renderOverview: renderOverview,
    initPicker: initPicker,
    updatePicker: updatePicker,
    invalidatePicker: invalidatePicker,
    destroyPicker: destroyPicker,
    renderMiniMap: renderMiniMap,
    destroyMiniMap: destroyMiniMap
  };
})();
