window.SistemaNI = window.SistemaNI || {};

window.SistemaNI.utils = (function () {
  function normalizeDui(raw) {
    return String(raw || "").replace(/\D/g, "").slice(0, 9);
  }

  function formatDuiInput(raw) {
    var d = normalizeDui(raw);
    if (d.length <= 8) return d;
    return d.slice(0, 8) + "-" + d.slice(8);
  }

  function duiToEmail(raw) {
    return normalizeDui(raw) + "@santiagodemaria.internal";
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Limpia ceros iniciales al escribir números (ej. "02" -> "2")
  function bindCleanNumeric(inputEl) {
    if (!inputEl) return;
    inputEl.addEventListener("input", function () {
      var digits = inputEl.value.replace(/\D/g, "");
      if (digits.length > 1) {
        digits = digits.replace(/^0+/, "") || "0";
      }
      inputEl.value = digits;
    });
    inputEl.addEventListener("focus", function () {
      if (inputEl.value === "0") {
        inputEl.value = "";
      }
    });
  }

  function getSemaphoreMeta(receivedAt, deliveredAt, nowMs) {
    var start = new Date(receivedAt).getTime();
    var end = deliveredAt ? new Date(deliveredAt).getTime() : (nowMs || Date.now());
    var days = Math.max(0, end - start) / 86400000;
    if (days <= 10) {
      return { color: "verde", days: days, label: "En tiempo (0–10d)", dotColor: "#10b981", badgeClass: "badge-verde", ringClass: "sem-verde" };
    }
    if (days <= 20) {
      return { color: "amarillo", days: days, label: "Atención (11–20d)", dotColor: "#f59e0b", badgeClass: "badge-amarillo", ringClass: "sem-amarillo" };
    }
    return { color: "rojo", days: days, label: "Crítico (21–30+d)", dotColor: "#ef4444", badgeClass: "badge-rojo", ringClass: "sem-rojo" };
  }

  function formatLiveTimer(receivedAt, deliveredAt, nowMs) {
    var start = new Date(receivedAt).getTime();
    var end = deliveredAt ? new Date(deliveredAt).getTime() : (nowMs || Date.now());
    var totalSec = Math.floor(Math.max(0, end - start) / 1000);
    var days = Math.floor(totalSec / 86400);
    var hours = Math.floor((totalSec % 86400) / 3600);
    var mins = Math.floor((totalSec % 3600) / 60);
    var secs = totalSec % 60;
    function pad(n) { return String(n).padStart(2, "0"); }
    if (days > 0) return days + "d " + pad(hours) + "h " + pad(mins) + "m";
    return pad(hours) + ":" + pad(mins) + ":" + pad(secs);
  }

  function formatMaterials(s) {
    var parts = [];
    if (Array.isArray(s.materials_json) && s.materials_json.length > 0) {
      s.materials_json.forEach(function (m) {
        if (m && Number(m.quantity) > 0) {
          parts.push(m.quantity + " " + m.name + (m.unit ? " (" + m.unit + ")" : ""));
        }
      });
    } else {
      if (s.mat_asfalto > 0) parts.push(s.mat_asfalto + " bolsas de asfalto");
      if (s.mat_cemento > 0) parts.push(s.mat_cemento + " cemento");
      if (s.mat_laminas > 0) parts.push(s.mat_laminas + " láminas");
      if (s.mat_luminarias > 0) parts.push(s.mat_luminarias + " lámparas");
    }
    if (s.mat_otros && s.mat_otros.trim()) parts.push(s.mat_otros.trim());
    return parts.length ? parts.join(" · ") : "Sin materiales especificados";
  }

  function toLocalDatetimeInput(iso) {
    var d = iso ? new Date(iso) : new Date(Date.now() + 86400000);
    function pad(n) { return String(n).padStart(2, "0"); }
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function formatDateTime12h(iso, dateStyle) {
    if (!iso) return "—";
    return new Date(iso).toLocaleString("es-SV", {
      dateStyle: dateStyle || "medium",
      timeStyle: "short",
      hour12: true
    });
  }

  function formatDateOnly(iso) {
    if (!iso) return "—";
    return new Date(iso).toLocaleDateString("es-SV", {
      year: "numeric",
      month: "short",
      day: "numeric"
    });
  }

  function render12hPickerHtml(prefix, isoValue, defaultTomorrow) {
    var d = isoValue ? new Date(isoValue) : (defaultTomorrow ? new Date(Date.now() + 86400000) : null);
    function pad(n) { return String(n).padStart(2, "0"); }
    var dateVal = d ? d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) : "";
    var h24 = d ? d.getHours() : 9;
    var ampm = h24 >= 12 ? "PM" : "AM";
    var h12 = h24 % 12 || 12;
    var minVal = d ? d.getMinutes() : 0;

    var hourOpts = "";
    for (var h = 1; h <= 12; h++) {
      hourOpts += '<option value="' + h + '" ' + (h === h12 ? "selected" : "") + ">" + pad(h) + "</option>";
    }
    var minOpts = "";
    for (var m = 0; m < 60; m++) {
      minOpts += '<option value="' + m + '" ' + (m === minVal ? "selected" : "") + ">" + pad(m) + "</option>";
    }

    return (
      '<div style="display:grid;grid-template-columns:1.35fr 0.7fr 0.7fr 0.78fr;gap:6px;">' +
      '  <input id="' + prefix + '-date" type="date" class="input-glass" value="' + dateVal + '" />' +
      '  <select id="' + prefix + '-hour" class="input-glass" aria-label="Hora">' + hourOpts + "</select>" +
      '  <select id="' + prefix + '-min" class="input-glass" aria-label="Minutos">' + minOpts + "</select>" +
      '  <select id="' + prefix + '-ampm" class="input-glass" aria-label="AM o PM">' +
      '    <option value="AM" ' + (ampm === "AM" ? "selected" : "") + ">a. m.</option>" +
      '    <option value="PM" ' + (ampm === "PM" ? "selected" : "") + ">p. m.</option>" +
      "  </select>" +
      "</div>"
    );
  }

  function read12hPickerIso(prefix) {
    var dEl = document.getElementById(prefix + "-date");
    var hEl = document.getElementById(prefix + "-hour");
    var mEl = document.getElementById(prefix + "-min");
    var apEl = document.getElementById(prefix + "-ampm");
    if (!dEl || !dEl.value) return "";
    var parts = dEl.value.split("-");
    if (parts.length !== 3) return "";
    var h12 = Number(hEl ? hEl.value : 9) || 9;
    var min = Number(mEl ? mEl.value : 0) || 0;
    var ampm = apEl ? apEl.value : "AM";
    var h24 = ampm === "PM" ? (h12 === 12 ? 12 : h12 + 12) : (h12 === 12 ? 0 : h12);
    var dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), h24, min, 0);
    return isNaN(dt.getTime()) ? "" : dt.toISOString();
  }

  function optimizeImage(file, maxDim, quality) {
    maxDim = maxDim || 1280;
    quality = quality || 0.78;
    return createImageBitmap(file).then(function (bitmap) {
      var ratio = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      var w = Math.max(1, Math.round(bitmap.width * ratio));
      var h = Math.max(1, Math.round(bitmap.height * ratio));
      var canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();

      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (webp) {
          if (webp && webp.type === "image/webp") {
            resolve({ blob: webp, mimeType: "image/webp", ext: "webp", size: webp.size });
          } else {
            canvas.toBlob(function (jpg) {
              if (!jpg) return reject(new Error("No se pudo comprimir la foto"));
              resolve({ blob: jpg, mimeType: "image/jpeg", ext: "jpg", size: jpg.size });
            }, "image/jpeg", quality);
          }
        }, "image/webp", quality);
      });
    });
  }

  function toIcsUtc(iso) {
    return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  }

  function escapeIcs(text) {
    return String(text || "")
      .replace(/\\/g, "\\\\")
      .replace(/\n/g, "\\n")
      .replace(/,/g, "\\,")
      .replace(/;/g, "\\;");
  }

  function downloadIcs(events, filename) {
    var stamp = toIcsUtc(new Date().toISOString());
    var lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Sistema NI//Santiago de Maria GIS//ES",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:Sistema NI - Santiago de María",
      "X-WR-TIMEZONE:America/El_Salvador",
      "REFRESH-INTERVAL;VALUE=DURATION:PT1M",
      "X-PUBLISHED-TTL:PT1M"
    ];

    events.filter(function (ev) { return ev.sync_status !== "cancelado"; }).forEach(function (ev) {
      var alarmH = Math.max(1, Math.round((ev.alarm_minutes_before || 300) / 60));
      lines.push(
        "BEGIN:VEVENT",
        "UID:" + ev.uid_ics,
        "SEQUENCE:" + (ev.sequence || 0),
        "DTSTAMP:" + stamp,
        "DTSTART:" + toIcsUtc(ev.start_at),
        "DTEND:" + toIcsUtc(ev.end_at),
        "SUMMARY:" + escapeIcs(ev.title),
        "DESCRIPTION:" + escapeIcs(ev.description),
        "LOCATION:" + escapeIcs(ev.location_text),
        "GEO:" + ev.lat + ";" + ev.lng,
        "PRIORITY:1",
        "X-APPLE-URGENT:TRUE",
        "CATEGORIES:" + (ev.sara_zelaya_present ? "Sara Zelaya,Ayuda Social" : "Ayuda Social"),
        "STATUS:CONFIRMED",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "TRIGGER:-PT" + alarmH + "H",
        "DESCRIPTION:" + escapeIcs("ALERTA CRÍTICA " + alarmH + "h antes: " + ev.title),
        "END:VALARM",
        "BEGIN:VALARM",
        "ACTION:AUDIO",
        "TRIGGER:-PT15M",
        "END:VALARM",
        "END:VEVENT"
      );
    });
    lines.push("END:VCALENDAR");

    var blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename || "santiago-de-maria.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function buildGoogleCalendarUrl(ev) {
    var params = new URLSearchParams({
      action: "TEMPLATE",
      text: ev.title,
      dates: toIcsUtc(ev.start_at) + "/" + toIcsUtc(ev.end_at),
      details: ev.description + "\n\nRecordatorio crítico configurado: 5 horas antes.",
      location: ev.location_text
    });
    return "https://calendar.google.com/calendar/render?" + params.toString();
  }

  function buildNavigationUrls(lat, lng) {
    var nLat = Number(lat) || 0;
    var nLng = Number(lng) || 0;
    var coords = nLat.toFixed(6) + "," + nLng.toFixed(6);
    return {
      googleMaps: "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(coords),
      waze: "https://waze.com/ul?ll=" + encodeURIComponent(coords) + "&navigate=yes",
      coordsText: nLat.toFixed(5) + ", " + nLng.toFixed(5)
    };
  }

  function detectDevicePlatform() {
    var ua = (typeof navigator !== "undefined" && navigator.userAgent) ? navigator.userAgent : "";
    var uaDataPlat = (typeof navigator !== "undefined" && navigator.userAgentData && navigator.userAgentData.platform) ? navigator.userAgentData.platform : "";
    var navPlat = (typeof navigator !== "undefined" && navigator.platform) ? navigator.platform : "";
    var plat = uaDataPlat || navPlat || "";
    var maxTouch = (typeof navigator !== "undefined" && typeof navigator.maxTouchPoints === "number") ? navigator.maxTouchPoints : 0;

    var isIos =
      /iPhone|iPad|iPod|CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua) ||
      (/Mac/i.test(plat + " " + ua) && maxTouch > 1);
    var isAndroid = !isIos && (/Android/i.test(ua) || /^Android$/i.test(plat));

    if (isIos) {
      return { os: "ios", pcKind: null, label: "iPhone / iPad" };
    }
    if (isAndroid) {
      return { os: "android", pcKind: null, label: "Android" };
    }
    var pcKind = /Mac/i.test(plat + " " + ua) ? "mac" : (/Win/i.test(plat + " " + ua) ? "windows" : "linux");
    return { os: "pc", pcKind: pcKind, label: pcKind === "mac" ? "Mac" : (pcKind === "windows" ? "Windows" : "PC") };
  }

  function copyToClipboard(text) {
    var value = String(text || "");
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(value).catch(function () {
        return legacyCopyText(value);
      });
    }
    return legacyCopyText(value);
  }

  function legacyCopyText(value) {
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement("textarea");
        ta.value = value;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-9999px";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, value.length);
        var ok = document.execCommand("copy");
        ta.remove();
        if (ok) resolve();
        else reject(new Error("copy_failed"));
      } catch (err) {
        reject(err);
      }
    });
  }

  return {
    normalizeDui: normalizeDui,
    formatDuiInput: formatDuiInput,
    duiToEmail: duiToEmail,
    escapeHtml: escapeHtml,
    bindCleanNumeric: bindCleanNumeric,
    getSemaphoreMeta: getSemaphoreMeta,
    formatLiveTimer: formatLiveTimer,
    formatMaterials: formatMaterials,
    toLocalDatetimeInput: toLocalDatetimeInput,
    formatDateTime12h: formatDateTime12h,
    formatDateOnly: formatDateOnly,
    render12hPickerHtml: render12hPickerHtml,
    read12hPickerIso: read12hPickerIso,
    optimizeImage: optimizeImage,
    downloadIcs: downloadIcs,
    buildGoogleCalendarUrl: buildGoogleCalendarUrl,
    buildNavigationUrls: buildNavigationUrls,
    detectDevicePlatform: detectDevicePlatform,
    copyToClipboard: copyToClipboard
  };
})();
