export type BaseMapLayerId = 'streets' | 'satellite' | 'hybrid';

export interface BaseMapLayerOption {
  readonly id: BaseMapLayerId;
  readonly label: string;
  readonly shortLabel: string;
  readonly isDark: boolean;
}

export const BASE_MAP_LAYER_OPTIONS: readonly BaseMapLayerOption[] = [
  { id: 'streets', label: 'Calles', shortLabel: 'Calles', isDark: false },
  { id: 'satellite', label: 'Satelital', shortLabel: 'Satélite', isDark: true },
  { id: 'hybrid', label: 'Híbrido', shortLabel: 'Híbrido', isDark: true },
] as const;

export const MAP_CONFIG = {
  appName: 'GeoCuadra',
  storageKey: 'geocuadra_parcels_v1',
  legacyStorageKey: 'sde_parcels_v1',
  historyStorageKey: 'geocuadra_parcel_history_v1',
  baseLayerStorageKey: 'geocuadra_base_layer_v1',
  defaultBaseLayer: 'streets' as BaseMapLayerId,
  defaultCenter: [-27.7865, -64.26] as [number, number],
  defaultZoom: 15,
  maxZoom: 19,
  fitBoundsMaxZoom: 17,
  fitBoundsPadding: [70, 70] as [number, number],
  defaultAnimationDurationMs: 6000,
  defaultGridCols: 3,
  defaultGridRows: 3,
  minGridSize: 1,
  maxGridSize: 12,
  defaultParcelColor: '#FF3B5C',
  primaryTileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  primaryTileAttribution: '&copy; OpenStreetMap contributors',
  fallbackTileUrl: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
  fallbackTileAttribution: '&copy; OpenStreetMap contributors, HOT',
  fallbackSubdomains: 'abc',
  satelliteTileUrl:
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  satelliteTileAttribution:
    'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
  hybridRoadsTileUrl:
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
  hybridLabelsTileUrl:
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  hybridOverlayAttribution: '&copy; Esri Reference',
} as const;
