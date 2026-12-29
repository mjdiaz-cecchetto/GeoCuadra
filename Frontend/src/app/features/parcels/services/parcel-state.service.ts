import { Injectable, computed, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { MAP_CONFIG } from '@core/config/map.config';
import { NotificationService } from '@core/services/notification.service';
import { StorageService } from '@core/services/storage.service';
import {
  AnimSpeed,
  LiveDraftTelemetry,
  LngLat,
  MapCommand,
  PARCEL_USE_OPTIONS,
  Parcel,
  ParcelGeoSummary,
  ParcelListItem,
  ParcelMetrics,
  ParcelUpdatePayload,
  ParcelUse,
  VertexGeoDetail,
} from '../models/parcel.model';
import { ParcelGeometryService } from './parcel-geometry.service';

@Injectable({
  providedIn: 'root',
})
export class ParcelStateService {
  private readonly storage = inject(StorageService);
  private readonly notifications = inject(NotificationService);
  private readonly geometry = inject(ParcelGeometryService);

  private readonly _parcels = signal<Parcel[]>([]);
  private readonly _selectedParcelId = signal<string | null>(null);
  private readonly _isDrawing = signal<boolean>(false);
  private readonly _draftCoords = signal<LngLat[]>([]);
  private readonly _cursorCoord = signal<LngLat | null>([
    MAP_CONFIG.defaultCenter[1],
    MAP_CONFIG.defaultCenter[0],
  ]);
  private readonly _isSnappingToStart = signal<boolean>(false);
  private readonly _mapZoom = signal<number>(MAP_CONFIG.defaultZoom);
  private readonly _showGrid = signal<boolean>(true);
  private readonly _gridCols = signal<number>(MAP_CONFIG.defaultGridCols);
  private readonly _gridRows = signal<number>(MAP_CONFIG.defaultGridRows);
  private readonly _animSpeed = signal<AnimSpeed>(1);

  private readonly _mapCommand$ = new Subject<MapCommand>();

  readonly parcels = this._parcels.asReadonly();
  readonly selectedParcelId = this._selectedParcelId.asReadonly();
  readonly isDrawing = this._isDrawing.asReadonly();
  readonly draftCoords = this._draftCoords.asReadonly();
  readonly cursorCoord = this._cursorCoord.asReadonly();
  readonly isSnappingToStart = this._isSnappingToStart.asReadonly();
  readonly mapZoom = this._mapZoom.asReadonly();
  readonly showGrid = this._showGrid.asReadonly();
  readonly gridCols = this._gridCols.asReadonly();
  readonly gridRows = this._gridRows.asReadonly();
  readonly animSpeed = this._animSpeed.asReadonly();
  readonly mapCommand$ = this._mapCommand$.asObservable();

  readonly draftVertexCount = computed(() => this._draftCoords().length);
  readonly canCloseDraft = computed(() => this._draftCoords().length >= 3);

  readonly draftVerticesDetail = computed<VertexGeoDetail[]>(() =>
    this.geometry.computeDraftVerticesDetail(this._draftCoords())
  );

  readonly liveDraftTelemetry = computed<LiveDraftTelemetry>(() =>
    this.geometry.computeLiveDraftTelemetry(
      this._draftCoords(),
      this._cursorCoord(),
      this._isSnappingToStart()
    )
  );

  readonly selectedParcel = computed<Parcel | null>(() => {
    const id = this._selectedParcelId();
    if (!id) {
      return null;
    }
    return this._parcels().find((p) => p.id === id) ?? null;
  });

  readonly selectedMetrics = computed<ParcelMetrics | null>(() => {
    const selected = this.selectedParcel();
    return selected ? this.geometry.computeMetrics(selected.coords) : null;
  });

  readonly selectedGeoSummary = computed<ParcelGeoSummary | null>(() => {
    const selected = this.selectedParcel();
    return selected ? this.geometry.computeGeoSummary(selected.coords) : null;
  });

  readonly parcelListItems = computed<ParcelListItem[]>(() =>
    this._parcels().map((parcel) => ({
      parcel,
      metrics: this.geometry.computeMetrics(parcel.coords),
      centroid: this.geometry.getLabelLatLng(parcel.coords),
    }))
  );

  constructor() {
    this.loadFromStorage();
  }

  toggleDrawingMode(): void {
    this.setDrawingMode(!this._isDrawing());
  }

  setDrawingMode(active: boolean): void {
    this._isDrawing.set(active);
    if (!active) {
      this._isSnappingToStart.set(false);
    } else {
      this.notifications.show(
        'Modo dibujo activo: marcá P1, P2, P3 y tocá P1 para cerrar el cuadrante'
      );
    }
  }

  updateCursor(coord: LngLat | null, snappingToStart = false): void {
    this._cursorCoord.set(coord);
    this._isSnappingToStart.set(snappingToStart);
  }

  updateMapZoom(zoom: number): void {
    if (Number.isFinite(zoom)) {
      this._mapZoom.set(zoom);
    }
  }

  addDraftVertex(coord: LngLat): void {
    if (!this._isDrawing()) {
      return;
    }
    const nextIndex = this._draftCoords().length + 1;
    this._draftCoords.update((coords) => [...coords, coord]);

    if (nextIndex === 1) {
      this.notifications.show(
        `P1 fijado (${coord[1].toFixed(5)}, ${coord[0].toFixed(5)}) · Seguí marcando`
      );
    } else if (nextIndex === 3) {
      this.notifications.show('P3 fijado · Tocá P1 para cerrar el cuadrante o agregá más puntos');
    }
  }

  undoDraftVertex(): void {
    this._draftCoords.update((coords) => coords.slice(0, -1));
    if (this._draftCoords().length < 3) {
      this._isSnappingToStart.set(false);
    }
  }

  cancelDraft(): void {
    this._draftCoords.set([]);
    this._isSnappingToStart.set(false);
    this.setDrawingMode(false);
  }

  closeDraftAndAnimate(): void {
    const coords = this._draftCoords();
    if (coords.length < 3) {
      return;
    }

    const cols = this.clampGrid(this._gridCols());
    const rows = this.clampGrid(this._gridRows());

    const parcel: Parcel = {
      id: `parcel_${Date.now()}`,
      name: `Parcela #${this._parcels().length + 1}`,
      owner: '',
      use: 'Residencial',
      color: MAP_CONFIG.defaultParcelColor,
      notes: '',
      gridCols: cols,
      gridRows: rows,
      coords: [...coords],
    };

    this._parcels.update((items) => [...items, parcel]);
    this.persist();

    this._draftCoords.set([]);
    this._isSnappingToStart.set(false);
    this._isDrawing.set(false);
    this.selectParcel(parcel.id, false);
    this._mapCommand$.next({ type: 'startAnimation', parcel, revealAfter: true });
  }

  selectParcel(id: string | null, focusOnMap = false): void {
    this._selectedParcelId.set(id);
    const parcel = id ? this._parcels().find((item) => item.id === id) ?? null : null;

    if (parcel) {
      this._gridCols.set(this.clampGrid(parcel.gridCols));
      this._gridRows.set(this.clampGrid(parcel.gridRows));

      if (focusOnMap) {
        this._mapCommand$.next({ type: 'focusParcel', parcelId: parcel.id });
        this.notifications.show(`${parcel.name} seleccionada`);
      }
    }
  }

  setShowGrid(show: boolean): void {
    this._showGrid.set(show);
  }

  updateGridCols(value: number): void {
    const clamped = this.clampGrid(value);
    this._gridCols.set(clamped);

    const selectedId = this._selectedParcelId();
    if (!selectedId) {
      return;
    }

    this._parcels.update((items) =>
      items.map((item) => (item.id === selectedId ? { ...item, gridCols: clamped } : item))
    );
    this.persist();
  }

  updateGridRows(value: number): void {
    const clamped = this.clampGrid(value);
    this._gridRows.set(clamped);

    const selectedId = this._selectedParcelId();
    if (!selectedId) {
      return;
    }

    this._parcels.update((items) =>
      items.map((item) => (item.id === selectedId ? { ...item, gridRows: clamped } : item))
    );
    this.persist();
  }

  setAnimSpeed(speed: AnimSpeed): void {
    this._animSpeed.set(speed);
  }

  replayAnimation(): void {
    const target =
      this.selectedParcel() ?? this._parcels()[this._parcels().length - 1] ?? null;

    if (!target) {
      this.notifications.show('Primero cerrá una parcela');
      return;
    }

    this._mapCommand$.next({ type: 'startAnimation', parcel: target, revealAfter: true });
  }

  updateSelectedParcel(payload: ParcelUpdatePayload): void {
    const selectedId = this._selectedParcelId();
    if (!selectedId) {
      return;
    }

    this._parcels.update((items) =>
      items.map((item) => {
        if (item.id !== selectedId) {
          return item;
        }
        return {
          ...item,
          name: payload.name.trim() || item.name,
          owner: payload.owner.trim(),
          use: payload.use,
          color: this.sanitizeColor(payload.color),
          notes: payload.notes.trim(),
        };
      })
    );

    this.persist();
    this.notifications.show('Datos guardados');
  }

  deleteSelectedParcel(): void {
    const selectedId = this._selectedParcelId();
    if (!selectedId) {
      return;
    }

    this._mapCommand$.next({ type: 'stopAnimation', parcelId: selectedId });

    const remaining = this._parcels().filter((item) => item.id !== selectedId);
    this._parcels.set(remaining);
    this.persist();

    const nextId = remaining[0]?.id ?? null;
    this.selectParcel(nextId, false);
    this.notifications.show('Parcela eliminada');
  }

  centerMap(): void {
    this._mapCommand$.next({ type: 'centerAll' });
  }

  zoomIn(): void {
    this._mapCommand$.next({ type: 'zoomIn' });
  }

  zoomOut(): void {
    this._mapCommand$.next({ type: 'zoomOut' });
  }

  markCenterVertex(): void {
    if (!this._isDrawing()) {
      return;
    }
    this._mapCommand$.next({ type: 'addCenterVertex' });
  }

  copyCoordinates(text: string, label = 'Coordenadas'): void {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => this.notifications.show(`${label} copiadas: ${text}`))
        .catch(() => this.notifications.show(`Coordenadas: ${text}`));
      return;
    }
    this.notifications.show(`${label}: ${text}`);
  }

  exportJson(): void {
    const enriched = this._parcels().map((parcel) => ({
      ...parcel,
      metrics: this.geometry.computeMetrics(parcel.coords),
      geoSummary: this.geometry.computeGeoSummary(parcel.coords),
    }));

    const blob = new Blob([JSON.stringify(enriched, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'geocuadra-parcelas.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.notifications.show('JSON exportado con coordenadas detalladas');
  }

  notifyAnimationFinished(parcelName: string): void {
    this.notifications.show(`Cuadrante dibujado para "${parcelName}"`);
  }

  private loadFromStorage(): void {
    let raw = this.storage.getItem<unknown>(MAP_CONFIG.storageKey);
    let migratedFromLegacy = false;

    if (!Array.isArray(raw)) {
      const legacy = this.storage.getItem<unknown>(MAP_CONFIG.legacyStorageKey);
      if (Array.isArray(legacy)) {
        raw = legacy;
        migratedFromLegacy = true;
      }
    }

    if (!Array.isArray(raw)) {
      return;
    }

    const validParcels = raw
      .map((item) => this.normalizeParcel(item))
      .filter((item): item is Parcel => item !== null);

    this._parcels.set(validParcels);

    if (migratedFromLegacy && validParcels.length > 0) {
      this.persist();
    }

    if (validParcels.length > 0) {
      this.selectParcel(validParcels[0].id, false);
    }
  }

  private normalizeParcel(raw: unknown): Parcel | null {
    if (!raw || typeof raw !== 'object') {
      return null;
    }

    const candidate = raw as Partial<Parcel>;
    if (!candidate.id || !Array.isArray(candidate.coords) || candidate.coords.length < 3) {
      return null;
    }

    const validCoords = candidate.coords.filter(
      (pt): pt is LngLat =>
        Array.isArray(pt) &&
        pt.length === 2 &&
        typeof pt[0] === 'number' &&
        typeof pt[1] === 'number' &&
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1])
    );

    if (validCoords.length < 3) {
      return null;
    }

    const use: ParcelUse = PARCEL_USE_OPTIONS.includes(candidate.use as ParcelUse)
      ? (candidate.use as ParcelUse)
      : 'Residencial';

    return {
      id: String(candidate.id),
      name: String(candidate.name || 'Parcela'),
      owner: String(candidate.owner || ''),
      use,
      color: this.sanitizeColor(candidate.color),
      notes: String(candidate.notes || ''),
      gridCols: this.clampGrid(Number(candidate.gridCols)),
      gridRows: this.clampGrid(Number(candidate.gridRows)),
      coords: validCoords,
    };
  }

  private persist(): void {
    this.storage.setItem(MAP_CONFIG.storageKey, this._parcels());
  }

  private clampGrid(value: number): number {
    if (!Number.isFinite(value)) {
      return MAP_CONFIG.defaultGridCols;
    }
    return Math.max(MAP_CONFIG.minGridSize, Math.min(MAP_CONFIG.maxGridSize, Math.round(value)));
  }

  private sanitizeColor(color: unknown): string {
    if (typeof color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(color.trim())) {
      return color.trim();
    }
    return MAP_CONFIG.defaultParcelColor;
  }
}
