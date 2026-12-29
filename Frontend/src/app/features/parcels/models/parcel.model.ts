export type LngLat = [number, number];
export type LatLngTuple = [number, number];

export type ParcelUse =
  | 'Residencial'
  | 'Comercial'
  | 'Agrícola'
  | 'En relevamiento';

export const PARCEL_USE_OPTIONS: readonly ParcelUse[] = [
  'Residencial',
  'Comercial',
  'Agrícola',
  'En relevamiento',
] as const;

export type AnimSpeed = 1 | 2 | 5;

export const ANIM_SPEED_OPTIONS: readonly AnimSpeed[] = [1, 2, 5] as const;

export interface Parcel {
  id: string;
  name: string;
  owner: string;
  use: ParcelUse;
  color: string;
  notes: string;
  gridCols: number;
  gridRows: number;
  coords: LngLat[];
}

export interface ParcelMetrics {
  areaM2: number;
  perimeterM: number;
  vertices: number;
}

export interface VertexGeoDetail {
  index: number;
  label: string;
  lat: number;
  lng: number;
  segmentMeters: number | null;
  segmentToLabel: string | null;
}

export interface ParcelBoundsSummary {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface ParcelGeoSummary {
  centroid: LatLngTuple;
  bounds: ParcelBoundsSummary;
  vertices: VertexGeoDetail[];
}

export interface LiveDraftTelemetry {
  cursorLat: number | null;
  cursorLng: number | null;
  activeSegmentMeters: number | null;
  activeBearingDeg: number | null;
  closingSegmentMeters: number | null;
  projectedPerimeterM: number | null;
  projectedAreaM2: number | null;
  snappingToStart: boolean;
}

export interface ParcelListItem {
  parcel: Parcel;
  metrics: ParcelMetrics;
  centroid: LatLngTuple;
}

export interface ParcelUpdatePayload {
  name: string;
  owner: string;
  use: ParcelUse;
  color: string;
  notes: string;
}

export type MapCommand =
  | { type: 'centerAll' }
  | { type: 'focusParcel'; parcelId: string }
  | { type: 'zoomIn' }
  | { type: 'zoomOut' }
  | { type: 'addCenterVertex' }
  | { type: 'startAnimation'; parcel: Parcel; revealAfter: boolean }
  | { type: 'stopAnimation'; parcelId?: string };
