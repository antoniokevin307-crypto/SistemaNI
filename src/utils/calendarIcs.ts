import type { CalendarEventItem } from "../types/domain";

function toIcsUtc(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export function buildIcsContent(events: CalendarEventItem[]): string {
  const nowStamp = toIcsUtc(new Date().toISOString());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sistema NI//Santiago de Maria GIS//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Sistema NI - Santiago de María",
    "X-WR-TIMEZONE:America/El_Salvador",
  ];

  for (const ev of events) {
    const alarmHours = Math.max(1, Math.round((ev.alarm_minutes_before || 300) / 60));
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.uid_ics}`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${toIcsUtc(ev.start_at)}`,
      `DTEND:${toIcsUtc(ev.end_at)}`,
      `SUMMARY:${escapeIcs(ev.title)}`,
      `DESCRIPTION:${escapeIcs(ev.description)}`,
      `LOCATION:${escapeIcs(ev.location_text)}`,
      `GEO:${ev.lat};${ev.lng}`,
      `CATEGORIES:${ev.sara_zelaya_present ? "Sara Zelaya,Ayuda Social" : "Ayuda Social"}`,
      "STATUS:CONFIRMED",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `TRIGGER:-PT${alarmHours}H`,
      `DESCRIPTION:${escapeIcs(`Alarma ${alarmHours}h antes: ${ev.title}`)}`,
      "END:VALARM",
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export function downloadIcsFile(events: CalendarEventItem[], filename = "santiago-de-maria.ics"): void {
  const content = buildIcsContent(events);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function buildGoogleCalendarUrl(ev: CalendarEventItem): string {
  const start = toIcsUtc(ev.start_at);
  const end = toIcsUtc(ev.end_at);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: ev.title,
    dates: `${start}/${end}`,
    details: `${ev.description}\n\nRecordatorio crítico configurado: 5 horas antes.`,
    location: ev.location_text,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
