import L from "leaflet";
import { useEffect, useRef } from "react";
import type { Solicitud } from "../types/domain";
import { SANTIAGO_DE_MARIA_CENTER } from "../utils/gis";
import { formatMaterialsSummary, getSemaphoreMeta } from "../utils/semaphore";

interface GisMapPickerProps {
  mode: "picker" | "overview";
  lat?: number;
  lng?: number;
  radiusMeters?: number;
  solicitudes?: Solicitud[];
  onPickLocation?: (lat: number, lng: number) => void;
  onSelectSolicitud?: (solicitud: Solicitud) => void;
  heightClass?: string;
}

function makeDotIcon(color: string, hasSara: boolean) {
  return L.divIcon({
    className: "custom-gis-pin",
    html: `<div style="position:relative;width:18px;height:18px;border-radius:9999px;background:${color};border:3px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.35);">
      ${
        hasSara
          ? '<span style="position:absolute;top:-5px;right:-5px;width:10px;height:10px;border-radius:9999px;background:#22c55e;border:2px solid #ffffff;"></span>'
          : ""
      }
    </div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export function GisMapPicker({
  mode,
  lat = SANTIAGO_DE_MARIA_CENTER.lat,
  lng = SANTIAGO_DE_MARIA_CENTER.lng,
  radiusMeters = 250,
  solicitudes = [],
  onPickLocation,
  onSelectSolicitud,
  heightClass = "h-64",
}: GisMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: SANTIAGO_DE_MARIA_CENTER.zoom,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onPickLocation || mode !== "picker") return;

    const handler = (e: L.LeafletMouseEvent) => {
      onPickLocation(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    };
    map.on("click", handler);
    return () => {
      map.off("click", handler);
    };
  }, [mode, onPickLocation]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Render existing solicitudes as reach circles + markers
    for (const s of solicitudes) {
      const sem = getSemaphoreMeta(s.received_at, s.delivered_at);
      const circle = L.circle([s.lat, s.lng], {
        radius: s.radius_meters,
        color: sem.dotColor,
        fillColor: sem.dotColor,
        fillOpacity: mode === "picker" ? 0.08 : 0.16,
        weight: mode === "picker" ? 1 : 2,
        dashArray: s.overlap_detected ? "5, 5" : undefined,
      }).addTo(group);

      const marker = L.marker([s.lat, s.lng], {
        icon: makeDotIcon(sem.dotColor, s.sara_zelaya_present),
      }).addTo(group);

      if (mode === "overview") {
        const popupEl = document.createElement("div");
        popupEl.style.minWidth = "210px";
        popupEl.innerHTML = `
          <div style="font-family:inherit;font-size:12px;line-height:1.45">
            <div style="font-weight:800;color:#0f172a;margin-bottom:2px">${s.code} · ${s.title}</div>
            <div style="color:#475569;margin-bottom:4px">${s.colonia_canton} · Radio ${s.radius_meters}m</div>
            <div style="color:#334155;margin-bottom:4px">${formatMaterialsSummary(s)}</div>
            ${
              s.sara_zelaya_present
                ? '<div style="display:inline-flex;align-items:center;gap:5px;background:#dcfce7;color:#15803d;padding:2px 8px;border-radius:999px;font-weight:700;font-size:11px;margin-bottom:4px"><span style="width:7px;height:7px;border-radius:999px;background:#22c55e;display:inline-block"></span>Sara Zelaya</div>'
                : ""
            }
            <div style="font-weight:700;color:${sem.dotColor}">${sem.label} (${s.status.replace("_", " ")})</div>
          </div>
        `;
        if (onSelectSolicitud) {
          const btn = document.createElement("button");
          btn.textContent = "Abrir ficha completa";
          btn.style.cssText =
            "margin-top:6px;width:100%;padding:5px 8px;border-radius:8px;background:#0f172a;color:#fff;font-size:11px;font-weight:700;border:none;cursor:pointer;";
          btn.onclick = () => onSelectSolicitud(s);
          popupEl.appendChild(btn);
        }
        marker.bindPopup(popupEl);
        circle.on("click", () => marker.openPopup());
      }
    }

    if (mode === "picker") {
      L.circle([lat, lng], {
        radius: radiusMeters,
        color: "#0284c7",
        fillColor: "#0ea5e9",
        fillOpacity: 0.22,
        weight: 2.5,
      }).addTo(group);

      L.marker([lat, lng], {
        icon: makeDotIcon("#0284c7", false),
      }).addTo(group);

      map.panTo([lat, lng], { animate: true });
    }
  }, [mode, lat, lng, radiusMeters, solicitudes, onSelectSolicitud]);

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden rounded-2xl border border-white/80 shadow-inner ${heightClass}`}
    />
  );
}
