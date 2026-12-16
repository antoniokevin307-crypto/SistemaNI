window.SistemaNI = window.SistemaNI || {};

window.SistemaNI.gis = (function () {
  var cfg = window.SistemaNI.CONFIG;
  var utils = window.SistemaNI.utils;
  var overviewMap = null;
  var overviewGroup = null;
  var pickerMap = null;
  var pickerGroup = null;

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

  function renderOverview(containerId, solicitudes, canEdit, onSelectSolicitud) {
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

    solicitudes.forEach(function (s) {
      var sem = utils.getSemaphoreMeta(s.received_at, s.delivered_at);
      var circle = L.circle([s.lat, s.lng], {
        radius: s.radius_meters,
        color: sem.dotColor,
        fillColor: sem.dotColor,
        fillOpacity: 0.16,
        weight: 2,
        dashArray: s.overlap_detected ? "5, 5" : undefined
      }).addTo(overviewGroup);

      var marker = L.marker([s.lat, s.lng], {
        icon: makePinIcon(sem.dotColor, s.sara_zelaya_present)
      }).addTo(overviewGroup);

      var wrap = document.createElement("div");
      wrap.style.minWidth = "215px";
      wrap.innerHTML =
        '<div style="font-size:12px;line-height:1.45">' +
        '<div style="font-weight:800;color:#0f172a;margin-bottom:2px">' + utils.escapeHtml(s.code + " · " + s.title) + "</div>" +
        '<div style="color:#0891b2;font-weight:700;font-size:11px;margin-bottom:3px">' + (s.origin_type === "consejo" ? "Consejo" : "Estructura") + " · " + utils.escapeHtml(s.tipo.toUpperCase()) + "</div>" +
        '<div style="color:#475569;margin-bottom:4px">' + utils.escapeHtml(s.colonia_canton) + " · Radio " + s.radius_meters + "m</div>" +
        '<div style="color:#334155;margin-bottom:4px">' + utils.escapeHtml(utils.formatMaterials(s)) + "</div>" +
        (s.sara_zelaya_present
          ? '<div style="display:inline-flex;align-items:center;gap:5px;background:#dcfce7;color:#15803d;padding:2px 8px;border-radius:999px;font-weight:700;font-size:11px;margin-bottom:4px"><span style="width:7px;height:7px;border-radius:999px;background:#22c55e;display:inline-block"></span>Sara Zelaya</div>'
          : "") +
        '<div style="font-weight:700;color:' + sem.dotColor + '">' + utils.escapeHtml(sem.label) + " (" + utils.escapeHtml(s.status.replace("_", " ")) + ")</div>" +
        "</div>";

      if (canEdit && onSelectSolicitud) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = "Abrir ficha completa";
        btn.style.cssText = "margin-top:6px;width:100%;padding:6px 8px;border-radius:8px;background:#0f172a;color:#fff;font-size:11px;font-weight:700;border:none;cursor:pointer;";
        btn.onclick = function () { onSelectSolicitud(s); };
        wrap.appendChild(btn);
      }

      marker.bindPopup(wrap);
      circle.on("click", function () { marker.openPopup(); });
    });

    setTimeout(function () {
      if (overviewMap) overviewMap.invalidateSize();
    }, 120);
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
      var sem = utils.getSemaphoreMeta(s.received_at, s.delivered_at);
      L.circle([s.lat, s.lng], {
        radius: s.radius_meters,
        color: sem.dotColor,
        fillColor: sem.dotColor,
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

  return {
    renderOverview: renderOverview,
    initPicker: initPicker,
    updatePicker: updatePicker,
    invalidatePicker: invalidatePicker,
    destroyPicker: destroyPicker
  };
})();
