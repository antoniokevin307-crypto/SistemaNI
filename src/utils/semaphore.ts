import type { SemaphoreColor } from "../types/domain";

export interface SemaphoreMeta {
  color: SemaphoreColor;
  days: number;
  label: string;
  badgeClass: string;
  dotColor: string;
  ringClass: string;
}

export function computeElapsedMs(receivedAt: string, deliveredAt?: string | null, nowMs = Date.now()): number {
  const start = new Date(receivedAt).getTime();
  const end = deliveredAt ? new Date(deliveredAt).getTime() : nowMs;
  return Math.max(0, end - start);
}

export function getSemaphoreMeta(receivedAt: string, deliveredAt?: string | null, nowMs = Date.now()): SemaphoreMeta {
  const ms = computeElapsedMs(receivedAt, deliveredAt, nowMs);
  const days = ms / 86_400_000;

  if (days <= 10) {
    return {
      color: "verde",
      days,
      label: "En tiempo (0–10d)",
      badgeClass: "bg-emerald-500/15 text-emerald-700 border-emerald-400/40",
      dotColor: "#10b981",
      ringClass: "border-l-4 border-l-emerald-500",
    };
  }
  if (days <= 20) {
    return {
      color: "amarillo",
      days,
      label: "Atención (11–20d)",
      badgeClass: "bg-amber-500/15 text-amber-800 border-amber-400/50",
      dotColor: "#f59e0b",
      ringClass: "border-l-4 border-l-amber-500",
    };
  }
  return {
    color: "rojo",
    days,
    label: "Crítico (21–30+d)",
    badgeClass: "bg-rose-500/15 text-rose-700 border-rose-400/50",
    dotColor: "#ef4444",
    ringClass: "border-l-4 border-l-rose-500",
  };
}

export function formatLiveTimer(receivedAt: string, deliveredAt?: string | null, nowMs = Date.now()): string {
  const totalSeconds = Math.floor(computeElapsedMs(receivedAt, deliveredAt, nowMs) / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) {
    return `${days}d ${pad(hours)}h ${pad(minutes)}m`;
  }
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatMaterialsSummary(mat: {
  mat_cemento: number;
  mat_laminas: number;
  mat_luminarias: number;
  mat_otros: string | null;
}): string {
  const parts: string[] = [];
  if (mat.mat_cemento > 0) parts.push(`${mat.mat_cemento} cemento`);
  if (mat.mat_laminas > 0) parts.push(`${mat.mat_laminas} láminas`);
  if (mat.mat_luminarias > 0) parts.push(`${mat.mat_luminarias} luminarias`);
  if (mat.mat_otros?.trim()) parts.push(mat.mat_otros.trim());
  return parts.length > 0 ? parts.join(" · ") : "Sin materiales especificados";
}
