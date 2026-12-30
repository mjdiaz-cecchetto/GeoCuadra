import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import { Observable, Subscription } from 'rxjs';
import { BaseMapLayerId, MAP_CONFIG } from '@core/config/map.config';
import { GpsPosition } from '@core/services/geolocation.service';
import { BottomSheetSnap } from '@shared/index';
import {
  AnimSpeed,
  LatLngTuple,
  LngLat,
  MapCommand,
  Parcel,
  SUB_QUADRANT_STATUS_MAP,
  SearchPin,
  SplitPieceDraft,
  SubQuadrantStatus,
} from '../../models/parcel.model';
import { ParcelGeometryService } from '../../services/parcel-geometry.service';
import { MapAnimationController } from './controllers/map-animation.controller';
import { MapBaseOverlaysController } from './controllers/map-base-overlays.controller';
import { MapMeasureController } from './controllers/map-measure.controller';

interface ParcelLayerEntry {
  polygon: L.Polygon;
  gridLayer: L.LayerGroup;
  labelMarker: L.Marker;
}

export interface CursorUpdateEvent {
  coord: LngLat | null;
  snappingToStart: boolean;
}

const DESKTOP_SNAP_RADIUS_PX = 22;
const TOUCH_SNAP_RADIUS_PX = 36;

@Component({
  selector: 'app-parcel-map',
  standalone: true,
  templateUrl: './parcel-map.component.html',
  styleUrl: './parcel-map.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParcelMapComponent implements AfterViewInit, OnDestroy {
  private readonly ngZone = inject(NgZone);
  private readonly geometry = inject(ParcelGeometryService);

  private readonly mapContainer = viewChild.required<ElementRef<HTMLDivElement>>('mapContainer');

  readonly parcels = input<Parcel[]>([]);
  readonly selectedParcelId = input<string | null>(null);
  readonly selectedSubQuadrantCode = input<string | null>(null);
  readonly editingParcelId = input<string | null>(null);
  readonly editingCoords = input<LngLat[]>([]);
  readonly activeEditVertexIndex = input<number | null>(null);
  readonly splittingParcelId = input<string | null>(null);
  readonly splitPieces = input<SplitPieceDraft[]>([]);
  readonly cutLineCoords = input<LngLat[]>([]);
  readonly highlightedHistoryParcel = input<Parcel | null>(null);
  readonly searchPin = input<SearchPin | null>(null);
  readonly isMeasuring = input<boolean>(false);
  readonly measureCoords = input<LngLat[]>([]);
  readonly isDrawing = input<boolean>(false);
  readonly draftCoords = input<LngLat[]>([]);
  readonly showGrid = input<boolean>(true);
  readonly animSpeed = input<AnimSpeed>(1);
  readonly baseLayer = input<BaseMapLayerId>(MAP_CONFIG.defaultBaseLayer);
  readonly gpsPosition = input<GpsPosition | null>(null);
  readonly sheetSnap = input<BottomSheetSnap>('half');
  readonly showCenterReticle = input<boolean>(false);
  readonly reticleSnapping = input<boolean>(false);
  readonly reticleCrossing = input<boolean>(false);
  readonly commands$ = input<Observable<MapCommand> | null>(null);

  readonly isDarkBaseLayer = computed(
    () => this.baseLayer() === 'satellite' || this.baseLayer() === 'hybrid'
  );
  readonly nextDraftVertexNumber = computed(() => this.draftCoords().length + 1);

  readonly mapClick = output<LngLat>();
  readonly closeOnStart = output<void>();
  readonly cursorMove = output<CursorUpdateEvent>();
  readonly zoomChange = output<number>();
  readonly parcelSelect = output<string>();
  readonly subQuadrantSelect = output<{ parcelId: string; code: string }>();
  readonly editVertexSelect = output<number>();
  readonly editVertexMove = output<{ index: number; coord: LngLat }>();
  readonly editVertexInsert = output<{ afterIndex: number; coord: LngLat }>();
  readonly editVertexRemove = output<number>();
  readonly splitMapClick = output<LngLat>();
  readonly measureMapClick = output<LngLat>();
  readonly animationFinished = output<string>();

  private map: L.Map | null = null;
  private baseOverlays: MapBaseOverlaysController | null = null;
  private animator: MapAnimationController | null = null;
  private measureCtrl: MapMeasureController | null = null;

  private editGroup: L.LayerGroup | null = null;
  private editAuxGroup: L.LayerGroup | null = null;
  private editPolygon: L.Polygon | null = null;
  private editVertexMarkers: L.Marker[] = [];
  private liveEditCoords: LngLat[] = [];
  private isDraggingEditVertex = false;
  private lastEditMoveEmitTs = 0;

  private splitGroup: L.LayerGroup | null = null;
  private splitRubberBandGroup: L.LayerGroup | null = null;
  private draftGroup: L.LayerGroup | null = null;
  private rubberBandGroup: L.LayerGroup | null = null;
  private startVertexMarker: L.Marker | null = null;

  private readonly parcelLayers = new Map<string, ParcelLayerEntry>();

  private commandSub: Subscription | null = null;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;
  private lastCursorLatLng: L.LatLng | null = null;
  private lastSnappingState = false;
  private lastCursorEmitTs = 0;

  constructor() {
    effect(() => {
      const coords = this.draftCoords();
      const drawing = this.isDrawing();
      const reticle = this.showCenterReticle();
      if (this.map) {
        this.renderDraft(coords);
        if (!drawing || coords.length === 0) {
          this.clearRubberBand();
        } else if (reticle) {
          this.syncCenterReticlePreview();
        } else if (this.lastCursorLatLng) {
          const snap =
            coords.length >= 3 && this.isNearStartVertex(this.lastCursorLatLng, coords);
          this.updateRubberBand(this.lastCursorLatLng, snap);
          this.setStartPinSnapClass(snap);
        }
      }
    });

    effect(() => {
      const list = this.parcels();
      const selectedId = this.selectedParcelId();
      const selectedSubCode = this.selectedSubQuadrantCode();
      const editingId = this.editingParcelId();
      const splittingId = this.splittingParcelId();
      const drawing = this.isDrawing();
      const measuring = this.isMeasuring();
      const displayGrid = this.showGrid();
      const darkBase = this.isDarkBaseLayer();
      if (this.map) {
        this.syncParcelLayers(
          list,
          selectedId,
          selectedSubCode,
          editingId,
          splittingId,
          drawing || measuring,
          displayGrid,
          darkBase
        );
      }
    });

    effect(() => {
      const editingId = this.editingParcelId();
      const coords = this.editingCoords();
      const activeIdx = this.activeEditVertexIndex();
      const displayGrid = this.showGrid();
      const darkBase = this.isDarkBaseLayer();
      const parcels = this.parcels();
      if (this.map) {
        this.syncEditGeometryLayer(editingId, coords, activeIdx, displayGrid, darkBase, parcels);
      }
    });

    effect(() => {
      const splittingId = this.splittingParcelId();
      const pieces = this.splitPieces();
      const cutCoords = this.cutLineCoords();
      const darkBase = this.isDarkBaseLayer();
      if (this.map) {
        this.renderSplitLayers(splittingId, pieces, cutCoords, darkBase);
        if (!splittingId) {
          this.splitRubberBandGroup?.clearLayers();
        } else if (this.lastCursorLatLng) {
          this.updateSplitRubberBand(this.lastCursorLatLng);
        }
      }
    });

    effect(() => {
      const measuring = this.isMeasuring();
      const coords = this.measureCoords();
      const darkBase = this.isDarkBaseLayer();
      if (this.measureCtrl) {
        this.measureCtrl.render(measuring, coords, darkBase);
        if (measuring && this.lastCursorLatLng) {
          this.measureCtrl.updateRubberBand(true, coords, this.lastCursorLatLng, darkBase);
        }
      }
    });

    effect(() => {
      const historyParcel = this.highlightedHistoryParcel();
      this.baseOverlays?.renderHistoryOverlay(historyParcel);
    });

    effect(() => {
      const pin = this.searchPin();
      this.baseOverlays?.renderSearchPin(pin);
    });

    effect(() => {
      const layer = this.baseLayer();
      this.baseOverlays?.applyBaseLayer(layer);
    });

    effect(() => {
      const pos = this.gpsPosition();
      this.baseOverlays?.renderGpsPosition(pos);
    });
  }

  ngAfterViewInit(): void {
    this.initMap();
    this.baseOverlays?.applyBaseLayer(this.baseLayer());
    this.baseOverlays?.renderHistoryOverlay(this.highlightedHistoryParcel());
    this.baseOverlays?.renderSearchPin(this.searchPin());
    this.baseOverlays?.renderGpsPosition(this.gpsPosition());
    this.measureCtrl?.render(this.isMeasuring(), this.measureCoords(), this.isDarkBaseLayer());
    this.renderDraft(this.draftCoords());
    this.syncParcelLayers(
      this.parcels(),
      this.selectedParcelId(),
      this.selectedSubQuadrantCode(),
      this.editingParcelId(),
      this.splittingParcelId(),
      this.isDrawing() || this.isMeasuring(),
      this.showGrid(),
      this.isDarkBaseLayer()
    );
    this.syncEditGeometryLayer(
      this.editingParcelId(),
      this.editingCoords(),
      this.activeEditVertexIndex(),
      this.showGrid(),
      this.isDarkBaseLayer(),
      this.parcels()
    );
    this.renderSplitLayers(
      this.splittingParcelId(),
      this.splitPieces(),
      this.cutLineCoords(),
      this.isDarkBaseLayer()
    );

    const commands = this.commands$();
    if (commands) {
      this.commandSub = commands.subscribe((command) => this.handleCommand(command));
    }

    this.resizeTimer = setTimeout(() => {
      this.map?.invalidateSize();
      if (this.parcels().length > 0 && !this.selectedParcelId()) {
        this.centerOnAllParcels();
      }
    }, 120);
  }

  ngOnDestroy(): void {
    if (this.resizeTimer) {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }

    this.commandSub?.unsubscribe();
    this.animator?.destroy();
    this.measureCtrl?.destroy();
    this.baseOverlays?.destroy();

    if (this.map) {
      this.map.remove();
      this.map = null;
    }
    this.parcelLayers.clear();
  }

  private initMap(): void {
    const containerEl = this.mapContainer().nativeElement;

    this.map = L.map(containerEl, {
      zoomControl: false,
      attributionControl: true,
      tapTolerance: 18,
    }).setView(MAP_CONFIG.defaultCenter, MAP_CONFIG.defaultZoom);

    this.baseOverlays = new MapBaseOverlaysController(this.map, this.geometry);
    this.measureCtrl = new MapMeasureController(this.map, this.geometry);
    this.animator = new MapAnimationController(this.map, this.ngZone, this.geometry, {
      getSpeed: () => this.animSpeed(),
      getShowGrid: () => this.showGrid(),
      isDarkBase: () => this.isDarkBaseLayer(),
      getParcelById: (id) => this.parcels().find((item) => item.id === id),
      setParcelFillOpacity: (parcelId, opacity) => {
        this.parcelLayers.get(parcelId)?.polygon.setStyle({ fillOpacity: opacity });
      },
      rerenderParcel: (parcel) => {
        this.renderParcelOnMap(
          parcel,
          parcel.id === this.selectedParcelId(),
          parcel.id === this.selectedParcelId() ? this.selectedSubQuadrantCode() : null,
          this.isInteractionLocked(),
          this.showGrid()
        );
      },
      spawnRipple: (latLng, variant) => this.baseOverlays?.spawnRipple(latLng, variant),
      onFinished: (name) => this.animationFinished.emit(name),
    });

    this.editGroup = L.layerGroup().addTo(this.map);
    this.editAuxGroup = L.layerGroup().addTo(this.map);
    this.splitGroup = L.layerGroup().addTo(this.map);
    this.splitRubberBandGroup = L.layerGroup().addTo(this.map);
    this.draftGroup = L.layerGroup().addTo(this.map);
    this.rubberBandGroup = L.layerGroup().addTo(this.map);

    this.ngZone.runOutsideAngular(() => {
      this.map?.on('mousemove', (event: L.LeafletMouseEvent) => {
        if (this.showCenterReticle()) {
          return;
        }
        this.handleMouseMove(event.latlng);
      });

      this.map?.on('mouseout', () => {
        this.lastCursorLatLng = null;
        this.splitRubberBandGroup?.clearLayers();
        this.measureCtrl?.clearRubberBand();
        if (!this.showCenterReticle()) {
          this.clearRubberBand();
          const center = this.map?.getCenter();
          this.emitCursorUpdate(center ? [center.lng, center.lat] : null, false, true);
        }
      });

      this.map?.on('move', () => {
        if (!this.map) {
          return;
        }
        if (this.showCenterReticle() || !this.lastCursorLatLng) {
          this.syncCenterReticlePreview();
        }
      });

      this.map?.on('zoomend', () => {
        const z = this.map?.getZoom();
        if (typeof z === 'number') {
          this.ngZone.run(() => this.zoomChange.emit(z));
        }
      });
    });

    this.map.on('click', (event: L.LeafletMouseEvent) => {
      if (this.isMeasuring()) {
        this.baseOverlays?.spawnRipple([event.latlng.lat, event.latlng.lng], 'indigo');
        this.ngZone.run(() => {
          this.measureMapClick.emit([event.latlng.lng, event.latlng.lat]);
        });
        return;
      }

      if (this.splittingParcelId()) {
        const snapped = this.resolveSplitSnapCoord(event.latlng);
        const finalCoord = snapped.coord;
        this.baseOverlays?.spawnRipple([finalCoord[1], finalCoord[0]], 'indigo');
        this.ngZone.run(() => {
          this.splitMapClick.emit(finalCoord);
        });
        return;
      }

      if (!this.isDrawing()) {
        return;
      }

      const coords = this.draftCoords();
      if (coords.length >= 3 && this.isNearStartVertex(event.latlng, coords)) {
        this.triggerCloseOnStart(coords[0]);
        return;
      }

      // En modo Mira móvil evitamos vértices accidentales al tocar el mapa;
      // el usuario mueve/hace zoom libremente y fija el punto desde el dock.
      if (this.showCenterReticle()) {
        return;
      }

      const isFirst = coords.length === 0;
      this.baseOverlays?.spawnRipple(
        [event.latlng.lat, event.latlng.lng],
        isFirst ? 'indigo' : 'coral'
      );
      this.emitCursorUpdate([event.latlng.lng, event.latlng.lat], false, true);
      this.ngZone.run(() => {
        this.mapClick.emit([event.latlng.lng, event.latlng.lat]);
      });
    });
  }

  private isInteractionLocked(): boolean {
    return (
      this.isDrawing() ||
      this.isMeasuring() ||
      this.editingParcelId() !== null ||
      this.splittingParcelId() !== null
    );
  }

  private syncCenterReticlePreview(): void {
    if (!this.map) {
      return;
    }

    const center = this.map.getCenter();
    const coords = this.draftCoords();
    const drawing = this.isDrawing();
    const reticle = this.showCenterReticle();
    const snapping =
      drawing && reticle && coords.length >= 3 && this.isNearStartVertex(center, coords);

    if (drawing && reticle && coords.length >= 1) {
      this.updateRubberBand(center, snapping);
      this.setStartPinSnapClass(snapping);
    }

    if (snapping && !this.lastSnappingState) {
      this.triggerHaptic(10);
    }

    this.emitCursorUpdate([center.lng, center.lat], snapping, snapping !== this.lastSnappingState);
    this.lastSnappingState = snapping;
  }

  private handleMouseMove(latlng: L.LatLng): void {
    this.lastCursorLatLng = latlng;

    if (this.isMeasuring()) {
      this.clearRubberBand();
      this.splitRubberBandGroup?.clearLayers();
      this.measureCtrl?.updateRubberBand(
        true,
        this.measureCoords(),
        latlng,
        this.isDarkBaseLayer()
      );
      this.emitCursorUpdate([latlng.lng, latlng.lat], false, false);
      return;
    }

    this.measureCtrl?.clearRubberBand();

    if (this.splittingParcelId()) {
      this.clearRubberBand();
      this.updateSplitRubberBand(latlng);
      this.emitCursorUpdate([latlng.lng, latlng.lat], false, false);
      return;
    }

    this.splitRubberBandGroup?.clearLayers();
    const coords = this.draftCoords();
    const drawing = this.isDrawing();
    const snapping = drawing && coords.length >= 3 && this.isNearStartVertex(latlng, coords);

    if (drawing && coords.length >= 1) {
      this.updateRubberBand(latlng, snapping);
    } else {
      this.clearRubberBand();
    }

    this.setStartPinSnapClass(snapping);
    this.emitCursorUpdate([latlng.lng, latlng.lat], snapping, snapping !== this.lastSnappingState);
    this.lastSnappingState = snapping;
  }

  private emitCursorUpdate(
    coord: LngLat | null,
    snappingToStart: boolean,
    force = false
  ): void {
    const now = performance.now();
    if (!force && now - this.lastCursorEmitTs < 36) {
      return;
    }
    this.lastCursorEmitTs = now;
    this.ngZone.run(() => {
      this.cursorMove.emit({ coord, snappingToStart });
    });
  }

  private getSnapRadiusPx(): number {
    const isCoarse =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900);
    return isCoarse ? TOUCH_SNAP_RADIUS_PX : DESKTOP_SNAP_RADIUS_PX;
  }

  private isNearStartVertex(latlng: L.LatLng, coords: LngLat[]): boolean {
    if (!this.map || coords.length < 3) {
      return false;
    }
    const startPoint = this.map.latLngToContainerPoint([coords[0][1], coords[0][0]]);
    const cursorPoint = this.map.latLngToContainerPoint(latlng);
    return startPoint.distanceTo(cursorPoint) <= this.getSnapRadiusPx();
  }

  private triggerCloseOnStart(startCoord: LngLat): void {
    this.clearRubberBand();
    this.triggerHaptic(16);
    this.baseOverlays?.spawnRipple([startCoord[1], startCoord[0]], 'emerald');
    this.ngZone.run(() => {
      this.closeOnStart.emit();
    });
  }

  private markVertexAtMapCenter(): void {
    if (!this.map || !this.isDrawing()) {
      return;
    }

    const center = this.map.getCenter();
    const coords = this.draftCoords();
    if (coords.length >= 3 && this.isNearStartVertex(center, coords)) {
      this.triggerCloseOnStart(coords[0]);
      return;
    }

    const isFirst = coords.length === 0;
    this.triggerHaptic(12);
    this.baseOverlays?.spawnRipple([center.lat, center.lng], isFirst ? 'indigo' : 'coral');
    this.emitCursorUpdate([center.lng, center.lat], false, true);
    this.ngZone.run(() => {
      this.mapClick.emit([center.lng, center.lat]);
    });
  }

  private triggerHaptic(durationMs: number): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(durationMs);
      }
    } catch {
      // Ignoramos si el navegador bloquea vibración
    }
  }

  private setStartPinSnapClass(snapping: boolean): void {
    const el = this.startVertexMarker?.getElement();
    const pin = el?.querySelector('.vertex-pin--start');
    if (pin) {
      pin.classList.toggle('vertex-pin--snap', snapping);
    }
  }

  private updateRubberBand(cursorLatLng: L.LatLng, snapping = false): void {
    if (!this.rubberBandGroup) {
      return;
    }

    const coords = this.draftCoords();
    if (!this.isDrawing() || coords.length === 0) {
      this.rubberBandGroup.clearLayers();
      return;
    }

    this.rubberBandGroup.clearLayers();

    const lastVertex = coords[coords.length - 1];
    const startVertex = coords[0];
    const targetLngLat: LngLat = snapping
      ? startVertex
      : [cursorLatLng.lng, cursorLatLng.lat];

    const lastLatLng: LatLngTuple = [lastVertex[1], lastVertex[0]];
    const targetLatLng: LatLngTuple = [targetLngLat[1], targetLngLat[0]];
    const startLatLng: LatLngTuple = [startVertex[1], startVertex[0]];

    if (coords.length >= 2) {
      const previewLngLats: LngLat[] = snapping ? coords : [...coords, targetLngLat];
      const previewCoords: LatLngTuple[] = previewLngLats.map((c) => [c[1], c[0]]);
      const crossings = this.geometry.findSelfIntersections(previewLngLats);
      const hasCrossing = crossings.length > 0;

      L.polygon(previewCoords, {
        stroke: false,
        fillColor: hasCrossing ? '#EF4444' : snapping ? '#10B981' : '#5E5CE6',
        fillOpacity: hasCrossing ? 0.24 : snapping ? 0.2 : 0.1,
        interactive: false,
      }).addTo(this.rubberBandGroup);

      if (!snapping) {
        L.polyline([targetLatLng, startLatLng], {
          color: hasCrossing ? '#EF4444' : this.isDarkBaseLayer() ? '#C7D2FE' : '#5E5CE6',
          weight: hasCrossing ? 2.6 : this.isDarkBaseLayer() ? 2.2 : 2,
          opacity: hasCrossing ? 0.9 : this.isDarkBaseLayer() ? 0.85 : 0.65,
          dashArray: '4 7',
          className: 'closing-guide-line',
          interactive: false,
        }).addTo(this.rubberBandGroup);
      }

      crossings.forEach((pt) => {
        L.marker([pt[1], pt[0]], {
          interactive: false,
          zIndexOffset: 940,
          icon: L.divIcon({
            className: 'custom-div-icon',
            html: '<div class="self-intersection-pin" title="Bordes cruzados">!</div>',
            iconSize: [0, 0],
          }),
        }).addTo(this.rubberBandGroup!);
      });
    }

    L.polyline([lastLatLng, targetLatLng], {
      color: snapping ? '#10B981' : '#FF3B5C',
      weight: snapping ? 4 : 3.2,
      opacity: 0.95,
      dashArray: snapping ? '10 6' : '7 7',
      className: snapping ? 'rubber-band-line rubber-band-line--snap' : 'rubber-band-line',
      interactive: false,
    }).addTo(this.rubberBandGroup);

    const segDistM = this.geometry.computeSegmentDistanceM(lastVertex, targetLngLat);
    const bearingDeg = Math.round(this.geometry.computeBearingDeg(lastVertex, targetLngLat));
    const midLatLng: LatLngTuple = [
      (lastLatLng[0] + targetLatLng[0]) / 2,
      (lastLatLng[1] + targetLatLng[1]) / 2,
    ];

    const distText =
      segDistM >= 1000
        ? `${(segDistM / 1000).toFixed(2)} km`
        : `${segDistM < 100 ? segDistM.toFixed(1) : segDistM.toFixed(0)} m`;

    const pillText = snapping
      ? `Cerrar en P1 · ${distText}`
      : `${distText} · ${bearingDeg}°`;

    L.marker(midLatLng, {
      interactive: false,
      zIndexOffset: 700,
      icon: L.divIcon({
        className: 'custom-div-icon',
        html: `<div class="cursor-live-pill ${snapping ? 'cursor-live-pill--snap' : ''}">${pillText}</div>`,
        iconSize: [0, 0],
      }),
    }).addTo(this.rubberBandGroup);

    if (!snapping && !this.showCenterReticle()) {
      L.marker(targetLatLng, {
        interactive: false,
        zIndexOffset: 650,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: '<div class="cursor-crosshair-dot"></div>',
          iconSize: [0, 0],
        }),
      }).addTo(this.rubberBandGroup);
    }
  }

  private clearRubberBand(): void {
    this.rubberBandGroup?.clearLayers();
    this.setStartPinSnapClass(false);
    this.lastSnappingState = false;
  }

  private handleCommand(command: MapCommand): void {
    switch (command.type) {
      case 'centerAll':
        this.centerOnAllParcels();
        break;
      case 'focusParcel':
        this.focusParcel(command.parcelId);
        break;
      case 'focusCoordinate':
        this.focusCoordinate(command.lat, command.lng, command.zoom, command.ripple);
        break;
      case 'zoomIn':
        this.map?.zoomIn();
        break;
      case 'zoomOut':
        this.map?.zoomOut();
        break;
      case 'addCenterVertex':
        this.markVertexAtMapCenter();
        break;
      case 'startAnimation':
        this.animator?.start(command.parcel, command.revealAfter);
        break;
      case 'stopAnimation':
        this.animator?.stop(command.parcelId);
        break;
    }
  }

  private focusCoordinate(
    lat: number,
    lng: number,
    zoom?: number,
    ripple?: 'indigo' | 'coral' | 'emerald'
  ): void {
    if (!this.map) {
      return;
    }
    const targetZoom = typeof zoom === 'number' ? zoom : Math.max(this.map.getZoom(), 17);
    this.map.flyTo([lat, lng], Math.min(targetZoom, MAP_CONFIG.maxZoom), {
      duration: 0.65,
    });
    if (ripple) {
      this.baseOverlays?.spawnRipple([lat, lng], ripple);
    }
  }

  private renderDraft(coords: LngLat[]): void {
    if (!this.draftGroup) {
      return;
    }

    this.draftGroup.clearLayers();
    this.startVertexMarker = null;

    const latLngs: LatLngTuple[] = coords.map((c) => [c[1], c[0]]);

    if (latLngs.length >= 2) {
      L.polyline(latLngs, {
        color: '#FF3B5C',
        weight: 4,
        dashArray: '8 6',
        className: 'draft-line-animated',
        interactive: false,
      }).addTo(this.draftGroup);

      for (let i = 1; i < coords.length; i++) {
        const segM = this.geometry.computeSegmentDistanceM(coords[i - 1], coords[i]);
        const mid: LatLngTuple = [
          (latLngs[i - 1][0] + latLngs[i][0]) / 2,
          (latLngs[i - 1][1] + latLngs[i][1]) / 2,
        ];
        const label =
          segM >= 1000
            ? `${(segM / 1000).toFixed(2)} km`
            : `${segM < 100 ? segM.toFixed(1) : segM.toFixed(0)} m`;

        L.marker(mid, {
          interactive: false,
          zIndexOffset: 500,
          icon: L.divIcon({
            className: 'custom-div-icon',
            html: `<div class="segment-distance-pill">${label}</div>`,
            iconSize: [0, 0],
          }),
        }).addTo(this.draftGroup);
      }
    }

    const draftCrossings = this.geometry.findSelfIntersections(coords);
    draftCrossings.forEach((pt) => {
      L.marker([pt[1], pt[0]], {
        interactive: false,
        zIndexOffset: 930,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: '<div class="self-intersection-pin" title="Bordes cruzados">!</div>',
          iconSize: [0, 0],
        }),
      }).addTo(this.draftGroup!);
    });

    const canClose = coords.length >= 3 && draftCrossings.length === 0;
    latLngs.forEach((ll, idx) => {
      const isStart = idx === 0;
      const classes = [
        'vertex-pin',
        isStart ? 'vertex-pin--start' : '',
        isStart && canClose ? 'vertex-pin--closable' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const marker = L.marker(ll, {
        interactive: isStart && canClose,
        zIndexOffset: isStart ? 850 : 600,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: `<div class="${classes}">P${idx + 1}</div>`,
          iconSize: [0, 0],
        }),
      }).addTo(this.draftGroup!);

      if (isStart) {
        this.startVertexMarker = marker;
        if (canClose) {
          marker.on('mouseover', () => {
            this.setStartPinSnapClass(true);
            this.updateRubberBand(L.latLng(coords[0][1], coords[0][0]), true);
            this.emitCursorUpdate(coords[0], true, true);
          });
          marker.on('click', (ev: L.LeafletMouseEvent) => {
            L.DomEvent.stopPropagation(ev);
            this.triggerCloseOnStart(coords[0]);
          });
        }
      }
    });
  }

  private syncParcelLayers(
    list: Parcel[],
    selectedId: string | null,
    selectedSubCode: string | null,
    editingId: string | null,
    splittingId: string | null,
    isMapModeActive: boolean,
    displayGrid: boolean,
    darkBase: boolean
  ): void {
    if (!this.map) {
      return;
    }

    const activeIds = new Set(list.map((p) => p.id));
    Array.from(this.parcelLayers.keys()).forEach((id) => {
      if (!activeIds.has(id)) {
        this.removeParcelLayer(id);
      }
    });

    list.forEach((parcel) => {
      if (parcel.id === editingId || parcel.id === splittingId) {
        this.removeParcelLayer(parcel.id);
        return;
      }
      this.renderParcelOnMap(
        parcel,
        parcel.id === selectedId,
        parcel.id === selectedId ? selectedSubCode : null,
        isMapModeActive || editingId !== null || splittingId !== null,
        displayGrid,
        darkBase
      );
    });
  }

  private renderParcelOnMap(
    parcel: Parcel,
    isSelected: boolean,
    selectedSubCode: string | null,
    disableSubQuadrantInteraction: boolean,
    displayGrid: boolean,
    darkBase = this.isDarkBaseLayer()
  ): void {
    if (!this.map) {
      return;
    }

    this.removeParcelLayer(parcel.id);

    const latLngs: L.LatLngExpression[] = parcel.coords.map((c) => [c[1], c[0]]);
    const isAnimatingThis = this.animator?.getHiddenParcelId() === parcel.id;

    const polygon = L.polygon(latLngs, {
      color: parcel.color || MAP_CONFIG.defaultParcelColor,
      weight: isSelected ? (darkBase ? 4 : 3.5) : darkBase ? 2.5 : 2,
      fillColor: parcel.color || MAP_CONFIG.defaultParcelColor,
      fillOpacity: isAnimatingThis
        ? 0.06
        : isSelected
          ? darkBase
            ? 0.24
            : 0.18
          : darkBase
            ? 0.18
            : 0.14,
    }).addTo(this.map);

    polygon.on('click', () => {
      if (this.isInteractionLocked()) {
        return;
      }
      this.ngZone.run(() => {
        this.parcelSelect.emit(parcel.id);
      });
    });

    const gridLayer = L.layerGroup();
    const shouldRenderGrid = isSelected && displayGrid && !isAnimatingThis;
    if (shouldRenderGrid) {
      const cells = this.geometry.buildSubQuadrants(
        parcel.coords,
        parcel.gridCols || MAP_CONFIG.defaultGridCols,
        parcel.gridRows || MAP_CONFIG.defaultGridRows
      );

      if (cells.length > 0) {
        const savedMap = parcel.subQuadrants ?? {};
        cells.forEach((cell) => {
          const status: SubQuadrantStatus = savedMap[cell.code]?.status ?? 'Pendiente';
          const statusMeta = SUB_QUADRANT_STATUS_MAP[status];
          const isCellSelected = isSelected && selectedSubCode === cell.code;
          const cellLatLngs: LatLngTuple[] = cell.coords.map((pt) => [pt[1], pt[0]]);

          const cellPoly = L.polygon(cellLatLngs, {
            color: isCellSelected
              ? darkBase
                ? '#FFFFFF'
                : '#141326'
              : darkBase
                ? '#E0E7FF'
                : '#5E5CE6',
            weight: isCellSelected ? 2.8 : darkBase ? 1.4 : 1.2,
            opacity: isCellSelected ? 1 : darkBase ? 0.85 : 0.72,
            dashArray: isCellSelected ? undefined : '4 4',
            fillColor: statusMeta.color,
            fillOpacity:
              status === 'Pendiente'
                ? isCellSelected
                  ? 0.2
                  : 0.01
                : isCellSelected
                  ? Math.min(0.55, statusMeta.fillOpacity + 0.14)
                  : statusMeta.fillOpacity,
            interactive: !disableSubQuadrantInteraction,
          }).addTo(gridLayer);

          if (!disableSubQuadrantInteraction) {
            cellPoly.on('click', (ev: L.LeafletMouseEvent) => {
              L.DomEvent.stopPropagation(ev);
              this.ngZone.run(() => {
                this.subQuadrantSelect.emit({ parcelId: parcel.id, code: cell.code });
              });
            });
          }

          if (isSelected) {
            L.marker(cell.centroid, {
              interactive: false,
              zIndexOffset: isCellSelected ? 450 : 250,
              icon: L.divIcon({
                className: 'custom-div-icon',
                html: `<div class="subquadrant-badge ${isCellSelected ? 'subquadrant-badge--selected' : ''}"><span class="subquadrant-badge__dot" style="background:${statusMeta.color}"></span><span>${cell.code}</span></div>`,
                iconSize: [0, 0],
              }),
            }).addTo(gridLayer);
          }
        });
      }
      gridLayer.addTo(this.map);
    }

    const labelPos = this.geometry.getLabelLatLng(parcel.coords);
    const showMainLabel = !(
      isSelected &&
      shouldRenderGrid &&
      (parcel.gridCols > 1 || parcel.gridRows > 1)
    );
    const labelMarker = L.marker(labelPos, {
      interactive: false,
      opacity: showMainLabel ? 1 : 0,
      icon: L.divIcon({
        className: 'custom-div-icon',
        html: `<div class="parcel-label">${this.escapeHtml(parcel.name)}</div>`,
        iconSize: [0, 0],
      }),
    }).addTo(this.map);

    this.parcelLayers.set(parcel.id, { polygon, gridLayer, labelMarker });
  }

  private syncEditGeometryLayer(
    editingId: string | null,
    coords: LngLat[],
    activeVertexIdx: number | null,
    displayGrid: boolean,
    darkBase: boolean,
    parcels: Parcel[]
  ): void {
    if (!this.editGroup || !this.editAuxGroup) {
      return;
    }

    if (!editingId || coords.length < 3) {
      this.clearEditLayers();
      return;
    }

    const parcel = parcels.find((item) => item.id === editingId);
    if (!parcel) {
      this.clearEditLayers();
      return;
    }

    if (this.isDraggingEditVertex) {
      this.updateActiveEditPinClass(activeVertexIdx);
      return;
    }

    this.clearEditLayers();
    this.liveEditCoords = coords.map((pt): LngLat => [pt[0], pt[1]]);
    const latLngs: LatLngTuple[] = this.liveEditCoords.map((pt) => [pt[1], pt[0]]);

    this.editPolygon = L.polygon(latLngs, {
      color: parcel.color || MAP_CONFIG.defaultParcelColor,
      weight: darkBase ? 4 : 3.5,
      dashArray: '8 5',
      fillColor: parcel.color || MAP_CONFIG.defaultParcelColor,
      fillOpacity: darkBase ? 0.3 : 0.22,
      interactive: false,
    }).addTo(this.editGroup);

    this.rebuildEditAuxLayers(parcel, displayGrid, darkBase);

    this.liveEditCoords.forEach((coord, idx) => {
      const isActive = idx === activeVertexIdx;
      const marker = L.marker([coord[1], coord[0]], {
        draggable: true,
        zIndexOffset: isActive ? 920 : 840,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: `<div class="edit-vertex-pin ${isActive ? 'edit-vertex-pin--active' : ''}">P${idx + 1}</div>`,
          iconSize: [0, 0],
        }),
      }).addTo(this.editGroup!);

      marker.on('click', (ev: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(ev);
        this.ngZone.run(() => {
          this.editVertexSelect.emit(idx);
        });
      });

      marker.on('contextmenu', (ev: L.LeafletMouseEvent) => {
        L.DomEvent.preventDefault(ev.originalEvent);
        L.DomEvent.stopPropagation(ev);
        this.ngZone.run(() => {
          this.editVertexRemove.emit(idx);
        });
      });

      this.ngZone.runOutsideAngular(() => {
        marker.on('dragstart', () => {
          this.isDraggingEditVertex = true;
          this.ngZone.run(() => {
            this.editVertexSelect.emit(idx);
          });
        });

        marker.on('drag', () => {
          const ll = marker.getLatLng();
          this.liveEditCoords[idx] = [ll.lng, ll.lat];
          this.editPolygon?.setLatLngs(
            this.liveEditCoords.map((pt): LatLngTuple => [pt[1], pt[0]])
          );
          this.rebuildEditAuxLayers(parcel, this.showGrid(), this.isDarkBaseLayer());

          const now = performance.now();
          if (now - this.lastEditMoveEmitTs >= 40) {
            this.lastEditMoveEmitTs = now;
            this.ngZone.run(() => {
              this.editVertexMove.emit({ index: idx, coord: [ll.lng, ll.lat] });
            });
          }
        });

        marker.on('dragend', () => {
          const ll = marker.getLatLng();
          this.liveEditCoords[idx] = [ll.lng, ll.lat];
          this.isDraggingEditVertex = false;
          this.ngZone.run(() => {
            this.editVertexMove.emit({ index: idx, coord: [ll.lng, ll.lat] });
          });
        });
      });

      this.editVertexMarkers.push(marker);
    });
  }

  private rebuildEditAuxLayers(parcel: Parcel, displayGrid: boolean, darkBase: boolean): void {
    if (!this.editAuxGroup) {
      return;
    }

    this.editAuxGroup.clearLayers();
    const coords = this.liveEditCoords;
    if (coords.length < 3) {
      return;
    }

    const crossings = this.geometry.findSelfIntersections(coords);
    const hasCrossing = crossings.length > 0;
    const baseColor = parcel.color || MAP_CONFIG.defaultParcelColor;
    this.editPolygon?.setStyle({
      color: hasCrossing ? '#EF4444' : baseColor,
      fillColor: hasCrossing ? '#EF4444' : baseColor,
      fillOpacity: hasCrossing ? 0.28 : darkBase ? 0.3 : 0.22,
    });

    if (displayGrid && !hasCrossing) {
      const lines = this.geometry.buildQuadrantLines(
        coords,
        parcel.gridCols || MAP_CONFIG.defaultGridCols,
        parcel.gridRows || MAP_CONFIG.defaultGridRows
      );
      lines.forEach((segment) => {
        L.polyline(segment, {
          color: darkBase ? '#E0E7FF' : '#5E5CE6',
          weight: 1.4,
          opacity: darkBase ? 0.85 : 0.72,
          dashArray: '4 4',
          interactive: false,
        }).addTo(this.editAuxGroup!);
      });
    }

    crossings.forEach((pt) => {
      L.marker([pt[1], pt[0]], {
        interactive: false,
        zIndexOffset: 940,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: '<div class="self-intersection-pin" title="Bordes cruzados">!</div>',
          iconSize: [0, 0],
        }),
      }).addTo(this.editAuxGroup!);
    });

    for (let i = 0; i < coords.length; i++) {
      const nextIdx = (i + 1) % coords.length;
      const a = coords[i];
      const b = coords[nextIdx];
      const midLng = (a[0] + b[0]) / 2;
      const midLat = (a[1] + b[1]) / 2;

      const midMarker = L.marker([midLat, midLng], {
        zIndexOffset: 760,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: '<div class="edit-midpoint-pin" title="Insertar vértice">+</div>',
          iconSize: [0, 0],
        }),
      }).addTo(this.editAuxGroup);

      midMarker.on('click', (ev: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(ev);
        this.ngZone.run(() => {
          this.editVertexInsert.emit({ afterIndex: i, coord: [midLng, midLat] });
        });
      });
    }
  }

  private updateActiveEditPinClass(activeIdx: number | null): void {
    this.editVertexMarkers.forEach((marker, idx) => {
      const pin = marker.getElement()?.querySelector('.edit-vertex-pin');
      if (pin) {
        pin.classList.toggle('edit-vertex-pin--active', idx === activeIdx);
      }
    });
  }

  private clearEditLayers(): void {
    this.editGroup?.clearLayers();
    this.editAuxGroup?.clearLayers();
    this.editPolygon = null;
    this.editVertexMarkers = [];
    this.liveEditCoords = [];
    this.isDraggingEditVertex = false;
  }

  private renderSplitLayers(
    splittingId: string | null,
    pieces: SplitPieceDraft[],
    cutCoords: LngLat[],
    darkBase: boolean
  ): void {
    if (!this.splitGroup) {
      return;
    }

    this.splitGroup.clearLayers();
    if (!splittingId || pieces.length === 0) {
      return;
    }

    pieces.forEach((piece) => {
      const latLngs: LatLngTuple[] = piece.coords.map((pt) => [pt[1], pt[0]]);
      L.polygon(latLngs, {
        color: darkBase ? '#FFFFFF' : piece.color,
        weight: pieces.length >= 2 ? 3 : 3.5,
        fillColor: piece.color,
        fillOpacity: darkBase ? 0.34 : 0.25,
        interactive: false,
      }).addTo(this.splitGroup!);

      const areaText =
        piece.areaM2 >= 10000
          ? `${(piece.areaM2 / 10000).toFixed(2)} ha`
          : `${piece.areaM2.toFixed(0)} m²`;

      L.marker(piece.centroid, {
        interactive: false,
        zIndexOffset: 550,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: `<div class="split-piece-label"><span style="width:7px;height:7px;border-radius:50%;background:${piece.color};display:inline-block;"></span><span>${piece.label} · ${areaText}</span></div>`,
          iconSize: [0, 0],
        }),
      }).addTo(this.splitGroup!);
    });

    if (cutCoords.length >= 2) {
      const cutLatLngs: LatLngTuple[] = cutCoords.map((pt) => [pt[1], pt[0]]);
      L.polyline(cutLatLngs, {
        color: '#F59E0B',
        weight: 3.5,
        dashArray: '8 5',
        className: 'draft-line-animated',
        interactive: false,
      }).addTo(this.splitGroup);
    }

    cutCoords.forEach((pt, idx) => {
      L.marker([pt[1], pt[0]], {
        interactive: false,
        zIndexOffset: 860,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: `<div class="split-cut-pin">C${idx + 1}</div>`,
          iconSize: [0, 0],
        }),
      }).addTo(this.splitGroup!);
    });
  }

  private resolveSplitSnapCoord(latlng: L.LatLng): { coord: LngLat; snapped: boolean } {
    const raw: LngLat = [latlng.lng, latlng.lat];
    if (!this.map) {
      return { coord: raw, snapped: false };
    }

    const pieces = this.splitPieces();
    if (pieces.length === 0) {
      return { coord: raw, snapped: false };
    }

    const nearest = this.geometry.findNearestEdgeSnap(
      raw,
      pieces.map((piece) => piece.coords)
    );
    if (!nearest) {
      return { coord: raw, snapped: false };
    }

    const cursorPt = this.map.latLngToContainerPoint(latlng);
    const snapPt = this.map.latLngToContainerPoint([nearest.point[1], nearest.point[0]]);
    if (cursorPt.distanceTo(snapPt) <= 18) {
      return { coord: nearest.point, snapped: true };
    }

    return { coord: raw, snapped: false };
  }

  private updateSplitRubberBand(cursorLatLng: L.LatLng): void {
    if (!this.splitRubberBandGroup) {
      return;
    }

    this.splitRubberBandGroup.clearLayers();
    if (!this.splittingParcelId()) {
      return;
    }

    const resolved = this.resolveSplitSnapCoord(cursorLatLng);
    const targetLatLng: LatLngTuple = [resolved.coord[1], resolved.coord[0]];

    if (resolved.snapped) {
      L.marker(targetLatLng, {
        interactive: false,
        zIndexOffset: 880,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: '<div class="split-snap-dot"></div>',
          iconSize: [0, 0],
        }),
      }).addTo(this.splitRubberBandGroup);
    }

    const cutCoords = this.cutLineCoords();
    if (cutCoords.length === 0) {
      return;
    }

    const lastCut = cutCoords[cutCoords.length - 1];
    const lastLatLng: LatLngTuple = [lastCut[1], lastCut[0]];

    L.polyline([lastLatLng, targetLatLng], {
      color: '#F59E0B',
      weight: 3.5,
      opacity: 0.95,
      dashArray: '7 6',
      className: 'rubber-band-line',
      interactive: false,
    }).addTo(this.splitRubberBandGroup);

    const distM = this.geometry.computeSegmentDistanceM(lastCut, resolved.coord);
    const distText =
      distM >= 1000
        ? `${(distM / 1000).toFixed(2)} km`
        : `${distM < 100 ? distM.toFixed(1) : distM.toFixed(0)} m`;
    const mid: LatLngTuple = [
      (lastLatLng[0] + targetLatLng[0]) / 2,
      (lastLatLng[1] + targetLatLng[1]) / 2,
    ];

    L.marker(mid, {
      interactive: false,
      zIndexOffset: 760,
      icon: L.divIcon({
        className: 'custom-div-icon',
        html: `<div class="cursor-live-pill">Corte · ${distText}</div>`,
        iconSize: [0, 0],
      }),
    }).addTo(this.splitRubberBandGroup);
  }

  private removeParcelLayer(id: string): void {
    const entry = this.parcelLayers.get(id);
    if (!entry || !this.map) {
      return;
    }

    this.map.removeLayer(entry.polygon);
    this.map.removeLayer(entry.gridLayer);
    this.map.removeLayer(entry.labelMarker);
    this.parcelLayers.delete(id);
  }

  private centerOnAllParcels(): void {
    if (!this.map) {
      return;
    }

    const polygons: L.Polygon[] = Array.from(this.parcelLayers.values()).map(
      (entry) => entry.polygon
    );
    if (this.editPolygon) {
      polygons.push(this.editPolygon);
    }

    if (polygons.length === 0) {
      this.map.setView(MAP_CONFIG.defaultCenter, MAP_CONFIG.defaultZoom);
      return;
    }

    const group = L.featureGroup(polygons);
    this.fitBoundsResponsive(group.getBounds());
  }

  private focusParcel(parcelId: string): void {
    if (!this.map) {
      return;
    }

    const entry = this.parcelLayers.get(parcelId);
    if (entry) {
      this.fitBoundsResponsive(entry.polygon.getBounds());
      return;
    }

    if (this.editingParcelId() === parcelId && this.editPolygon) {
      this.fitBoundsResponsive(this.editPolygon.getBounds());
      return;
    }

    if (this.splittingParcelId() === parcelId && this.splitPieces().length > 0) {
      const allCoords = this.splitPieces().flatMap((piece) =>
        piece.coords.map((pt): LatLngTuple => [pt[1], pt[0]])
      );
      if (allCoords.length > 0) {
        this.fitBoundsResponsive(L.latLngBounds(allCoords));
      }
    }
  }

  private fitBoundsResponsive(bounds: L.LatLngBounds): void {
    if (!this.map) {
      return;
    }

    const isDesktop = window.innerWidth >= 900;
    if (isDesktop) {
      this.map.fitBounds(bounds, {
        paddingTopLeft: [450, 70],
        paddingBottomRight: [70, 70],
        maxZoom: MAP_CONFIG.fitBoundsMaxZoom,
      });
      return;
    }

    const snap = this.sheetSnap();
    const bottomPad =
      snap === 'collapsed'
        ? 86
        : snap === 'half'
          ? Math.round(window.innerHeight * 0.44)
          : 90;

    this.map.fitBounds(bounds, {
      paddingTopLeft: [28, 72],
      paddingBottomRight: [28, bottomPad],
      maxZoom: MAP_CONFIG.fitBoundsMaxZoom,
    });
  }

  private escapeHtml(value: string): string {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
