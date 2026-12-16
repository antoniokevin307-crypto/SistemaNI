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
      "X-WR-TIMEZONE:America/El_Salvador"
    ];

    events.forEach(function (ev) {
      var alarmH = Math.max(1, Math.round((ev.alarm_minutes_before || 300) / 60));
      var cancelled = ev.sync_status === "cancelado";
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
        "CATEGORIES:" + (ev.sara_zelaya_present ? "Sara Zelaya,Ayuda Social" : "Ayuda Social"),
        "STATUS:" + (cancelled ? "CANCELLED" : "CONFIRMED")
      );
      if (!cancelled) {
        lines.push(
          "BEGIN:VALARM",
          "ACTION:DISPLAY",
          "TRIGGER:-PT" + alarmH + "H",
          "DESCRIPTION:" + escapeIcs("Alarma " + alarmH + "h antes: " + ev.title),
          "END:VALARM"
        );
      }
      lines.push("END:VEVENT");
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
    optimizeImage: optimizeImage,
    downloadIcs: downloadIcs,
    buildGoogleCalendarUrl: buildGoogleCalendarUrl
  };
})();
