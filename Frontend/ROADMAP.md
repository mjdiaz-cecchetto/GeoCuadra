# GeoCuadra — Roadmap de Evolución y Estado del Proyecto

Hoja de ruta viva y estado actualizado de **GeoCuadra** (Angular 18 Standalone + Tailwind CSS + Leaflet + Turf.js), rumbo a una herramienta GIS móvil y de escritorio de nivel productivo.

---

## Estado actual implementado (Frontend)

- [x] **Arquitectura Angular 18 Standalone** (`core/`, `shared/` con `SharedUiModule`, `features/parcels/` lazy-loaded), `ChangeDetectionStrategy.OnPush`, Signals y separación estricta en `.html`, `.scss` y `.ts`.
- [x] **Dibujo interactivo de parcelas**: seguimiento del cursor (*rubber-band*), distancia/rumbo en vivo, cierre magnético en `P1`, validación visual de bordes cruzados (auto-intersección) y animación en dos fases (recorrido perimetral con `Lat/Lng` + revelado progresivo del cuadrante).
- [x] **Capas base intercambiables**: Calles (OpenStreetMap + fallback HOT), Satelital (Esri World Imagery) e Híbrido (satelital + calles/etiquetas), persistidas en `StorageService` con estilos adaptados a fondo oscuro.
- [x] **Sub-cuadrantes interactivos reales (`A1`, `A2`, `B1`, …)**: recorte poligonal por celda, área individual, centroide `Lat / Lng`, estados (*Pendiente*, *Relevado*, *Observado*, *Ocupado*), notas y exportación/persistencia.
- [x] **Edición de vértices en vivo**: arrastre fluido de pines `P1..Pn` (60fps fuera de `NgZone`), inserción en puntos medios `+`, eliminación respetando mínimo 3 vértices, bloqueo ante auto-intersección y botones **Guardar / Descartar**.
- [x] **División libre de parcelas e historial**: cortes rectos (2 puntos) y quebrados/polilínea con snap magnético a bordes, múltiples cortes consecutivos con deshacer, archivo histórico de la parcela inicial (`geocuadra_parcel_history_v1`), contorno original proyectable en el mapa y restauración.
- [x] **Paleta independiente de Parcelas Guardadas**: panel/drawer propio con pestañas **Activas** (buscador + filtro por uso + accesos rápidos) e **Historial** de divisiones.
- [x] **Trabajo de campo en móvil (GPS, fotos y regla)**:
  - Seguimiento GPS en vivo con círculo de precisión (`accuracy`) y marcado de vértices por GPS.
  - Herramienta **Regla** para medir distancias multi-tramo, rumbos y áreas temporales sin crear parcelas.
  - **Fotos georreferenciadas** por parcela y sub-cuadrante (cámara/galería, compresión automática en Canvas, lightbox y protección de cuota local).
- [x] **Búsqueda, interoperabilidad y reportes**:
  - Buscador de direcciones (Nominatim acotado a Santiago del Estero / Argentina) e *"Ir a Lat/Lng"* con pin temporal.
  - Importación y exportación **JSON**, **GeoJSON** (QGIS) y **KML** (Google Earth).
  - **Ficha técnica imprimible / PDF (A4)** con croquis SVG a escala, métricas, límites `N/S/E/O`, tabla de vértices/lados, sub-cuadrantes y registro fotográfico.
  - **Undo / Redo global** (`Ctrl+Z` / `Ctrl+Y`) y diálogos de confirmación reutilizables.
- [x] **UX Mobile minimalista y calidad técnica**:
  - Vista móvil despejada: bottom-sheet colapsado al inicio, 3 pestañas (`Parcela` / `Cuadrante` / `Fotos`), buscador superior tipo *pill*, micro-HUD translúcido y solo 3 controles flotantes esenciales (**Regla**, **GPS**, **Dibujar**).
  - `ParcelMapComponent` modularizado en controladores (`MapBaseOverlaysController`, `MapAnimationController`, `MapMeasureController`).
  - **39 tests unitarios** pasando (`ng test`) y build de producción limpio (`npm run build`).

---

## Fase 1 — Mapa y edición GIS avanzada *(Completada)*

### 1.1 Selector de capas base (Calles / Satelital / Híbrido)
- [x] Agregar componente `ui/map-layer-switcher/` (`.html`, `.scss`, `.ts`).
- [x] Soportar **OpenStreetMap (Calles)**, **Esri World Imagery (Satelital)** y **Satelital + Etiquetas (Híbrido)**.
- [x] Persistir la capa preferida del usuario en `StorageService`.
- [x] Ajustar estilos de líneas/etiquetas para asegurar contraste sobre fondo satelital oscuro.

### 1.2 Sub-cuadrantes interactivos reales (`A1`, `A2`, `B1`, …)
- [x] Extender `ParcelGeometryService` para generar polígonos recortados por celda (intersección entre cada celda de la grilla `X × Y` y el polígono de la parcela).
- [x] Asignar código automático por columna/fila (`A1..C3`), área individual y centroide `Lat / Lng`.
- [x] Permitir tocar un sub-cuadrante en el mapa para inspeccionar sus datos y asignar estado (*Pendiente*, *Relevado*, *Observado*, *Ocupado*) con color propio.
- [x] Incluir el detalle de sub-cuadrantes en `localStorage` y en la exportación.

### 1.3 Edición de vértices en vivo sobre parcelas guardadas
- [x] Agregar modo **"Editar geometría"** para la parcela seleccionada.
- [x] Permitir arrastrar los pines `P1..Pn` en el mapa actualizando área, perímetro, lados y cuadrantes en tiempo real.
- [x] Permitir insertar un nuevo vértice tocando el punto medio de un lado y eliminar vértices (respetando mínimo 3).
- [x] Agregar botón **Guardar cambios / Descartar** para evitar ediciones accidentales.

### 1.4 División libre de parcelas e historial de parcela inicial
- [x] Modo **"Dividir parcela"** con corte recto (2 puntos) y corte libre/quebrado (polilínea) con snap magnético a bordes y múltiples cortes consecutivos con deshacer.
- [x] Historial persistente de parcelas iniciales divididas (`geocuadra_parcel_history_v1`), trazabilidad de origen, contorno original proyectable en el mapa y restauración de la parcela inicial.
- [x] Paleta independiente `ui/saved-parcels-drawer/` para listar parcelas activas (con buscador y filtro por uso) e historial de divisiones.

---

## Fase 2 — Trabajo de campo en móvil (GPS & Offline)

### 2.1 Geolocalización GPS en vivo ("Mi ubicación") *(Completada)*
- [x] Crear `GeolocationService` en `core/services/` encapsulando `navigator.geolocation.watchPosition`.
- [x] Mostrar marcador de ubicación actual con círculo de precisión en metros (`accuracy`).
- [x] Agregar botón **"Mi ubicación"** en `MapFloatingControlsComponent`.
- [x] Permitir acción **"Marcar vértice por GPS"** para ir caminando el perímetro en campo y fijar `P1 → P2 → P3` con la posición real del dispositivo.

### 2.2 PWA instalable y soporte offline *(Pendiente)*
- [ ] Configurar `manifest.webmanifest` con nombre **GeoCuadra**, íconos adaptables y `display: standalone`.
- [ ] Agregar `@angular/pwa` / `@angular/service-worker` para cachear el app shell y tiles visitados en zonas rurales sin señal.
- [ ] Mostrar indicador de estado *Online / Offline* en tiempo real en el HUD y botón de instalación (`beforeinstallprompt`).

---

## Fase 3 — Búsqueda, interoperabilidad, reportes y UX *(Completada)*

### 3.1 Buscador de direcciones e "Ir a coordenada Lat/Lng"
- [x] Crear componente `ui/map-search-bar/` (`.html`, `.scss`, `.ts`).
- [x] Detectar si el usuario pega coordenadas (`-27.7865, -64.2600`) para volar directo y marcar un pin temporal.
- [x] Integrar búsqueda de calles/barrios (Nominatim acotado a Santiago del Estero / Argentina).

### 3.2 Importar y exportar formatos GIS estándar
- [x] Agregar importación de archivos **JSON**, **GeoJSON** y **KML** (validando geometría y sumando o reemplazando parcelas).
- [x] Exportar a **GeoJSON (`.geojson`)** listo para **QGIS** y sistemas GIS.
- [x] Exportar a **KML (`.kml`)** listo para abrir directamente en **Google Earth**.

### 3.3 Ficha técnica imprimible / PDF por parcela
- [x] Crear vista/reporte de ficha técnica (`ui/parcel-report-modal/`) con: croquis SVG a escala, nombre, titular, uso, observaciones, área (`m²` / `ha`), perímetro, centroide, límites `N/S/E/O`, tabla completa de vértices `P1..Pn` + longitudes de cada lado, sub-cuadrantes y registro fotográfico.
- [x] Permitir impresión limpia (`@media print` A4) o descarga directa a PDF desde el navegador.

### 3.4 UX, filtros, campo y seguridad operativa
- [x] Buscador y filtro por **Uso / Estado** en la paleta de parcelas guardadas (`SavedParcelsDrawerComponent`).
- [x] Modal/diálogo reutilizable de confirmación en `SharedUiModule` antes de eliminar una parcela o restaurar desde historial.
- [x] Historial **Deshacer / Rehacer (Undo/Redo)** para acciones sobre parcelas (botones + `Ctrl+Z` / `Ctrl+Y`).
- [x] Validación visual de polígonos auto-intersectados antes de cerrar el cuadrante y durante edición de vértices.
- [x] Herramienta de medición rápida (**Regla**) para distancias multi-tramo, rumbos y áreas temporales sin crear parcela.
- [x] Fotos georreferenciadas por parcela / sub-cuadrante con cámara móvil, compresión automática en Canvas, lightbox y registro fotográfico en la Ficha PDF.
- [x] Rediseño minimalista de la vista mobile (inicio colapsado, pestañas `Parcela / Cuadrante / Fotos`, buscador superior *pill* y 3 botones esenciales).
- [x] Modularización de `ParcelMapComponent` en controladores dedicados (`MapBaseOverlaysController`, `MapAnimationController`, `MapMeasureController`).

---

## Fase 3.5 — Mejoras GIS avanzadas y productividad Frontend *(Backlog pre-backend)*

Funcionalidades de alto valor 100% client-side planificadas antes de construir el backend:

### 3.5.1 Precisión GIS y agrimensura
- [ ] **Crear/editar parcela por coordenadas exactas (tabla manual o CSV)**: pegar una lista de vértices `Lat, Lng` de un plano/mensura o importar un `.csv` para generar el polígono exacto, y permitir edición numérica directa de `Lat / Lng` en cada vértice `P1..Pn`.
- [ ] **Cotas de lados en el mapa + barra de escala dinámica**: toggle para mostrar la medida en metros sobre cada lado de la parcela seleccionada y barra de escala métrica (`0 — 50 m`) sobre el mapa.
- [ ] **Detector de superposición entre parcelas**: alertar automáticamente cuando una parcela nueva, editada o importada se solapa con otra existente, indicando el área de solapamiento en `m²`.

### 3.5.2 Productividad, analítica y compartición en campo
- [ ] **Resumen / Estadísticas + Exportar planilla Excel/CSV**: vista de métricas globales del relevamiento (superficie total, desglose visual por *Uso*, avance global de sub-cuadrantes) y descarga `.csv` lista para Excel con parcelas, superficies, perímetros y centroides.
- [ ] **Compartir parcela por WhatsApp / Google Maps (`Web Share`)**: acción en 1 toque para compartir el resumen técnico (nombre, área, perímetro, titular) junto con el enlace directo de Google Maps al centroide para llegar al lote.
- [ ] **Proyectos / Zonas locales + Backup completo**: organizar parcelas en proyectos/campos (ej. *"Loteo Norte"*, *"Campo Sur"*) y exportar/importar un respaldo completo (`.geocuadra.json`) que incluya parcelas + historial de divisiones + fotos.
- [ ] **Modo Oscuro (Dark Mode)**: tema oscuro opcional para paneles, HUD y controles (ideal para uso nocturno y sobre capa Satelital/Híbrida).

---

## Fase 4 — Multiusuario y backend geoespacial *(Escala)*

- [ ] Definir API REST o plataforma **Supabase (PostgreSQL + PostGIS)** para persistencia remota.
- [ ] Sincronización entre dispositivos (celular en campo ↔ PC en oficina) con cola offline.
- [ ] Almacenamiento remoto de fotos y adjuntos georreferenciados (Storage / bucket) vinculados a parcelas y sub-cuadrantes.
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

## Próximo sprint recomendado (pre-backend)

1. **PWA instalable + Modo Offline (Fase 2.2)** + **Compartir por WhatsApp / Google Maps (3.5.2)** — cierra el ciclo móvil completo en campo.
2. **Carga/edición numérica de coordenadas y CSV + Cotas en el mapa (3.5.1)** + **Estadísticas y exportación CSV Excel (3.5.2)**.
3. **Proyectos locales / Backup completo + Detector de superposición + Modo Oscuro** — o pasar directamente a **Fase 4 (Backend + PostGIS)**.
