# GeoCuadra

Aplicación web geoespacial para dibujo interactivo de parcelas, subdivisión en cuadrantes, telemetría `Lat / Lng` en vivo y animación perimetral, construida con **Angular 18 Standalone**, **Tailwind CSS**, **Leaflet** y **Turf.js**.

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

- `core/`: configuración global (`map.config.ts`) y servicios singleton (`StorageService`, `NotificationService`).
- `shared/`: módulo reutilizable `SharedUiModule` con componentes (`ui/`) y pipes standalone (`formatArea`, `formatCoord`, `formatDistance`).
- `features/parcels/`: rutas lazy-loaded, modelos, servicios de geometría/estado, página workspace y componentes UI desacoplados (`.html`, `.scss`, `.ts`).
