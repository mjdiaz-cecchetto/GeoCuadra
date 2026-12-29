import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import type { Feature, LineString } from 'geojson';
import * as L from 'leaflet';
import { Observable, Subscription } from 'rxjs';
import { MAP_CONFIG } from '@core/config/map.config';
import { BottomSheetSnap } from '@shared/index';
import { AnimSpeed, LatLngTuple, LngLat, MapCommand, Parcel } from '../../models/parcel.model';
import { ParcelGeometryService } from '../../services/parcel-geometry.service';

interface ParcelLayerEntry {
  polygon: L.Polygon;
  gridLayer: L.LayerGroup;
  labelMarker: L.Marker;
}

interface AnimatedGridLine {
  polyline: L.Polyline;
  start: LatLngTuple;
  end: LatLngTuple;
  startDelay: number;
  duration: number;
}

interface PerimeterAnimationState {
  active: boolean;
  phase: 'perimeter' | 'grid';
  parcelId: string | null;
  parcelName: string;
  parcelColor: string;
  revealAfter: boolean;
  lineGeo: Feature<LineString> | null;
  totalKm: number;
  vertexCumulativeKm: number[];
  vertexLatLngs: LatLngTuple[];
  lastTriggeredVertexIdx: number;
  progress: number;
  perimeterDurationMs: number;
  gridElapsedMs: number;
  gridTotalDurationMs: number;
  gridSegments: AnimatedGridLine[];
  gridAnimLayer: L.LayerGroup | null;
  lastTs: number | null;
  rafId: number | null;
  traveledLayer: L.Polyline | null;
  pendingLayer: L.Polyline | null;
  riderMarker: L.Marker | null;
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
  readonly isDrawing = input<boolean>(false);
  readonly draftCoords = input<LngLat[]>([]);
  readonly showGrid = input<boolean>(true);
  readonly animSpeed = input<AnimSpeed>(1);
  readonly sheetSnap = input<BottomSheetSnap>('half');
  readonly showCenterReticle = input<boolean>(false);
  readonly commands$ = input<Observable<MapCommand> | null>(null);

  readonly mapClick = output<LngLat>();
  readonly closeOnStart = output<void>();
  readonly cursorMove = output<CursorUpdateEvent>();
  readonly zoomChange = output<number>();
  readonly parcelSelect = output<string>();
  readonly animationFinished = output<string>();

  private map: L.Map | null = null;
  private draftGroup: L.LayerGroup | null = null;
  private rubberBandGroup: L.LayerGroup | null = null;
  private rippleGroup: L.LayerGroup | null = null;
  private startVertexMarker: L.Marker | null = null;
  private readonly parcelLayers = new Map<string, ParcelLayerEntry>();

  private commandSub: Subscription | null = null;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;
  private hiddenGridParcelId: string | null = null;
  private lastCursorLatLng: L.LatLng | null = null;
  private lastSnappingState = false;
  private lastCursorEmitTs = 0;

  private readonly animState: PerimeterAnimationState = {
    active: false,
    phase: 'perimeter',
    parcelId: null,
    parcelName: '',
    parcelColor: MAP_CONFIG.defaultParcelColor,
    revealAfter: false,
    lineGeo: null,
    totalKm: 0,
    vertexCumulativeKm: [],
    vertexLatLngs: [],
    lastTriggeredVertexIdx: -1,
    progress: 0,
    perimeterDurationMs: 4600,
    gridElapsedMs: 0,
    gridTotalDurationMs: 950,
    gridSegments: [],
    gridAnimLayer: null,
    lastTs: null,
    rafId: null,
    traveledLayer: null,
    pendingLayer: null,
    riderMarker: null,
  };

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
      const displayGrid = this.showGrid();
      if (this.map) {
        this.syncParcelLayers(list, selectedId, displayGrid);
      }
    });
  }

  ngAfterViewInit(): void {
    this.initMap();
    this.renderDraft(this.draftCoords());
    this.syncParcelLayers(this.parcels(), this.selectedParcelId(), this.showGrid());

    const commands = this.commands$();
    if (commands) {
      this.commandSub = commands.subscribe((command) => this.handleCommand(command));
    }

    this.resizeTimer = setTimeout(() => {
      this.map?.invalidateSize();
    }, 120);
  }

  ngOnDestroy(): void {
    if (this.resizeTimer) {
      clearTimeout(this.resizeTimer);
      this.resizeTimer = null;
    }

    this.commandSub?.unsubscribe();
    this.clearAnimLayers();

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

    let switched = false;
    const primary = L.tileLayer(MAP_CONFIG.primaryTileUrl, {
      attribution: MAP_CONFIG.primaryTileAttribution,
      maxZoom: MAP_CONFIG.maxZoom,
    });

    primary.on('tileerror', () => {
      if (switched || !this.map) {
        return;
      }
      switched = true;
      this.map.removeLayer(primary);
      L.tileLayer(MAP_CONFIG.fallbackTileUrl, {
        attribution: MAP_CONFIG.fallbackTileAttribution,
        subdomains: MAP_CONFIG.fallbackSubdomains,
        maxZoom: MAP_CONFIG.maxZoom,
      }).addTo(this.map);
    });

    primary.addTo(this.map);

    this.draftGroup = L.layerGroup().addTo(this.map);
    this.rubberBandGroup = L.layerGroup().addTo(this.map);
    this.rippleGroup = L.layerGroup().addTo(this.map);

    this.ngZone.runOutsideAngular(() => {
      this.map?.on('mousemove', (event: L.LeafletMouseEvent) => {
        if (this.showCenterReticle()) {
          return;
        }
        this.handleMouseMove(event.latlng);
      });

      this.map?.on('mouseout', () => {
        this.lastCursorLatLng = null;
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
      if (!this.isDrawing()) {
        return;
      }

      const coords = this.draftCoords();
      if (coords.length >= 3 && this.isNearStartVertex(event.latlng, coords)) {
        this.triggerCloseOnStart(coords[0]);
        return;
      }

      const isFirst = coords.length === 0;
      this.spawnRipple([event.latlng.lat, event.latlng.lng], isFirst ? 'indigo' : 'coral');
      this.emitCursorUpdate([event.latlng.lng, event.latlng.lat], false, true);
      this.ngZone.run(() => {
        this.mapClick.emit([event.latlng.lng, event.latlng.lat]);
      });
    });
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

    this.emitCursorUpdate([center.lng, center.lat], snapping, snapping !== this.lastSnappingState);
    this.lastSnappingState = snapping;
  }

  private handleMouseMove(latlng: L.LatLng): void {
    this.lastCursorLatLng = latlng;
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
    this.spawnRipple([startCoord[1], startCoord[0]], 'emerald');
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
    this.spawnRipple([center.lat, center.lng], isFirst ? 'indigo' : 'coral');
    this.emitCursorUpdate([center.lng, center.lat], false, true);
    this.ngZone.run(() => {
      this.mapClick.emit([center.lng, center.lat]);
    });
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
      const previewCoords: LatLngTuple[] = snapping
        ? coords.map((c) => [c[1], c[0]])
        : [...coords.map((c): LatLngTuple => [c[1], c[0]]), targetLatLng];

      L.polygon(previewCoords, {
        stroke: false,
        fillColor: snapping ? '#10B981' : '#5E5CE6',
        fillOpacity: snapping ? 0.2 : 0.1,
        interactive: false,
      }).addTo(this.rubberBandGroup);

      if (!snapping) {
        L.polyline([targetLatLng, startLatLng], {
          color: '#5E5CE6',
          weight: 2,
          opacity: 0.65,
          dashArray: '4 7',
          className: 'closing-guide-line',
          interactive: false,
        }).addTo(this.rubberBandGroup);
      }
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

  private spawnRipple(latLng: LatLngTuple, variant: 'coral' | 'indigo' | 'emerald'): void {
    if (!this.rippleGroup) {
      return;
    }

    const variantClass =
      variant === 'indigo'
        ? 'vertex-ripple--indigo'
        : variant === 'emerald'
          ? 'vertex-ripple--emerald'
          : '';

    const marker = L.marker(latLng, {
      interactive: false,
      zIndexOffset: 900,
      icon: L.divIcon({
        className: 'custom-div-icon',
        html: `<div class="vertex-ripple ${variantClass}"></div>`,
        iconSize: [0, 0],
      }),
    }).addTo(this.rippleGroup);

    setTimeout(() => {
      this.rippleGroup?.removeLayer(marker);
    }, 760);
  }

  private handleCommand(command: MapCommand): void {
    switch (command.type) {
      case 'centerAll':
        this.centerOnAllParcels();
        break;
      case 'focusParcel':
        this.focusParcel(command.parcelId);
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
        this.startPerimeterAnimation(command.parcel, command.revealAfter);
        break;
      case 'stopAnimation':
        if (!command.parcelId || this.animState.parcelId === command.parcelId) {
          this.hiddenGridParcelId = null;
          this.clearAnimLayers();
        }
        break;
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

    const canClose = coords.length >= 3;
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
    displayGrid: boolean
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
      this.renderParcelOnMap(parcel, parcel.id === selectedId, displayGrid);
    });
  }

  private renderParcelOnMap(
    parcel: Parcel,
    isSelected: boolean,
    displayGrid: boolean
  ): void {
    if (!this.map) {
      return;
    }

    this.removeParcelLayer(parcel.id);

    const latLngs: L.LatLngExpression[] = parcel.coords.map((c) => [c[1], c[0]]);
    const isAnimatingThis = this.hiddenGridParcelId === parcel.id;

    const polygon = L.polygon(latLngs, {
      color: parcel.color || MAP_CONFIG.defaultParcelColor,
      weight: isSelected ? 3.5 : 2,
      fillColor: parcel.color || MAP_CONFIG.defaultParcelColor,
      fillOpacity: isAnimatingThis ? 0.05 : isSelected ? 0.24 : 0.14,
    }).addTo(this.map);

    polygon.on('click', () => {
      if (this.isDrawing()) {
        return;
      }
      this.ngZone.run(() => {
        this.parcelSelect.emit(parcel.id);
      });
    });

    const gridLayer = L.layerGroup();
    const shouldRenderGrid = displayGrid && !isAnimatingThis;
    if (shouldRenderGrid) {
      const lines = this.geometry.buildQuadrantLines(
        parcel.coords,
        parcel.gridCols || MAP_CONFIG.defaultGridCols,
        parcel.gridRows || MAP_CONFIG.defaultGridRows
      );

      lines.forEach((segment) => {
        L.polyline(segment, {
          color: '#5E5CE6',
          weight: 1.4,
          opacity: 0.74,
          dashArray: '4 4',
        }).addTo(gridLayer);
      });
      gridLayer.addTo(this.map);
    }

    const labelPos = this.geometry.getLabelLatLng(parcel.coords);
    const labelMarker = L.marker(labelPos, {
      interactive: false,
      icon: L.divIcon({
        className: 'custom-div-icon',
        html: `<div class="parcel-label">${this.escapeHtml(parcel.name)}</div>`,
        iconSize: [0, 0],
      }),
    }).addTo(this.map);

    this.parcelLayers.set(parcel.id, { polygon, gridLayer, labelMarker });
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

  private startPerimeterAnimation(parcel: Parcel, revealAfter: boolean): void {
    if (!this.map) {
      return;
    }

    this.clearAnimLayers();

    const { lineGeo, totalKm, latLngs, vertexCumulativeKm } =
      this.geometry.buildPerimeterLine(parcel.coords);

    if (totalKm <= 0 || latLngs.length < 2) {
      return;
    }

    this.hiddenGridParcelId = revealAfter ? parcel.id : null;
    if (revealAfter) {
      this.renderParcelOnMap(parcel, parcel.id === this.selectedParcelId(), this.showGrid());
    }

    this.animState.pendingLayer = L.polyline(latLngs, {
      color: '#FFC8BC',
      weight: 6,
      opacity: 0.85,
    }).addTo(this.map);

    this.animState.traveledLayer = L.polyline([latLngs[0]], {
      color: '#FF3B5C',
      weight: 6,
      opacity: 1,
      className: 'route-traveled-glow',
    }).addTo(this.map);

    this.animState.riderMarker = L.marker(latLngs[0], {
      zIndexOffset: 1000,
      icon: L.divIcon({
        className: 'custom-div-icon',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-80%);pointer-events:none;">
            <div id="animBadge" class="eta-badge" style="background:#141326;color:#fff;font-size:10px;font-weight:700;padding:4px 9px;border-radius:12px;white-space:nowrap;margin-bottom:6px;text-align:center;line-height:1.25;">
              <div id="animBadgeMetric">0% · 0m</div>
              <div id="animBadgeCoord" style="font-size:9px;color:#C8C5F8;font-weight:600;font-variant-numeric:tabular-nums;">${latLngs[0][0].toFixed(5)}, ${latLngs[0][1].toFixed(5)}</div>
            </div>
            <div class="rider-pin" style="width:30px;height:30px;border-radius:50%;background:#FF3B5C;border:2.5px solid #fff;"></div>
          </div>
        `,
        iconSize: [0, 0],
      }),
    }).addTo(this.map);

    this.animState.active = true;
    this.animState.phase = 'perimeter';
    this.animState.parcelId = parcel.id;
    this.animState.parcelName = parcel.name;
    this.animState.parcelColor = parcel.color || MAP_CONFIG.defaultParcelColor;
    this.animState.revealAfter = revealAfter;
    this.animState.lineGeo = lineGeo;
    this.animState.totalKm = totalKm;
    this.animState.vertexCumulativeKm = vertexCumulativeKm;
    this.animState.vertexLatLngs = latLngs;
    this.animState.lastTriggeredVertexIdx = 0;
    this.animState.progress = 0;
    this.animState.gridElapsedMs = 0;
    this.animState.gridSegments = [];
    this.animState.lastTs = null;

    this.spawnRipple(latLngs[0], 'indigo');

    this.ngZone.runOutsideAngular(() => {
      this.animState.rafId = requestAnimationFrame((ts) => this.stepAnimation(ts));
    });
  }

  private stepAnimation(ts: number): void {
    if (!this.animState.active) {
      return;
    }

    if (this.animState.lastTs === null) {
      this.animState.lastTs = ts;
    }

    const dt = Math.min(ts - this.animState.lastTs, 100);
    this.animState.lastTs = ts;
    const speed = this.animSpeed() || 1;

    if (this.animState.phase === 'perimeter') {
      this.stepPerimeterPhase(dt, speed);
    } else {
      this.stepGridPhase(dt, speed);
    }

    if (this.animState.active) {
      this.animState.rafId = requestAnimationFrame((nextTs) => this.stepAnimation(nextTs));
    }
  }

  private stepPerimeterPhase(dt: number, speed: number): void {
    if (!this.animState.lineGeo || !this.animState.riderMarker) {
      this.finishAnimation();
      return;
    }

    this.animState.progress += (dt * speed) / this.animState.perimeterDurationMs;
    const progress = Math.min(1, this.animState.progress);
    const dist = this.animState.totalKm * progress;

    try {
      const point = this.geometry.getPointAlongPerimeter(this.animState.lineGeo, dist);
      this.animState.riderMarker.setLatLng(point);

      if (dist > 0.0005 && this.animState.traveledLayer) {
        const slice = this.geometry.getTraveledSlice(this.animState.lineGeo, dist);
        this.animState.traveledLayer.setLatLngs(slice);
      }

      for (
        let i = this.animState.lastTriggeredVertexIdx + 1;
        i < this.animState.vertexCumulativeKm.length;
        i++
      ) {
        if (dist >= this.animState.vertexCumulativeKm[i]) {
          this.animState.lastTriggeredVertexIdx = i;
          const isFinalClose = i === this.animState.vertexCumulativeKm.length - 1;
          this.spawnRipple(this.animState.vertexLatLngs[i], isFinalClose ? 'emerald' : 'coral');
        }
      }

      const metricEl = document.getElementById('animBadgeMetric');
      if (metricEl) {
        metricEl.textContent = `${Math.round(progress * 100)}% · ${(dist * 1000).toFixed(0)}m`;
      }
      const coordEl = document.getElementById('animBadgeCoord');
      if (coordEl) {
        coordEl.textContent = `${point[0].toFixed(5)}, ${point[1].toFixed(5)}`;
      }
    } catch {
      this.finishAnimation();
      return;
    }

    if (progress >= 1) {
      this.beginGridRevealPhase();
    }
  }

  private beginGridRevealPhase(): void {
    const parcel = this.parcels().find((item) => item.id === this.animState.parcelId);
    if (!parcel || !this.map || !this.showGrid()) {
      this.finishAnimation();
      return;
    }

    if (this.animState.traveledLayer) {
      this.map.removeLayer(this.animState.traveledLayer);
      this.animState.traveledLayer = null;
    }
    if (this.animState.pendingLayer) {
      this.map.removeLayer(this.animState.pendingLayer);
      this.animState.pendingLayer = null;
    }
    if (this.animState.riderMarker) {
      this.map.removeLayer(this.animState.riderMarker);
      this.animState.riderMarker = null;
    }

    const lines = this.geometry.buildQuadrantLines(
      parcel.coords,
      parcel.gridCols || MAP_CONFIG.defaultGridCols,
      parcel.gridRows || MAP_CONFIG.defaultGridRows
    );

    if (lines.length === 0) {
      this.finishAnimation();
      return;
    }

    const existing = this.parcelLayers.get(parcel.id);
    existing?.polygon.setStyle({ fillOpacity: 0.24 });

    this.animState.gridAnimLayer = L.layerGroup().addTo(this.map);
    const staggerMs = Math.min(110, 520 / Math.max(1, lines.length));
    const singleDurationMs = 420;

    this.animState.gridSegments = lines
      .filter((seg) => seg.length >= 2)
      .map((seg, idx) => {
        const start = seg[0];
        const end = seg[seg.length - 1];
        const polyline = L.polyline([start, start], {
          color: '#5E5CE6',
          weight: 1.8,
          opacity: 0.9,
          dashArray: '4 4',
          className: 'quadrant-line-glow',
          interactive: false,
        }).addTo(this.animState.gridAnimLayer!);

        return {
          polyline,
          start,
          end,
          startDelay: idx * staggerMs,
          duration: singleDurationMs,
        };
      });

    this.animState.gridElapsedMs = 0;
    this.animState.gridTotalDurationMs =
      (this.animState.gridSegments.length - 1) * staggerMs + singleDurationMs + 120;
    this.animState.phase = 'grid';
  }

  private stepGridPhase(dt: number, speed: number): void {
    this.animState.gridElapsedMs += dt * speed;
    const elapsed = this.animState.gridElapsedMs;

    for (const seg of this.animState.gridSegments) {
      const raw = (elapsed - seg.startDelay) / seg.duration;
      const t = Math.max(0, Math.min(1, raw));
      const eased = 1 - Math.pow(1 - t, 3);
      const curLat = seg.start[0] + (seg.end[0] - seg.start[0]) * eased;
      const curLng = seg.start[1] + (seg.end[1] - seg.start[1]) * eased;
      seg.polyline.setLatLngs([seg.start, [curLat, curLng]]);
    }

    if (elapsed >= this.animState.gridTotalDurationMs) {
      this.finishAnimation();
    }
  }

  private finishAnimation(): void {
    const finishedId = this.animState.parcelId;
    const finishedName = this.animState.parcelName;

    this.hiddenGridParcelId = null;
    this.clearAnimLayers();

    const parcel = this.parcels().find((item) => item.id === finishedId);
    if (parcel) {
      this.renderParcelOnMap(parcel, parcel.id === this.selectedParcelId(), this.showGrid());
      this.ngZone.run(() => {
        this.animationFinished.emit(parcel.name || finishedName);
      });
    }
  }

  private clearAnimLayers(): void {
    if (this.animState.rafId !== null) {
      cancelAnimationFrame(this.animState.rafId);
      this.animState.rafId = null;
    }

    if (this.map) {
      if (this.animState.traveledLayer) {
        this.map.removeLayer(this.animState.traveledLayer);
      }
      if (this.animState.pendingLayer) {
        this.map.removeLayer(this.animState.pendingLayer);
      }
      if (this.animState.riderMarker) {
        this.map.removeLayer(this.animState.riderMarker);
      }
      if (this.animState.gridAnimLayer) {
        this.map.removeLayer(this.animState.gridAnimLayer);
      }
    }

    this.animState.traveledLayer = null;
    this.animState.pendingLayer = null;
    this.animState.riderMarker = null;
    this.animState.gridAnimLayer = null;
    this.animState.gridSegments = [];
    this.animState.lineGeo = null;
    this.animState.active = false;
    this.animState.parcelId = null;
    this.animState.lastTs = null;
  }

  private centerOnAllParcels(): void {
    if (!this.map) {
      return;
    }

    if (this.parcelLayers.size === 0) {
      this.map.setView(MAP_CONFIG.defaultCenter, MAP_CONFIG.defaultZoom);
      return;
    }

    const group = L.featureGroup(
      Array.from(this.parcelLayers.values()).map((entry) => entry.polygon)
    );
    this.fitBoundsResponsive(group.getBounds());
  }

  private focusParcel(parcelId: string): void {
    if (!this.map) {
      return;
    }

    const entry = this.parcelLayers.get(parcelId);
    if (entry) {
      this.fitBoundsResponsive(entry.polygon.getBounds());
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
        ? 125
        : snap === 'half'
          ? Math.round(window.innerHeight * 0.5)
          : 90;

    this.map.fitBounds(bounds, {
      paddingTopLeft: [36, 90],
      paddingBottomRight: [36, bottomPad],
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
