# Sistema NI — Gestión Social Estratégica & GIS (Santiago de María, Usulután Norte)

Sistema web modular, seguro y responsivo con estética **Liquid Glass (iOS)** conectado a **Supabase (PostgreSQL + PostGIS + pgcrypto + RLS + Storage)** y preparado para despliegue nativo en **GitHub Pages**.

## Características Principales
- **Autenticación por DUI + Contraseña** y gestión ilimitada de administradores desde el panel **Superadmin** con auditoría inmutable (`audit_logs`).
- **Blindaje de Seguridad**: RLS estricto en todas las tablas y Storage, funciones `SECURITY DEFINER` aisladas en esquema `private`, cifrado AES-256 (`pgcrypto`) para datos sensibles de beneficiarios y revocación inmediata de sesiones al desactivar cuentas.
- **Vistas independientes**: **Comunidades** y **Familias** con tablero **Kanban** (`Recibida` → `En Proceso` → `Entregada`), temporizador en tiempo real y **semáforo de 30 días** (Verde 0–10d, Amarillo 11–20d, Rojo 21–30+d).
- **Inteligencia Geoespacial (GIS)**: Mapa interactivo centrado en Santiago de María (`13.4833, -88.4667`) con radios de alcance medibles, **detección de solapamiento espacial** (`ST_DWithin`), **alerta de concentración** (umbral mensual configurable de 5 entregas/mes) y **motor de recomendación estratégica** (PostGIS + integración opcional con Gemini 3.5 Flash Lite).
- **Calendario Móvil y Sara Zelaya**: Verificación obligatoria de asistencia **Sara Zelaya** (punto verde + etiqueta), generación automática de eventos al programar entregas, descarga `.ics` (iOS/Android) y Google Calendar con **alarma crítica 5 horas antes** (`VALARM -PT5H`).
- **Reportes y Anexos**: Compresión automática de fotografías Antes/Después a WebP en cliente y exportación de reportes semanales / por solicitud (CSV e impresión PDF).
