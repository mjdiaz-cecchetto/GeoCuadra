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

export type SubQuadrantStatus = 'Pendiente' | 'Relevado' | 'Observado' | 'Ocupado';

export interface SubQuadrantStatusMeta {
  readonly status: SubQuadrantStatus;
  readonly label: string;
  readonly color: string;
  readonly fillOpacity: number;
  readonly badgeBg: string;
  readonly badgeText: string;
}

export const SUB_QUADRANT_STATUS_OPTIONS: readonly SubQuadrantStatusMeta[] = [
  {
    status: 'Pendiente',
    label: 'Pendiente',
    color: '#6366F1',
    fillOpacity: 0.04,
    badgeBg: '#F5F4FB',
    badgeText: '#4B479E',
  },
  {
    status: 'Relevado',
    label: 'Relevado',
    color: '#10B981',
    fillOpacity: 0.36,
    badgeBg: '#ECFDF5',
    badgeText: '#047857',
  },
  {
    status: 'Observado',
    label: 'Observado',
    color: '#F59E0B',
    fillOpacity: 0.38,
    badgeBg: '#FFFBEB',
    badgeText: '#B45309',
  },
  {
    status: 'Ocupado',
    label: 'Ocupado',
    color: '#EF4444',
    fillOpacity: 0.38,
    badgeBg: '#FEF2F2',
    badgeText: '#B91C1C',
  },
] as const;

export const SUB_QUADRANT_STATUS_MAP: Readonly<Record<SubQuadrantStatus, SubQuadrantStatusMeta>> = {
  Pendiente: SUB_QUADRANT_STATUS_OPTIONS[0],
  Relevado: SUB_QUADRANT_STATUS_OPTIONS[1],
  Observado: SUB_QUADRANT_STATUS_OPTIONS[2],
  Ocupado: SUB_QUADRANT_STATUS_OPTIONS[3],
};

export interface SubQuadrantRecord {
  status: SubQuadrantStatus;
  notes?: string;
}

export interface SubQuadrantCell {
  code: string;
  col: number;
  row: number;
  coords: LngLat[];
  areaM2: number;
  centroid: LatLngTuple;
}

export interface SubQuadrantView extends SubQuadrantCell {
  status: SubQuadrantStatus;
  notes: string;
  color: string;
  fillOpacity: number;
}

export type ParcelCutMode = 'straight' | 'polyline';

export interface ParcelOriginRef {
  rootParcelId: string;
  parentParcelId: string;
  parentName: string;
  splitAt: string;
  partNumber: number;
  totalParts: number;
}

export interface SplitPieceDraft {
  id: string;
  label: string;
  color: string;
  coords: LngLat[];
  areaM2: number;
  perimeterM: number;
  centroid: LatLngTuple;
}

export interface ParcelPhoto {
  id: string;
  dataUrl: string;
  caption: string;
  takenAt: string;
  lat: number | null;
  lng: number | null;
  subQuadrantCode?: string;
}

export interface MeasureSegment {
  fromIndex: number;
  toIndex: number;
  meters: number;
  bearingDeg: number;
}

export interface MeasureSummary {
  pointsCount: number;
  totalDistanceM: number;
  areaM2: number | null;
  segments: MeasureSegment[];
}

export interface Parcel {
  id: string;
  name: string;
  owner: string;
  use: ParcelUse;
  color: string;
  country?: string;
  province?: string;
  city?: string;
  address?: string;
  notes: string;
  gridCols: number;
  gridRows: number;
  coords: LngLat[];
  subQuadrants?: Record<string, SubQuadrantRecord>;
  origin?: ParcelOriginRef;
  photos?: ParcelPhoto[];
}

export interface ParcelHistoryRecord {
  id: string;
  originalParcel: Parcel;
  originalAreaM2: number;
  originalPerimeterM: number;
  childParcelIds: string[];
  childNames: string[];
  rootParcelId: string;
  splitAt: string;
}

export const SPLIT_PART_PALETTE: readonly string[] = [
  '#FF3B5C',
  '#5E5CE6',
  '#10B981',
  '#F59E0B',
  '#06B6D4',
  '#EC4899',
  '#8B5CF6',
  '#14B8A6',
] as const;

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
  hasSelfIntersection: boolean;
}

export interface SearchPin {
  lat: number;
  lng: number;
  label: string;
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
  country: string;
  province: string;
  city: string;
  address: string;
  notes: string;
}

export type ExportFormat = 'json' | 'geojson' | 'kml';

export type ImportMergeMode = 'merge' | 'replace';

export interface ParcelImportResult {
  parcels: Parcel[];
  skippedCount: number;
  format: ExportFormat;
  warnings: string[];
}

export type MapCommand =
  | { type: 'centerAll' }
  | { type: 'focusParcel'; parcelId: string }
  | { type: 'focusCoordinate'; lat: number; lng: number; zoom?: number; ripple?: 'indigo' | 'coral' | 'emerald' }
  | { type: 'zoomIn' }
  | { type: 'zoomOut' }
  | { type: 'addCenterVertex' }
  | { type: 'startAnimation'; parcel: Parcel; revealAfter: boolean }
  | { type: 'stopAnimation'; parcelId?: string };
