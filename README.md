# Sistema NI — Gestión Social Estratégica & GIS (Santiago de María, Usulután Norte)

Sistema web en **HTML5, CSS3 (Liquid Glass) y JavaScript puro (Vanilla JS)** — sin Node.js, sin Vite, sin compilación previa — conectado directamente a **Supabase (PostgreSQL + PostGIS + pgcrypto + RLS + Storage)** y listo para abrirse localmente (`index.html`) o desplegarse directo en **GitHub Pages**.

## Estructura del Proyecto
- `index.html`: Aplicación principal (abre directo en el navegador o en GitHub Pages).
- `css/styles.css`: Diseño minimalista Liquid Glass (iOS), semáforo 30 días, responsivo móvil/tablet/desktop e impresión PDF.
- `js/config.js`: Configuración de conexión a Supabase y coordenadas de Santiago de María.
- `js/utils.js`: Semáforo de 30 días, temporizador en vivo, compresor WebP de fotos, generador `.ics` con alarma `-PT5H` (5 horas antes) y formato DUI.
- `js/api.js`: Cliente Supabase (Auth por DUI, RPCs cifradas, Storage, Auditoría, Superadmin e IA Gemini 3.5 Flash Lite).
- `js/gis.js`: Motor de mapas Leaflet con radios de alcance y popups interactivos.
- `js/ui.js` y `js/app.js`: Vistas Kanban (**Comunidades** y **Familias**), **Mapa GIS**, **Calendario**, **Reportes** y **Panel Superadmin**.
- `supabase/functions/`: Código fuente de referencia de Edge Functions.
