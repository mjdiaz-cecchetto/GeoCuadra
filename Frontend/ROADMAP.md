# GeoCuadra — Roadmap de Evolución y Mejoras

Hoja de ruta práctica para continuar evolucionando **GeoCuadra** desde la base actual (Angular 18 Standalone + Tailwind CSS + Leaflet + Turf.js) hacia una herramienta GIS móvil y de escritorio de nivel productivo.

---

## Estado actual implementado

- [x] Arquitectura Angular 18 Standalone (`core/`, `shared/` con `SharedUiModule`, `features/parcels/` lazy-loaded).
- [x] Componentes separados en `.html`, `.scss` y `.ts` con `ChangeDetectionStrategy.OnPush` y Signals.
- [x] Dibujo interactivo de parcelas con seguimiento del cursor (*rubber-band*), distancia/rumbo en vivo y polígono de vista previa.
- [x] Cierre magnético automático al volver a `P1` (`P1 → P2 → P3 → P1`) y animación en dos fases (recorrido perimetral con `Lat/Lng` + revelado progresivo del cuadrante).
- [x] Telemetría `Lat / Lng` en HUD flotante, panel de dibujo, centroide/extremos `N-S-E-O`, tabla de vértices `P1..Pn` y copia rápida al portapapeles.
- [x] Experiencia mobile-first: bottom-sheet deslizable en 3 alturas (`colapsado / medio / expandido`), auto-colapso al dibujar, dock táctil con modo **Mira** de precisión, controles flotantes (`+`, `−`, centrar) y soporte de *safe areas*.
- [x] Persistencia local (`geocuadra_parcels_v1` con migración automática desde `sde_parcels_v1`) y exportación JSON enriquecida.

---

## Fase 1 — Mapa y edición GIS avanzada (Prioridad alta)

### 1.1 Selector de capas base (Calles / Satelital / Híbrido)
- [ ] Agregar componente `ui/map-layer-switcher/` (`.html`, `.scss`, `.ts`).
- [ ] Soportar **OpenStreetMap (Calles)**, **Esri World Imagery (Satelital)** y **Satelital + Etiquetas (Híbrido)**.
- [ ] Persistir la capa preferida del usuario en `StorageService`.
- [ ] Ajustar estilos de líneas/etiquetas para asegurar contraste sobre fondo satelital oscuro.

### 1.2 Sub-cuadrantes interactivos reales (`A1`, `A2`, `B1`, …)
- [ ] Extender `ParcelGeometryService` para generar polígonos recortados por celda (intersección entre cada celda de la grilla `X × Y` y el polígono de la parcela).
- [ ] Asignar código automático por columna/fila (`A1..C3`), área individual y centroide `Lat / Lng`.
- [ ] Permitir tocar un sub-cuadrante en el mapa para inspeccionar sus datos y asignar estado (*Pendiente*, *Relevado*, *Observado*, *Ocupado*) con color propio.
- [ ] Incluir el detalle de sub-cuadrantes en `localStorage` y en la exportación.

### 1.3 Edición de vértices en vivo sobre parcelas guardadas
- [ ] Agregar modo **"Editar geometría"** para la parcela seleccionada.
- [ ] Permitir arrastrar los pines `P1..Pn` en el mapa actualizando área, perímetro, lados y cuadrantes en tiempo real.
- [ ] Permitir insertar un nuevo vértice tocando el punto medio de un lado y eliminar vértices (respetando mínimo 3).
- [ ] Agregar botón **Guardar cambios / Descartar** para evitar ediciones accidentales.

---

## Fase 2 — Trabajo de campo en móvil (GPS & Offline)

### 2.1 Geolocalización GPS en vivo ("Mi ubicación")
- [ ] Crear `GeolocationService` en `core/services/` encapsulando `navigator.geolocation.watchPosition`.
- [ ] Mostrar marcador de ubicación actual con círculo de precisión en metros (`accuracy`).
- [ ] Agregar botón **"Mi ubicación"** en `MapFloatingControlsComponent`.
- [ ] Permitir acción **"Marcar vértice por GPS"** para ir caminando el perímetro en campo y fijar `P1 → P2 → P3` con la posición real del dispositivo.

### 2.2 PWA instalable y soporte offline
- [ ] Configurar `manifest.webmanifest` con nombre **GeoCuadra**, íconos adaptables y `display: standalone`.
- [ ] Agregar `@angular/pwa` (Service Worker) para cachear la app y permitir uso en zonas rurales sin señal.
- [ ] Mostrar indicador de estado *Online / Offline* en el HUD.

---

## Fase 3 — Búsqueda, interoperabilidad y reportes

### 3.1 Buscador de direcciones e "Ir a coordenada Lat/Lng"
- [ ] Crear componente `ui/map-search-bar/` (`.html`, `.scss`, `.ts`).
- [ ] Detectar si el usuario pega coordenadas (`-27.7865, -64.2600`) para volar directo y marcar un pin temporal.
- [ ] Integrar búsqueda de calles/barrios (ej. Nominatim acotado a Santiago del Estero / Argentina).

### 3.2 Importar y exportar formatos GIS estándar
- [ ] Agregar importación de archivos **JSON** y **GeoJSON** (validando geometría y sumando o reemplazando parcelas).
- [ ] Exportar a **GeoJSON (`.geojson`)** listo para **QGIS** y sistemas GIS.
- [ ] Exportar a **KML (`.kml`)** listo para abrir directamente en **Google Earth**.

### 3.3 Ficha técnica imprimible / PDF por parcela
- [ ] Crear vista/reporte de ficha técnica con: nombre, titular, uso, observaciones, área (`m²` / `ha`), perímetro, centroide, límites `N/S/E/O` y tabla completa de vértices `P1..Pn` + longitudes de cada lado.
- [ ] Permitir impresión limpia (`@media print`) o descarga directa a PDF.

### 3.4 UX, filtros y seguridad operativa
- [ ] Buscador y filtro por **Uso / Estado** en `ParcelListComponent`.
- [ ] Modal/diálogo reutilizable de confirmación en `SharedUiModule` antes de eliminar una parcela.
- [ ] Historial **Deshacer / Rehacer (Undo/Redo)** para acciones sobre parcelas.
- [ ] Validación visual de polígonos auto-intersectados antes de cerrar el cuadrante.

---

## Fase 4 — Multiusuario y backend geoespacial (Escala)

- [ ] Definir API REST o plataforma **Supabase (PostgreSQL + PostGIS)** para persistencia remota.
- [ ] Sincronización entre dispositivos (celular en campo ↔ PC en oficina) con cola offline.
- [ ] Adjuntar fotos y notas georreferenciadas por parcela o sub-cuadrante.
- [ ] Autenticación y roles (administrador, relevador de campo, solo lectura).

---

## Reglas de arquitectura para cada nueva mejora

Para mantener el código limpio y escalable en todas las fases:

1. **Standalone obligatorio** en cada componente, directiva y pipe nuevo.
2. **Separación estricta de archivos**: cada componente debe tener siempre `.component.html`, `.component.scss` y `.component.ts`.
3. **Ubicación por capas**:
   - Infraestructura global → `src/app/core/`
   - UI reutilizable entre módulos → `src/app/shared/ui/` (exportado en `SharedUiModule`)
   - Componentes propios de un módulo funcional → `src/app/features/<modulo>/ui/`
4. **Rendimiento**: `ChangeDetectionStrategy.OnPush`, estado con Signals y animaciones/eventos frecuentes de Leaflet fuera de `NgZone`.

---

## Próximo sprint recomendado

1. **Capa Satelital + Calles + Híbrido** (alto impacto visual inmediato).
2. **GPS en vivo ("Mi ubicación" + marcar vértice con GPS)** (cierra el flujo móvil de campo).
3. **Importar/Exportar GeoJSON y KML + confirmación de borrado**.
