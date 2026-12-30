# GeoCuadra

Aplicación web geoespacial mobile-first para relevamiento, dibujo interactivo, subdivisión y gestión de parcelas, construida con **Angular 18 Standalone**, **Tailwind CSS**, **Leaflet** y **Turf.js**.

## Funcionalidades principales

- **Mapa multicapa**: Calles (OpenStreetMap + fallback HOT), Satelital (Esri World Imagery) e Híbrido con contraste adaptado.
- **Dibujo y telemetría en vivo**: *rubber-band* con distancia y rumbo, cierre magnético en `P1`, detección visual de auto-intersección, modo **Mira** táctil y marcado de vértices por **GPS en vivo**.
- **Edición y división libre**: arrastre de vértices `P1..Pn` en tiempo real con inserción en puntos medios `+`, corte libre recto o quebrado (polilínea) con snap a bordes, e **historial de parcelas originales** con contorno proyectable y restauración.
- **Sub-cuadrantes interactivos (`A1..Cn`)**: recorte poligonal real por celda, área individual, centroide y estados (*Pendiente*, *Relevado*, *Observado*, *Ocupado*).
- **Herramientas de campo y reportes**: regla de medición rápida (distancia/área), fotos georreferenciadas (cámara/galería con compresión automática y lightbox), buscador de calles/coordenadas (`Lat, Lng`), paleta independiente de parcelas con búsqueda/filtros, **Undo/Redo** (`Ctrl+Z` / `Ctrl+Y`), importación/exportación **JSON / GeoJSON / KML** y **Ficha técnica imprimible / PDF (A4)** con croquis SVG a escala.

## Comandos principales

```powershell
# Servidor de desarrollo (http://localhost:4200)
npm start

# Acceso desde dispositivos móviles en la misma red
npx ng serve --host 0.0.0.0

# Build de producción (salida en dist/geocuadra)
npm run build

# Tests unitarios
npm test
```

## Estructura principal (`src/app`)

- `core/`: configuración global (`map.config.ts`) y servicios singleton (`StorageService`, `NotificationService`, `GeolocationService`, `GeocodingService`, `PhotoCaptureService`).
- `shared/`: módulo reutilizable `SharedUiModule` con componentes (`Toast`, `SectionCard`, `MetricCard`, `BottomSheetHandle`, `ConfirmDialog`) y pipes standalone (`formatArea`, `formatCoord`, `formatDistance`).
- `features/parcels/`: rutas lazy-loaded, modelos, servicios (`ParcelGeometryService`, `ParcelStateService`, `ParcelIoService`), página workspace, controladores modulares del mapa (`ui/parcel-map/controllers/`) y componentes UI desacoplados (`.html`, `.scss`, `.ts`).

Para el estado detallado y próximas mejoras planificadas, ver [ROADMAP.md](./ROADMAP.md).
