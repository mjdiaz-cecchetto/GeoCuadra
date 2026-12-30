import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Subject } from 'rxjs';
import {
  BASE_MAP_LAYER_OPTIONS,
  BaseMapLayerId,
  MAP_CONFIG,
} from '@core/config/map.config';
import { GeocodingService } from '@core/services/geocoding.service';
import { GeolocationService } from '@core/services/geolocation.service';
import { NotificationService } from '@core/services/notification.service';
import { StorageService } from '@core/services/storage.service';
import {
  AnimSpeed,
  ExportFormat,
  ImportMergeMode,
  LiveDraftTelemetry,
  LngLat,
  MapCommand,
  MeasureSegment,
  MeasureSummary,
  PARCEL_USE_OPTIONS,
  Parcel,
  ParcelCutMode,
  ParcelGeoSummary,
  ParcelHistoryRecord,
  ParcelImportResult,
  ParcelListItem,
  ParcelMetrics,
  ParcelPhoto,
  ParcelUpdatePayload,
  ParcelUse,
  SPLIT_PART_PALETTE,
  SUB_QUADRANT_STATUS_MAP,
  SearchPin,
  SplitPieceDraft,
  SubQuadrantRecord,
  SubQuadrantStatus,
  SubQuadrantView,
  VertexGeoDetail,
} from '../models/parcel.model';
import { ParcelGeometryService } from './parcel-geometry.service';
import { ParcelIoService } from './parcel-io.service';

interface WorkspaceSnapshot {
  label: string;
  parcels: Parcel[];
  history: ParcelHistoryRecord[];
  selectedParcelId: string | null;
}

const MAX_UNDO_STEPS = 30;

@Injectable({
  providedIn: 'root',
})
export class ParcelStateService {
  private readonly storage = inject(StorageService);
  private readonly notifications = inject(NotificationService);
  private readonly geolocation = inject(GeolocationService);
  private readonly geocoding = inject(GeocodingService);
  private readonly geometry = inject(ParcelGeometryService);
  private readonly parcelIo = inject(ParcelIoService);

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
  private readonly _baseLayer = signal<BaseMapLayerId>(MAP_CONFIG.defaultBaseLayer);
  private readonly _selectedSubQuadrantCode = signal<string | null>(null);
  private readonly _editingParcelId = signal<string | null>(null);
  private readonly _editingCoords = signal<LngLat[]>([]);
  private readonly _activeEditVertexIndex = signal<number | null>(null);
  private readonly _splittingParcelId = signal<string | null>(null);
  private readonly _splitPieces = signal<SplitPieceDraft[]>([]);
  private readonly _splitUndoStack = signal<SplitPieceDraft[][]>([]);
  private readonly _cutLineCoords = signal<LngLat[]>([]);
  private readonly _cutMode = signal<ParcelCutMode>('straight');
  private readonly _parcelHistory = signal<ParcelHistoryRecord[]>([]);
  private readonly _highlightedHistoryId = signal<string | null>(null);
  private readonly _searchPin = signal<SearchPin | null>(null);
  private readonly _isMeasuring = signal<boolean>(false);
  private readonly _measureCoords = signal<LngLat[]>([]);
  private readonly _undoStack = signal<WorkspaceSnapshot[]>([]);
  private readonly _redoStack = signal<WorkspaceSnapshot[]>([]);
  private readonly _isDetectingLocation = signal<boolean>(false);

  private readonly _mapCommand$ = new Subject<MapCommand>();
  private readonly autoLocatedParcelIds = new Set<string>();
  private focusOnNextGpsFix = false;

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
  readonly baseLayer = this._baseLayer.asReadonly();
  readonly selectedSubQuadrantCode = this._selectedSubQuadrantCode.asReadonly();
  readonly editingParcelId = this._editingParcelId.asReadonly();
  readonly editingCoords = this._editingCoords.asReadonly();
  readonly activeEditVertexIndex = this._activeEditVertexIndex.asReadonly();
  readonly isEditingGeometry = computed(() => this._editingParcelId() !== null);
  readonly canRemoveEditingVertex = computed(() => this._editingCoords().length > 3);
  readonly editingHasSelfIntersection = computed(() =>
    this.geometry.hasSelfIntersection(this._editingCoords())
  );
  readonly splittingParcelId = this._splittingParcelId.asReadonly();
  readonly splitPieces = this._splitPieces.asReadonly();
  readonly cutLineCoords = this._cutLineCoords.asReadonly();
  readonly cutMode = this._cutMode.asReadonly();
  readonly isSplittingParcel = computed(() => this._splittingParcelId() !== null);
  readonly canUndoSplit = computed(
    () => this._cutLineCoords().length > 0 || this._splitUndoStack().length > 0
  );
  readonly canConfirmSplit = computed(() => this._splitPieces().length >= 2);
  readonly parcelHistory = this._parcelHistory.asReadonly();
  readonly highlightedHistoryId = this._highlightedHistoryId.asReadonly();
  readonly searchPin = this._searchPin.asReadonly();
  readonly isMeasuring = this._isMeasuring.asReadonly();
  readonly measureCoords = this._measureCoords.asReadonly();
  readonly measureSummary = computed<MeasureSummary>(() => {
    const pts = this._measureCoords();
    const segments: MeasureSegment[] = [];
    let totalDistanceM = 0;

    for (let i = 1; i < pts.length; i++) {
      const meters = this.geometry.computeSegmentDistanceM(pts[i - 1], pts[i]);
      const bearingDeg = this.geometry.computeBearingDeg(pts[i - 1], pts[i]);
      totalDistanceM += meters;
      segments.push({
        fromIndex: i - 1,
        toIndex: i,
        meters,
        bearingDeg,
      });
    }

    const areaM2 =
      pts.length >= 3 && !this.geometry.hasSelfIntersection(pts)
        ? this.geometry.computeMetrics(pts).areaM2
        : null;

    return {
      pointsCount: pts.length,
      totalDistanceM,
      areaM2,
      segments,
    };
  });
  readonly canUndo = computed(() => this._undoStack().length > 0);
  readonly canRedo = computed(() => this._redoStack().length > 0);
  readonly lastUndoLabel = computed(() => {
    const stack = this._undoStack();
    return stack.length > 0 ? stack[stack.length - 1].label : null;
  });
  readonly lastRedoLabel = computed(() => {
    const stack = this._redoStack();
    return stack.length > 0 ? stack[stack.length - 1].label : null;
  });
  readonly highlightedHistoryParcel = computed<Parcel | null>(() => {
    const id = this._highlightedHistoryId();
    if (!id) {
      return null;
    }
    return this._parcelHistory().find((rec) => rec.id === id)?.originalParcel ?? null;
  });
  readonly gpsPosition = this.geolocation.position;
  readonly gpsStatus = this.geolocation.status;
  readonly isGpsTracking = this.geolocation.isTracking;
  readonly gpsAccuracy = computed(() => this.geolocation.position()?.accuracy ?? null);
  readonly isDetectingLocation = this._isDetectingLocation.asReadonly();
  readonly mapCommand$ = this._mapCommand$.asObservable();

  readonly knownLocations = computed<{
    countries: string[];
    provinces: string[];
    cities: string[];
  }>(() => {
    const countries = new Set<string>();
    const provinces = new Set<string>();
    const cities = new Set<string>();
    for (const p of this._parcels()) {
      if (p.country?.trim()) countries.add(p.country.trim());
      if (p.province?.trim()) provinces.add(p.province.trim());
      if (p.city?.trim()) cities.add(p.city.trim());
    }
    return {
      countries: Array.from(countries),
      provinces: Array.from(provinces),
      cities: Array.from(cities),
    };
  });

  readonly draftVertexCount = computed(() => this._draftCoords().length);
  readonly draftHasSelfIntersection = computed(() =>
    this.geometry.hasSelfIntersection(this._draftCoords())
  );
  readonly canCloseDraft = computed(
    () => this._draftCoords().length >= 3 && !this.draftHasSelfIntersection()
  );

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

  readonly hasSelectedParcel = computed<boolean>(() => this.selectedParcel() !== null);

  readonly totalParcelsAreaM2 = computed<number>(() =>
    this.parcelListItems().reduce((acc, item) => acc + item.metrics.areaM2, 0)
  );

  readonly selectedMetrics = computed<ParcelMetrics | null>(() => {
    const selected = this.selectedParcel();
    if (!selected) {
      return null;
    }
    const coords =
      this._editingParcelId() === selected.id && this._editingCoords().length >= 3
        ? this._editingCoords()
        : selected.coords;
    return this.geometry.computeMetrics(coords);
  });

  readonly selectedGeoSummary = computed<ParcelGeoSummary | null>(() => {
    const selected = this.selectedParcel();
    if (!selected) {
      return null;
    }
    const coords =
      this._editingParcelId() === selected.id && this._editingCoords().length >= 3
        ? this._editingCoords()
        : selected.coords;
    return this.geometry.computeGeoSummary(coords);
  });

  readonly selectedSubQuadrants = computed<SubQuadrantView[]>(() => {
    const selected = this.selectedParcel();
    if (!selected) {
      return [];
    }
    const coords =
      this._editingParcelId() === selected.id && this._editingCoords().length >= 3
        ? this._editingCoords()
        : selected.coords;
    const cells = this.geometry.buildSubQuadrants(coords, selected.gridCols, selected.gridRows);
    const savedMap = selected.subQuadrants ?? {};

    return cells.map((cell) => {
      const saved = savedMap[cell.code];
      const status: SubQuadrantStatus = saved?.status ?? 'Pendiente';
      const meta = SUB_QUADRANT_STATUS_MAP[status];
      return {
        ...cell,
        status,
        notes: saved?.notes ?? '',
        color: meta.color,
        fillOpacity: meta.fillOpacity,
      };
    });
  });

  readonly selectedSubQuadrant = computed<SubQuadrantView | null>(() => {
    const code = this._selectedSubQuadrantCode();
    if (!code) {
      return null;
    }
    return this.selectedSubQuadrants().find((cell) => cell.code === code) ?? null;
  });

  readonly selectedPhotos = computed<ParcelPhoto[]>(() => this.selectedParcel()?.photos ?? []);

  readonly parcelListItems = computed<ParcelListItem[]>(() =>
    this._parcels().map((parcel) => ({
      parcel,
      metrics: this.geometry.computeMetrics(parcel.coords),
      centroid: this.geometry.getLabelLatLng(parcel.coords),
    }))
  );

  constructor() {
    this.loadFromStorage();
    this.loadHistoryFromStorage();
    this.loadBaseLayerFromStorage();

    effect(() => {
      const pos = this.geolocation.position();
      if (pos && this.focusOnNextGpsFix) {
        this.focusOnNextGpsFix = false;
        this._mapCommand$.next({
          type: 'focusCoordinate',
          lat: pos.lat,
          lng: pos.lng,
          zoom: Math.max(this._mapZoom(), 17),
        });
        this.notifications.show(`Ubicación GPS activa (±${pos.accuracy.toFixed(0)} m)`);
      }
    });

    effect(() => {
      const errorMsg = this.geolocation.errorMessage();
      if (errorMsg) {
        this.focusOnNextGpsFix = false;
        this.notifications.show(errorMsg, 3400);
      }
    });
  }

  setBaseLayer(layer: BaseMapLayerId): void {
    const valid = BASE_MAP_LAYER_OPTIONS.find((opt) => opt.id === layer);
    if (!valid || this._baseLayer() === layer) {
      return;
    }
    this._baseLayer.set(layer);
    this.storage.setItem(MAP_CONFIG.baseLayerStorageKey, layer);
    this.notifications.show(`Mapa: ${valid.label}`);
  }

  locateUser(): void {
    if (!this.geolocation.isSupported) {
      this.notifications.show('Tu navegador o dispositivo no soporta geolocalización GPS.');
      return;
    }

    const currentPos = this.geolocation.position();
    if (this.geolocation.isTracking() && currentPos) {
      this._mapCommand$.next({
        type: 'focusCoordinate',
        lat: currentPos.lat,
        lng: currentPos.lng,
        zoom: Math.max(this._mapZoom(), 17),
      });
      this.notifications.show(`Centrado en tu ubicación (±${currentPos.accuracy.toFixed(0)} m)`);
      return;
    }

    this.focusOnNextGpsFix = true;
    this.geolocation.startTracking();
    this.notifications.show('Buscando señal GPS...');
  }

  stopGpsTracking(): void {
    this.focusOnNextGpsFix = false;
    this.geolocation.stopTracking();
    this.notifications.show('Seguimiento GPS detenido');
  }

  async markGpsVertex(): Promise<void> {
    if (!this._isDrawing()) {
      return;
    }

    if (!this.geolocation.isSupported) {
      this.notifications.show('Tu navegador o dispositivo no soporta GPS.');
      return;
    }

    if (!this.geolocation.isTracking()) {
      this.geolocation.startTracking();
    }

    try {
      const pos = await this.geolocation.requestCurrentPosition();
      if (!this._isDrawing()) {
        return;
      }
      const coord: LngLat = [pos.lng, pos.lat];
      const isFirst = this._draftCoords().length === 0;
      const nextIdx = this._draftCoords().length + 1;

      this._draftCoords.update((coords) => [...coords, coord]);
      this._cursorCoord.set(coord);
      this._mapCommand$.next({
        type: 'focusCoordinate',
        lat: pos.lat,
        lng: pos.lng,
        zoom: Math.max(this._mapZoom(), 17),
        ripple: isFirst ? 'indigo' : 'coral',
      });
      this.notifications.show(
        `P${nextIdx} fijado por GPS (±${pos.accuracy.toFixed(0)} m)`
      );
    } catch {
      // El effect de errorMessage ya muestra el motivo
    }
  }

  toggleDrawingMode(): void {
    this.setDrawingMode(!this._isDrawing());
  }

  setDrawingMode(active: boolean): void {
    if (active && this._editingParcelId()) {
      this.clearGeometryEditState();
    }
    if (active && this._splittingParcelId()) {
      this.clearParcelSplitState();
    }
    if (active && this._isMeasuring()) {
      this.clearMeasureState();
    }
    if (active) {
      this._selectedSubQuadrantCode.set(null);
    }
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

    if (this.geometry.hasSelfIntersection(coords)) {
      this.notifications.show(
        'No se puede cerrar: los bordes del polígono se cruzan. Corregí el último vértice.',
        3400
      );
      return;
    }

    this.pushUndoSnapshot('Crear parcela');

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
    void this.detectParcelLocation(parcel.id, false);
  }

  selectParcel(id: string | null, focusOnMap = false): void {
    if (this._editingParcelId() && this._editingParcelId() !== id) {
      this.clearGeometryEditState();
    }
    if (this._splittingParcelId() && this._splittingParcelId() !== id) {
      this.clearParcelSplitState();
    }
    if (this._selectedParcelId() !== id) {
      this._selectedSubQuadrantCode.set(null);
    }

    this._selectedParcelId.set(id);
    const parcel = id ? this._parcels().find((item) => item.id === id) ?? null : null;

    if (parcel) {
      this._gridCols.set(this.clampGrid(parcel.gridCols));
      this._gridRows.set(this.clampGrid(parcel.gridRows));

      if (focusOnMap) {
        this._mapCommand$.next({ type: 'focusParcel', parcelId: parcel.id });
        this.notifications.show(`${parcel.name} seleccionada`);
      }

      if (
        !parcel.country &&
        !parcel.province &&
        !parcel.city &&
        !this.autoLocatedParcelIds.has(parcel.id)
      ) {
        void this.detectParcelLocation(parcel.id, false);
      }
    }
  }

  async detectParcelLocation(parcelId?: string, manual = true): Promise<boolean> {
    const targetId = parcelId ?? this._selectedParcelId();
    if (!targetId) {
      return false;
    }

    const parcel = this._parcels().find((item) => item.id === targetId);
    if (!parcel || parcel.coords.length < 3) {
      return false;
    }

    this.autoLocatedParcelIds.add(targetId);
    this._isDetectingLocation.set(true);

    try {
      const [lat, lng] = this.geometry.getLabelLatLng(parcel.coords);
      const resolved = await this.geocoding.reverseGeocode(lat, lng);
      if (!resolved) {
        if (manual) {
          this.notifications.show('No se pudo detectar la ubicación automáticamente.');
        }
        return false;
      }

      const latest = this._parcels().find((item) => item.id === targetId);
      if (!latest) {
        return false;
      }

      const nextCountry = manual ? resolved.country || latest.country || '' : latest.country || resolved.country;
      const nextProvince = manual ? resolved.province || latest.province || '' : latest.province || resolved.province;
      const nextCity = manual ? resolved.city || latest.city || '' : latest.city || resolved.city;
      const nextAddress = manual ? resolved.address || latest.address || '' : latest.address || resolved.address;

      if (manual) {
        this.pushUndoSnapshot('Detectar ubicación');
      }

      this._parcels.update((items) =>
        items.map((item) =>
          item.id === targetId
            ? {
                ...item,
                ...(nextCountry ? { country: nextCountry } : {}),
                ...(nextProvince ? { province: nextProvince } : {}),
                ...(nextCity ? { city: nextCity } : {}),
                ...(nextAddress ? { address: nextAddress } : {}),
              }
            : item
        )
      );
      this.persist();

      if (manual) {
        const summary = [nextCity, nextProvince, nextCountry].filter(Boolean).join(', ');
        this.notifications.show(
          summary ? `Ubicación detectada: ${summary}` : 'Ubicación actualizada'
        );
      }
      return true;
    } catch {
      if (manual) {
        this.notifications.show('Sin conexión para detectar ubicación. Podés escribirla manualmente.');
      }
      return false;
    } finally {
      this._isDetectingLocation.set(false);
    }
  }

  returnToOverview(focusAll = true): void {
    const hadSelection = this._selectedParcelId() !== null;
    if (this._editingParcelId()) {
      this.clearGeometryEditState();
    }
    if (this._splittingParcelId()) {
      this.clearParcelSplitState();
    }
    if (this._isMeasuring()) {
      this.clearMeasureState();
    }
    this._selectedSubQuadrantCode.set(null);
    this._highlightedHistoryId.set(null);
    this._mapCommand$.next({ type: 'stopAnimation' });
    this._selectedParcelId.set(null);

    if (focusAll) {
      this._mapCommand$.next({ type: 'centerAll' });
    }
    if (hadSelection) {
      this.notifications.show('Vista general del mapa');
    }
  }

  selectSubQuadrant(parcelId: string, code: string | null): void {
    if (
      this._editingParcelId() ||
      this._splittingParcelId() ||
      this._isDrawing() ||
      this._isMeasuring()
    ) {
      return;
    }

    if (this._selectedParcelId() !== parcelId) {
      this.selectParcel(parcelId, false);
    }
    this._selectedSubQuadrantCode.set(code);
  }

  clearSubQuadrantSelection(): void {
    this._selectedSubQuadrantCode.set(null);
  }

  updateSubQuadrantStatus(code: string, status: SubQuadrantStatus): void {
    const selectedId = this._selectedParcelId();
    if (!selectedId) {
      return;
    }

    this.pushUndoSnapshot(`Estado cuadrante ${code}`);

    this._parcels.update((items) =>
      items.map((item) => {
        if (item.id !== selectedId) {
          return item;
        }
        const nextMap: Record<string, SubQuadrantRecord> = { ...(item.subQuadrants ?? {}) };
        const existingNotes = nextMap[code]?.notes?.trim() ?? '';

        if (status === 'Pendiente' && !existingNotes) {
          delete nextMap[code];
        } else {
          nextMap[code] = existingNotes ? { status, notes: existingNotes } : { status };
        }

        return {
          ...item,
          subQuadrants: Object.keys(nextMap).length > 0 ? nextMap : undefined,
        };
      })
    );

    this.persist();
    this.notifications.show(`Cuadrante ${code}: ${status}`);
  }

  updateSubQuadrantNotes(code: string, notes: string): void {
    const selectedId = this._selectedParcelId();
    if (!selectedId) {
      return;
    }

    this.pushUndoSnapshot(`Nota cuadrante ${code}`);

    const trimmed = notes.trim();
    this._parcels.update((items) =>
      items.map((item) => {
        if (item.id !== selectedId) {
          return item;
        }
        const nextMap: Record<string, SubQuadrantRecord> = { ...(item.subQuadrants ?? {}) };
        const status: SubQuadrantStatus = nextMap[code]?.status ?? 'Pendiente';

        if (status === 'Pendiente' && !trimmed) {
          delete nextMap[code];
        } else {
          nextMap[code] = trimmed ? { status, notes: trimmed } : { status };
        }

        return {
          ...item,
          subQuadrants: Object.keys(nextMap).length > 0 ? nextMap : undefined,
        };
      })
    );

    this.persist();
    this.notifications.show(`Nota guardada en cuadrante ${code}`);
  }

  startGeometryEdit(): void {
    const selected = this.selectedParcel();
    if (!selected) {
      return;
    }

    if (this._isDrawing()) {
      this._draftCoords.set([]);
      this._isSnappingToStart.set(false);
      this._isDrawing.set(false);
    }
    if (this._splittingParcelId()) {
      this.clearParcelSplitState();
    }
    if (this._isMeasuring()) {
      this.clearMeasureState();
    }

    this._mapCommand$.next({ type: 'stopAnimation', parcelId: selected.id });
    this._selectedSubQuadrantCode.set(null);
    this._editingParcelId.set(selected.id);
    this._editingCoords.set(selected.coords.map((pt): LngLat => [pt[0], pt[1]]));
    this._activeEditVertexIndex.set(null);
    this._mapCommand$.next({ type: 'focusParcel', parcelId: selected.id });
    this.notifications.show(
      'Modo edición: arrastrá P1..Pn, tocá + para insertar vértice o guardá cambios',
      3400
    );
  }

  selectEditVertex(index: number | null): void {
    if (!this._editingParcelId()) {
      return;
    }
    this._activeEditVertexIndex.set(index);
  }

  updateEditingVertex(index: number, coord: LngLat): void {
    if (!this._editingParcelId()) {
      return;
    }

    this._editingCoords.update((coords) => {
      if (index < 0 || index >= coords.length) {
        return coords;
      }
      const next = [...coords];
      next[index] = coord;
      return next;
    });
    this._activeEditVertexIndex.set(index);
  }

  insertEditingVertex(afterIndex: number, coord: LngLat): void {
    if (!this._editingParcelId()) {
      return;
    }

    const insertAt = Math.max(0, Math.min(this._editingCoords().length, afterIndex + 1));
    this._editingCoords.update((coords) => [
      ...coords.slice(0, insertAt),
      coord,
      ...coords.slice(insertAt),
    ]);
    this._activeEditVertexIndex.set(insertAt);
    this.notifications.show(`Vértice P${insertAt + 1} insertado`);
  }

  removeEditingVertex(index: number): void {
    if (!this._editingParcelId()) {
      return;
    }

    const current = this._editingCoords();
    if (current.length <= 3) {
      this.notifications.show('Una parcela requiere al menos 3 vértices');
      return;
    }

    if (index < 0 || index >= current.length) {
      return;
    }

    this._editingCoords.set(current.filter((_, idx) => idx !== index));
    this._activeEditVertexIndex.set(null);
    this.notifications.show(`Vértice P${index + 1} eliminado`);
  }

  saveGeometryEdit(): void {
    const editingId = this._editingParcelId();
    const coords = this._editingCoords();
    if (!editingId || coords.length < 3) {
      return;
    }

    if (this.geometry.hasSelfIntersection(coords)) {
      this.notifications.show(
        'No se puede guardar: los bordes del polígono se cruzan entre sí.',
        3400
      );
      return;
    }

    this.pushUndoSnapshot('Editar geometría');

    this._parcels.update((items) =>
      items.map((item) =>
        item.id === editingId
          ? { ...item, coords: coords.map((pt): LngLat => [pt[0], pt[1]]) }
          : item
      )
    );

    this.persist();
    this.clearGeometryEditState();
    this.notifications.show('Geometría actualizada');
  }

  discardGeometryEdit(): void {
    if (!this._editingParcelId()) {
      return;
    }
    this.clearGeometryEditState();
    this.notifications.show('Cambios de geometría descartados');
  }

  startParcelSplit(parcelId?: string): void {
    const targetId = parcelId ?? this._selectedParcelId();
    const target = targetId ? this._parcels().find((p) => p.id === targetId) ?? null : null;
    if (!target) {
      return;
    }

    if (this._isDrawing()) {
      this._draftCoords.set([]);
      this._isSnappingToStart.set(false);
      this._isDrawing.set(false);
    }
    if (this._editingParcelId()) {
      this.clearGeometryEditState();
    }
    if (this._isMeasuring()) {
      this.clearMeasureState();
    }

    this._mapCommand$.next({ type: 'stopAnimation', parcelId: target.id });
    this._selectedParcelId.set(target.id);
    this._selectedSubQuadrantCode.set(null);
    this._splittingParcelId.set(target.id);
    this._splitUndoStack.set([]);
    this._cutLineCoords.set([]);
    this._cutMode.set('straight');
    this._splitPieces.set([this.buildSplitPieceDraft(target.coords, 0)]);
    this._mapCommand$.next({ type: 'focusParcel', parcelId: target.id });
    this.notifications.show(
      'Modo división libre: marcá 2 puntos cruzando la parcela para cortarla',
      3200
    );
  }

  setCutMode(mode: ParcelCutMode): void {
    if (this._cutMode() === mode) {
      return;
    }
    this._cutMode.set(mode);
    this._cutLineCoords.set([]);
    this.notifications.show(
      mode === 'straight'
        ? 'Corte recto (2 puntos): marcá inicio y fin del corte'
        : 'Corte quebrado: marcá 2 o más puntos y tocá "Aplicar corte"'
    );
  }

  addCutPoint(coord: LngLat): void {
    if (!this._splittingParcelId()) {
      return;
    }

    const updated = [...this._cutLineCoords(), coord];
    this._cutLineCoords.set(updated);

    if (this._cutMode() === 'straight' && updated.length >= 2) {
      this.applyActiveCutLine();
    }
  }

  applyActiveCutLine(): void {
    if (!this._splittingParcelId()) {
      return;
    }

    const cutLine = this._cutLineCoords();
    if (cutLine.length < 2) {
      this.notifications.show('Marcá al menos 2 puntos para trazar un corte');
      return;
    }

    const currentPieces = this._splitPieces();
    const allowStraightAutoExtend = this._cutMode() === 'straight';
    const nextRawRings: LngLat[][] = [];
    let splitHappened = false;

    for (const piece of currentPieces) {
      const result = this.geometry.splitPolygonWithFlexCut(
        piece.coords,
        cutLine,
        allowStraightAutoExtend
      );
      if (result && result.length >= 2) {
        splitHappened = true;
        nextRawRings.push(...result);
      } else {
        nextRawRings.push(piece.coords);
      }
    }

    if (!splitHappened) {
      if (this._cutMode() === 'straight') {
        this._cutLineCoords.set([]);
      }
      this.notifications.show(
        'La línea no cruzó la parcela de lado a lado. Trazá de un borde al opuesto.',
        3200
      );
      return;
    }

    this._splitUndoStack.update((stack) => [...stack, currentPieces]);
    const nextPieces = nextRawRings.map((ring, idx) => this.buildSplitPieceDraft(ring, idx));
    this._splitPieces.set(nextPieces);
    this._cutLineCoords.set([]);
    this.notifications.show(
      `Corte aplicado · ${nextPieces.length} partes (podés seguir dividiendo o confirmar)`
    );
  }

  undoSplitStep(): void {
    if (!this._splittingParcelId()) {
      return;
    }

    if (this._cutLineCoords().length > 0) {
      this._cutLineCoords.update((pts) => pts.slice(0, -1));
      return;
    }

    const stack = this._splitUndoStack();
    if (stack.length === 0) {
      return;
    }

    const previous = stack[stack.length - 1];
    this._splitUndoStack.set(stack.slice(0, -1));
    this._splitPieces.set(previous);
    this.notifications.show(`Último corte deshecho (${previous.length} ${previous.length === 1 ? 'parte' : 'partes'})`);
  }

  cancelParcelSplit(): void {
    if (!this._splittingParcelId()) {
      return;
    }
    this.clearParcelSplitState();
    this.notifications.show('División cancelada');
  }

  confirmParcelSplit(): void {
    const splittingId = this._splittingParcelId();
    const pieces = this._splitPieces();
    if (!splittingId || pieces.length < 2) {
      return;
    }

    const original = this._parcels().find((item) => item.id === splittingId);
    if (!original) {
      this.clearParcelSplitState();
      return;
    }

    this.pushUndoSnapshot(`Dividir "${original.name}"`);

    const now = Date.now();
    const splitAt = new Date(now).toISOString();
    const rootParcelId = original.origin?.rootParcelId ?? original.id;
    const originalMetrics = this.geometry.computeMetrics(original.coords);

    const newParcels: Parcel[] = pieces.map((piece, idx) => ({
      id: `parcel_${now}_${idx + 1}`,
      name: `${original.name} - Parte ${idx + 1}`,
      owner: original.owner,
      use: original.use,
      color: piece.color,
      ...(original.country ? { country: original.country } : {}),
      ...(original.province ? { province: original.province } : {}),
      ...(original.city ? { city: original.city } : {}),
      ...(original.address ? { address: original.address } : {}),
      notes: original.notes,
      gridCols: 1,
      gridRows: 1,
      coords: piece.coords.map((pt): LngLat => [pt[0], pt[1]]),
      origin: {
        rootParcelId,
        parentParcelId: original.id,
        parentName: original.name,
        splitAt,
        partNumber: idx + 1,
        totalParts: pieces.length,
      },
    }));

    const historyRecord: ParcelHistoryRecord = {
      id: `hist_${now}`,
      originalParcel: {
        ...original,
        coords: original.coords.map((pt): LngLat => [pt[0], pt[1]]),
        ...(original.subQuadrants ? { subQuadrants: { ...original.subQuadrants } } : {}),
        ...(original.origin ? { origin: { ...original.origin } } : {}),
      },
      originalAreaM2: originalMetrics.areaM2,
      originalPerimeterM: originalMetrics.perimeterM,
      childParcelIds: newParcels.map((p) => p.id),
      childNames: newParcels.map((p) => p.name),
      rootParcelId,
      splitAt,
    };

    this._parcelHistory.update((history) => [historyRecord, ...history]);
    this.persistHistory();

    this._parcels.update((items) => {
      const result: Parcel[] = [];
      for (const item of items) {
        if (item.id === original.id) {
          result.push(...newParcels);
        } else {
          result.push(item);
        }
      }
      return result;
    });
    this.persist();

    this.clearParcelSplitState();
    this.selectParcel(newParcels[0].id, false);
    this.notifications.show(
      `"${original.name}" dividida en ${newParcels.length} partes · Original archivada en Historial`,
      3400
    );
  }

  toggleHistoryOverlay(historyId: string): void {
    if (this._highlightedHistoryId() === historyId) {
      this._highlightedHistoryId.set(null);
      return;
    }

    const record = this._parcelHistory().find((rec) => rec.id === historyId);
    if (!record) {
      return;
    }

    this._highlightedHistoryId.set(historyId);
    const centroid = this.geometry.getLabelLatLng(record.originalParcel.coords);
    this._mapCommand$.next({
      type: 'focusCoordinate',
      lat: centroid[0],
      lng: centroid[1],
      zoom: Math.max(this._mapZoom(), 16),
    });
  }

  clearHistoryOverlay(): void {
    this._highlightedHistoryId.set(null);
  }

  restoreHistoryRecord(historyId: string): void {
    const historyList = this._parcelHistory();
    const target = historyList.find((rec) => rec.id === historyId);
    if (!target) {
      return;
    }

    if (this._editingParcelId()) {
      this.clearGeometryEditState();
    }
    if (this._splittingParcelId()) {
      this.clearParcelSplitState();
    }

    this.pushUndoSnapshot(`Restaurar "${target.originalParcel.name}"`);

    // Recolectamos recursivamente todos los descendientes nacidos de esta división
    const descendantParcelIds = new Set<string>(target.childParcelIds);
    const historyIdsToRemove = new Set<string>([target.id]);

    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const rec of historyList) {
        if (
          !historyIdsToRemove.has(rec.id) &&
          descendantParcelIds.has(rec.originalParcel.id)
        ) {
          historyIdsToRemove.add(rec.id);
          for (const childId of rec.childParcelIds) {
            descendantParcelIds.add(childId);
          }
          expanded = true;
        }
      }
    }

    const restoredParcel: Parcel = {
      ...target.originalParcel,
      coords: target.originalParcel.coords.map((pt): LngLat => [pt[0], pt[1]]),
      ...(target.originalParcel.subQuadrants
        ? { subQuadrants: { ...target.originalParcel.subQuadrants } }
        : {}),
      ...(target.originalParcel.origin ? { origin: { ...target.originalParcel.origin } } : {}),
    };

    this._parcels.update((items) => {
      const filtered = items.filter(
        (item) => !descendantParcelIds.has(item.id) && item.id !== restoredParcel.id
      );
      return [restoredParcel, ...filtered];
    });
    this.persist();

    this._parcelHistory.update((items) =>
      items.filter((item) => !historyIdsToRemove.has(item.id))
    );
    this.persistHistory();

    if (this._highlightedHistoryId() && historyIdsToRemove.has(this._highlightedHistoryId()!)) {
      this._highlightedHistoryId.set(null);
    }

    this.selectParcel(restoredParcel.id, true);
    this.notifications.show(`Parcela original "${restoredParcel.name}" restaurada`);
  }

  findHistoryRecordByParentId(parentId: string): ParcelHistoryRecord | null {
    return this._parcelHistory().find((rec) => rec.originalParcel.id === parentId) ?? null;
  }

  focusSearchResult(lat: number, lng: number, label: string): void {
    this._searchPin.set({ lat, lng, label });
    this._mapCommand$.next({
      type: 'focusCoordinate',
      lat,
      lng,
      zoom: Math.max(this._mapZoom(), 17),
      ripple: 'indigo',
    });
    this.notifications.show(`Ubicado: ${label}`);
  }

  clearSearchPin(): void {
    this._searchPin.set(null);
  }

  toggleMeasuringMode(): void {
    this.setMeasuringMode(!this._isMeasuring());
  }

  setMeasuringMode(active: boolean): void {
    if (!active) {
      this.clearMeasureState();
      return;
    }

    if (this._isDrawing()) {
      this._draftCoords.set([]);
      this._isSnappingToStart.set(false);
      this._isDrawing.set(false);
    }
    if (this._editingParcelId()) {
      this.clearGeometryEditState();
    }
    if (this._splittingParcelId()) {
      this.clearParcelSplitState();
    }
    this._selectedSubQuadrantCode.set(null);
    this._measureCoords.set([]);
    this._isMeasuring.set(true);
    this.notifications.show('Regla activa: tocá puntos en el mapa para medir distancia y área');
  }

  addMeasurePoint(coord: LngLat): void {
    if (!this._isMeasuring()) {
      return;
    }
    this._measureCoords.update((pts) => [...pts, coord]);
  }

  undoMeasurePoint(): void {
    this._measureCoords.update((pts) => pts.slice(0, -1));
  }

  clearMeasurePoints(): void {
    this._measureCoords.set([]);
  }

  addPhotoToSelectedParcel(dataUrl: string, caption = '', subQuadrantCode?: string): boolean {
    const selected = this.selectedParcel();
    if (!selected) {
      return false;
    }

    // Priorizamos GPS en vivo; si no está activo usamos centroide del sub-cuadrante o de la parcela
    const gps = this.geolocation.position();
    let lat: number | null = gps ? gps.lat : null;
    let lng: number | null = gps ? gps.lng : null;

    if (lat === null || lng === null) {
      if (subQuadrantCode) {
        const sub = this.selectedSubQuadrants().find((c) => c.code === subQuadrantCode);
        if (sub) {
          lat = sub.centroid[0];
          lng = sub.centroid[1];
        }
      }
      if (lat === null || lng === null) {
        const centroid = this.geometry.getLabelLatLng(selected.coords);
        lat = centroid[0];
        lng = centroid[1];
      }
    }

    const photo: ParcelPhoto = {
      id: `photo_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      dataUrl,
      caption: caption.trim(),
      takenAt: new Date().toISOString(),
      lat,
      lng,
      ...(subQuadrantCode ? { subQuadrantCode } : {}),
    };

    const previousParcels = this._parcels();
    this.pushUndoSnapshot(
      subQuadrantCode ? `Adjuntar foto (${subQuadrantCode})` : 'Adjuntar foto'
    );

    const nextParcels = previousParcels.map((item) =>
      item.id === selected.id
        ? { ...item, photos: [photo, ...(item.photos ?? [])] }
        : item
    );
    this._parcels.set(nextParcels);

    const saved = this.persist();
    if (!saved) {
      // Revertimos si el navegador excedió la cuota de localStorage
      this._parcels.set(previousParcels);
      this._undoStack.update((stack) => stack.slice(0, -1));
      this.notifications.show(
        'Almacenamiento local lleno: eliminá alguna foto antigua antes de agregar otra.',
        3600
      );
      return false;
    }

    this.notifications.show(
      subQuadrantCode
        ? `Foto georreferenciada adjuntada en ${subQuadrantCode}`
        : 'Foto georreferenciada adjuntada'
    );
    return true;
  }

  updatePhotoCaption(photoId: string, caption: string): void {
    const selectedId = this._selectedParcelId();
    if (!selectedId) {
      return;
    }

    const trimmed = caption.trim();
    this.pushUndoSnapshot('Editar epígrafe de foto');
    this._parcels.update((items) =>
      items.map((item) => {
        if (item.id !== selectedId || !item.photos) {
          return item;
        }
        return {
          ...item,
          photos: item.photos.map((photo) =>
            photo.id === photoId ? { ...photo, caption: trimmed } : photo
          ),
        };
      })
    );
    this.persist();
    this.notifications.show('Nota de foto guardada');
  }

  removePhotoFromSelectedParcel(photoId: string): void {
    const selectedId = this._selectedParcelId();
    if (!selectedId) {
      return;
    }

    this.pushUndoSnapshot('Eliminar foto');
    this._parcels.update((items) =>
      items.map((item) => {
        if (item.id !== selectedId || !item.photos) {
          return item;
        }
        const remaining = item.photos.filter((p) => p.id !== photoId);
        return {
          ...item,
          photos: remaining.length > 0 ? remaining : undefined,
        };
      })
    );
    this.persist();
    this.notifications.show('Foto eliminada');
  }

  undo(): void {
    const stack = this._undoStack();
    if (stack.length === 0) {
      return;
    }

    this.clearTransientModes();
    const target = stack[stack.length - 1];
    this._undoStack.set(stack.slice(0, -1));

    const currentSnapshot: WorkspaceSnapshot = {
      label: target.label,
      parcels: this.cloneParcels(this._parcels()),
      history: this.cloneHistory(this._parcelHistory()),
      selectedParcelId: this._selectedParcelId(),
    };
    this._redoStack.update((redo) => [...redo.slice(-(MAX_UNDO_STEPS - 1)), currentSnapshot]);

    this.restoreSnapshot(target);
    this.notifications.show(`Deshecho: ${target.label}`);
  }

  redo(): void {
    const stack = this._redoStack();
    if (stack.length === 0) {
      return;
    }

    this.clearTransientModes();
    const target = stack[stack.length - 1];
    this._redoStack.set(stack.slice(0, -1));

    const currentSnapshot: WorkspaceSnapshot = {
      label: target.label,
      parcels: this.cloneParcels(this._parcels()),
      history: this.cloneHistory(this._parcelHistory()),
      selectedParcelId: this._selectedParcelId(),
    };
    this._undoStack.update((undo) => [...undo.slice(-(MAX_UNDO_STEPS - 1)), currentSnapshot]);

    this.restoreSnapshot(target);
    this.notifications.show(`Rehecho: ${target.label}`);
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

    const current = this._parcels().find((item) => item.id === selectedId);
    if (!current || current.gridCols === clamped) {
      return;
    }

    this.pushUndoSnapshot('Cambiar columnas');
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

    const current = this._parcels().find((item) => item.id === selectedId);
    if (!current || current.gridRows === clamped) {
      return;
    }

    this.pushUndoSnapshot('Cambiar filas');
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

    this.pushUndoSnapshot('Editar datos');

    this._parcels.update((items) =>
      items.map((item) => {
        if (item.id !== selectedId) {
          return item;
        }
        const country = payload.country.trim();
        const province = payload.province.trim();
        const city = payload.city.trim();
        const address = payload.address.trim();
        return {
          ...item,
          name: payload.name.trim() || item.name,
          owner: payload.owner.trim(),
          use: payload.use,
          color: this.sanitizeColor(payload.color),
          country: country || undefined,
          province: province || undefined,
          city: city || undefined,
          address: address || undefined,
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

    const target = this._parcels().find((item) => item.id === selectedId);
    this.pushUndoSnapshot(target ? `Eliminar "${target.name}"` : 'Eliminar parcela');

    if (this._editingParcelId() === selectedId) {
      this.clearGeometryEditState();
    }
    if (this._splittingParcelId() === selectedId) {
      this.clearParcelSplitState();
    }
    this._selectedSubQuadrantCode.set(null);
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

  focusSelectedParcel(): void {
    const id = this._selectedParcelId();
    if (id) {
      this._mapCommand$.next({ type: 'focusParcel', parcelId: id });
    }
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
    this.exportParcels('json');
  }

  exportParcels(format: ExportFormat): void {
    const list = this._parcels();
    if (list.length === 0) {
      this.notifications.show('No hay parcelas para exportar');
      return;
    }

    this.parcelIo.downloadExport(list, format);
    const label =
      format === 'geojson'
        ? 'GeoJSON exportado (listo para QGIS)'
        : format === 'kml'
          ? 'KML exportado (listo para Google Earth)'
          : 'JSON exportado con coordenadas detalladas';
    this.notifications.show(label);
  }

  parseImportFile(filename: string, content: string): ParcelImportResult {
    return this.parcelIo.parseImportedFile(filename, content);
  }

  applyImportedParcels(
    incoming: Parcel[],
    mode: ImportMergeMode,
    format: ExportFormat
  ): void {
    if (incoming.length === 0) {
      return;
    }

    this.pushUndoSnapshot('Importar parcelas');

    const existing = mode === 'replace' ? [] : this._parcels();
    const usedIds = new Set(existing.map((p) => p.id));

    const deduplicated = incoming.map((parcel, idx) => {
      let id = parcel.id;
      if (!id || usedIds.has(id)) {
        id = `parcel_imp_${Date.now()}_${idx + 1}`;
      }
      usedIds.add(id);
      return { ...parcel, id };
    });

    if (mode === 'replace') {
      this.clearGeometryEditState();
      this.clearParcelSplitState();
      this._selectedSubQuadrantCode.set(null);
      this._mapCommand$.next({ type: 'stopAnimation' });
    }

    const merged = [...existing, ...deduplicated];
    this._parcels.set(merged);
    this.persist();

    const firstImported = deduplicated[0];
    if (firstImported) {
      this.selectParcel(firstImported.id, false);
    }

    this._mapCommand$.next({ type: 'centerAll' });

    const formatTag = format.toUpperCase();
    const actionText = mode === 'replace' ? 'reemplazadas' : 'importadas';
    this.notifications.show(
      `${deduplicated.length} ${deduplicated.length === 1 ? 'parcela' : 'parcelas'} ${actionText} desde ${formatTag}`
    );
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

    // Por defecto no se selecciona ninguna parcela: iniciamos siempre en Vista General
    this._selectedParcelId.set(null);
  }

  private loadBaseLayerFromStorage(): void {
    const saved = this.storage.getItem<unknown>(MAP_CONFIG.baseLayerStorageKey);
    if (
      typeof saved === 'string' &&
      BASE_MAP_LAYER_OPTIONS.some((option) => option.id === saved)
    ) {
      this._baseLayer.set(saved as BaseMapLayerId);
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

    const subQuadrants = this.parcelIo.sanitizeSubQuadrants(candidate.subQuadrants);
    const origin = this.parcelIo.sanitizeOrigin(candidate.origin);
    const photos = this.parcelIo.sanitizePhotos(candidate.photos);

    const country = typeof candidate.country === 'string' ? candidate.country.trim() : '';
    const province = typeof candidate.province === 'string' ? candidate.province.trim() : '';
    const city = typeof candidate.city === 'string' ? candidate.city.trim() : '';
    const address = typeof candidate.address === 'string' ? candidate.address.trim() : '';

    return {
      id: String(candidate.id),
      name: String(candidate.name || 'Parcela'),
      owner: String(candidate.owner || ''),
      use,
      color: this.sanitizeColor(candidate.color),
      ...(country ? { country } : {}),
      ...(province ? { province } : {}),
      ...(city ? { city } : {}),
      ...(address ? { address } : {}),
      notes: String(candidate.notes || ''),
      gridCols: this.clampGrid(Number(candidate.gridCols)),
      gridRows: this.clampGrid(Number(candidate.gridRows)),
      coords: validCoords,
      ...(subQuadrants ? { subQuadrants } : {}),
      ...(origin ? { origin } : {}),
      ...(photos ? { photos } : {}),
    };
  }

  private buildSplitPieceDraft(coords: LngLat[], index: number): SplitPieceDraft {
    const metrics = this.geometry.computeMetrics(coords);
    const centroid = this.geometry.getLabelLatLng(coords);
    return {
      id: `piece_${index + 1}`,
      label: `Parte ${index + 1}`,
      color: SPLIT_PART_PALETTE[index % SPLIT_PART_PALETTE.length],
      coords,
      areaM2: metrics.areaM2,
      perimeterM: metrics.perimeterM,
      centroid,
    };
  }

  private clearGeometryEditState(): void {
    this._editingParcelId.set(null);
    this._editingCoords.set([]);
    this._activeEditVertexIndex.set(null);
  }

  private clearParcelSplitState(): void {
    this._splittingParcelId.set(null);
    this._splitPieces.set([]);
    this._splitUndoStack.set([]);
    this._cutLineCoords.set([]);
  }

  private clearMeasureState(): void {
    this._isMeasuring.set(false);
    this._measureCoords.set([]);
  }

  private loadHistoryFromStorage(): void {
    const raw = this.storage.getItem<unknown>(MAP_CONFIG.historyStorageKey);
    if (!Array.isArray(raw)) {
      return;
    }

    const valid: ParcelHistoryRecord[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const rec = item as Partial<ParcelHistoryRecord>;
      const normalizedOriginal = this.normalizeParcel(rec.originalParcel);
      if (!rec.id || !normalizedOriginal) {
        continue;
      }
      const metrics = this.geometry.computeMetrics(normalizedOriginal.coords);
      valid.push({
        id: String(rec.id),
        originalParcel: normalizedOriginal,
        originalAreaM2:
          typeof rec.originalAreaM2 === 'number' && Number.isFinite(rec.originalAreaM2)
            ? rec.originalAreaM2
            : metrics.areaM2,
        originalPerimeterM:
          typeof rec.originalPerimeterM === 'number' && Number.isFinite(rec.originalPerimeterM)
            ? rec.originalPerimeterM
            : metrics.perimeterM,
        childParcelIds: Array.isArray(rec.childParcelIds)
          ? rec.childParcelIds.map((id) => String(id))
          : [],
        childNames: Array.isArray(rec.childNames)
          ? rec.childNames.map((name) => String(name))
          : [],
        rootParcelId: String(rec.rootParcelId || normalizedOriginal.id),
        splitAt: String(rec.splitAt || new Date().toISOString()),
      });
    }

    this._parcelHistory.set(valid);
  }

  private persistHistory(): void {
    this.storage.setItem(MAP_CONFIG.historyStorageKey, this._parcelHistory());
  }

  private pushUndoSnapshot(label: string): void {
    const snapshot: WorkspaceSnapshot = {
      label,
      parcels: this.cloneParcels(this._parcels()),
      history: this.cloneHistory(this._parcelHistory()),
      selectedParcelId: this._selectedParcelId(),
    };
    this._undoStack.update((stack) => [...stack.slice(-(MAX_UNDO_STEPS - 1)), snapshot]);
    this._redoStack.set([]);
  }

  private restoreSnapshot(snapshot: WorkspaceSnapshot): void {
    const parcels = this.cloneParcels(snapshot.parcels);
    const history = this.cloneHistory(snapshot.history);
    this._parcels.set(parcels);
    this._parcelHistory.set(history);
    this._selectedSubQuadrantCode.set(null);
    this._highlightedHistoryId.set(null);
    this.persist();
    this.persistHistory();

    const targetId =
      snapshot.selectedParcelId && parcels.some((p) => p.id === snapshot.selectedParcelId)
        ? snapshot.selectedParcelId
        : parcels[0]?.id ?? null;
    this.selectParcel(targetId, false);
  }

  private clearTransientModes(): void {
    if (this._editingParcelId()) {
      this.clearGeometryEditState();
    }
    if (this._splittingParcelId()) {
      this.clearParcelSplitState();
    }
    if (this._isMeasuring()) {
      this.clearMeasureState();
    }
    this._mapCommand$.next({ type: 'stopAnimation' });
  }

  private cloneParcels(list: Parcel[]): Parcel[] {
    return list.map((item) => ({
      ...item,
      coords: item.coords.map((pt): LngLat => [pt[0], pt[1]]),
      ...(item.subQuadrants
        ? {
            subQuadrants: Object.fromEntries(
              Object.entries(item.subQuadrants).map(([k, v]) => [k, { ...v }])
            ),
          }
        : {}),
      ...(item.origin ? { origin: { ...item.origin } } : {}),
      ...(item.photos ? { photos: item.photos.map((photo) => ({ ...photo })) } : {}),
    }));
  }

  private cloneHistory(list: ParcelHistoryRecord[]): ParcelHistoryRecord[] {
    return list.map((rec) => ({
      ...rec,
      originalParcel: this.cloneParcels([rec.originalParcel])[0],
      childParcelIds: [...rec.childParcelIds],
      childNames: [...rec.childNames],
    }));
  }

  private persist(): boolean {
    return this.storage.setItem(MAP_CONFIG.storageKey, this._parcels());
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
