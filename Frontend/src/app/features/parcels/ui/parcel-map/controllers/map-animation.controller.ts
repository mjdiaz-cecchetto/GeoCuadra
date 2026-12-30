import { NgZone } from '@angular/core';
import type { Feature, LineString } from 'geojson';
import * as L from 'leaflet';
import { MAP_CONFIG } from '@core/config/map.config';
import { AnimSpeed, LatLngTuple, Parcel } from '../../../models/parcel.model';
import { ParcelGeometryService } from '../../../services/parcel-geometry.service';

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

export interface MapAnimationHooks {
  getSpeed: () => AnimSpeed;
  getShowGrid: () => boolean;
  isDarkBase: () => boolean;
  getParcelById: (id: string) => Parcel | undefined;
  setParcelFillOpacity: (parcelId: string, opacity: number) => void;
  rerenderParcel: (parcel: Parcel) => void;
  spawnRipple: (latLng: LatLngTuple, variant: 'coral' | 'indigo' | 'emerald') => void;
  onFinished: (parcelName: string) => void;
}

export class MapAnimationController {
  private hiddenGridParcelId: string | null = null;

  private readonly state: PerimeterAnimationState = {
    active: false,
    phase: 'perimeter',
    parcelId: null,
    parcelName: '',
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

  constructor(
    private readonly map: L.Map,
    private readonly ngZone: NgZone,
    private readonly geometry: ParcelGeometryService,
    private readonly hooks: MapAnimationHooks
  ) {}

  getHiddenParcelId(): string | null {
    return this.hiddenGridParcelId;
  }

  start(parcel: Parcel, revealAfter: boolean): void {
    this.clearLayers();

    const { lineGeo, totalKm, latLngs, vertexCumulativeKm } =
      this.geometry.buildPerimeterLine(parcel.coords);

    if (totalKm <= 0 || latLngs.length < 2) {
      return;
    }

    this.hiddenGridParcelId = revealAfter ? parcel.id : null;
    if (revealAfter) {
      this.hooks.rerenderParcel(parcel);
    }

    this.state.pendingLayer = L.polyline(latLngs, {
      color: '#FFC8BC',
      weight: 6,
      opacity: 0.85,
    }).addTo(this.map);

    this.state.traveledLayer = L.polyline([latLngs[0]], {
      color: '#FF3B5C',
      weight: 6,
      opacity: 1,
      className: 'route-traveled-glow',
    }).addTo(this.map);

    this.state.riderMarker = L.marker(latLngs[0], {
      zIndexOffset: 1000,
      icon: L.divIcon({
        className: 'custom-div-icon',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-80%);pointer-events:none;">
            <div class="eta-badge" style="background:#141326;color:#fff;font-size:10px;font-weight:700;padding:4px 9px;border-radius:12px;white-space:nowrap;margin-bottom:6px;text-align:center;line-height:1.25;">
              <div class="anim-badge-metric">0% · 0m</div>
              <div class="anim-badge-coord" style="font-size:9px;color:#C8C5F8;font-weight:600;font-variant-numeric:tabular-nums;">${latLngs[0][0].toFixed(5)}, ${latLngs[0][1].toFixed(5)}</div>
            </div>
            <div class="rider-pin" style="width:30px;height:30px;border-radius:50%;background:#FF3B5C;border:2.5px solid #fff;"></div>
          </div>
        `,
        iconSize: [0, 0],
      }),
    }).addTo(this.map);

    this.state.active = true;
    this.state.phase = 'perimeter';
    this.state.parcelId = parcel.id;
    this.state.parcelName = parcel.name;
    this.state.revealAfter = revealAfter;
    this.state.lineGeo = lineGeo;
    this.state.totalKm = totalKm;
    this.state.vertexCumulativeKm = vertexCumulativeKm;
    this.state.vertexLatLngs = latLngs;
    this.state.lastTriggeredVertexIdx = 0;
    this.state.progress = 0;
    this.state.gridElapsedMs = 0;
    this.state.gridSegments = [];
    this.state.lastTs = null;

    this.hooks.spawnRipple(latLngs[0], 'indigo');

    this.ngZone.runOutsideAngular(() => {
      this.state.rafId = requestAnimationFrame((ts) => this.step(ts));
    });
  }

  stop(parcelId?: string): void {
    if (!parcelId || this.state.parcelId === parcelId) {
      this.hiddenGridParcelId = null;
      this.clearLayers();
    }
  }

  destroy(): void {
    this.hiddenGridParcelId = null;
    this.clearLayers();
  }

  private step(ts: number): void {
    if (!this.state.active) {
      return;
    }

    if (this.state.lastTs === null) {
      this.state.lastTs = ts;
    }

    const dt = Math.min(ts - this.state.lastTs, 100);
    this.state.lastTs = ts;
    const speed = this.hooks.getSpeed() || 1;

    if (this.state.phase === 'perimeter') {
      this.stepPerimeterPhase(dt, speed);
    } else {
      this.stepGridPhase(dt, speed);
    }

    if (this.state.active) {
      this.state.rafId = requestAnimationFrame((nextTs) => this.step(nextTs));
    }
  }

  private stepPerimeterPhase(dt: number, speed: number): void {
    if (!this.state.lineGeo || !this.state.riderMarker) {
      this.finish();
      return;
    }

    this.state.progress += (dt * speed) / this.state.perimeterDurationMs;
    const progress = Math.min(1, this.state.progress);
    const dist = this.state.totalKm * progress;

    try {
      const point = this.geometry.getPointAlongPerimeter(this.state.lineGeo, dist);
      this.state.riderMarker.setLatLng(point);

      if (dist > 0.0005 && this.state.traveledLayer) {
        const slice = this.geometry.getTraveledSlice(this.state.lineGeo, dist);
        this.state.traveledLayer.setLatLngs(slice);
      }

      for (
        let i = this.state.lastTriggeredVertexIdx + 1;
        i < this.state.vertexCumulativeKm.length;
        i++
      ) {
        if (dist >= this.state.vertexCumulativeKm[i]) {
          this.state.lastTriggeredVertexIdx = i;
          const isFinalClose = i === this.state.vertexCumulativeKm.length - 1;
          this.hooks.spawnRipple(this.state.vertexLatLngs[i], isFinalClose ? 'emerald' : 'coral');
        }
      }

      const markerEl = this.state.riderMarker.getElement();
      const metricEl = markerEl?.querySelector('.anim-badge-metric');
      if (metricEl) {
        metricEl.textContent = `${Math.round(progress * 100)}% · ${(dist * 1000).toFixed(0)}m`;
      }
      const coordEl = markerEl?.querySelector('.anim-badge-coord');
      if (coordEl) {
        coordEl.textContent = `${point[0].toFixed(5)}, ${point[1].toFixed(5)}`;
      }
    } catch {
      this.finish();
      return;
    }

    if (progress >= 1) {
      this.beginGridRevealPhase();
    }
  }

  private beginGridRevealPhase(): void {
    const parcel = this.state.parcelId ? this.hooks.getParcelById(this.state.parcelId) : undefined;
    if (!parcel || !this.hooks.getShowGrid()) {
      this.finish();
      return;
    }

    if (this.state.traveledLayer) {
      this.map.removeLayer(this.state.traveledLayer);
      this.state.traveledLayer = null;
    }
    if (this.state.pendingLayer) {
      this.map.removeLayer(this.state.pendingLayer);
      this.state.pendingLayer = null;
    }
    if (this.state.riderMarker) {
      this.map.removeLayer(this.state.riderMarker);
      this.state.riderMarker = null;
    }

    const lines = this.geometry.buildQuadrantLines(
      parcel.coords,
      parcel.gridCols || MAP_CONFIG.defaultGridCols,
      parcel.gridRows || MAP_CONFIG.defaultGridRows
    );

    if (lines.length === 0) {
      this.finish();
      return;
    }

    this.hooks.setParcelFillOpacity(parcel.id, 0.24);
    this.state.gridAnimLayer = L.layerGroup().addTo(this.map);

    const staggerMs = Math.min(110, 520 / Math.max(1, lines.length));
    const singleDurationMs = 420;
    const darkBase = this.hooks.isDarkBase();

    this.state.gridSegments = lines
      .filter((seg) => seg.length >= 2)
      .map((seg, idx) => {
        const start = seg[0];
        const end = seg[seg.length - 1];
        const polyline = L.polyline([start, start], {
          color: darkBase ? '#E0E7FF' : '#5E5CE6',
          weight: 1.8,
          opacity: 0.92,
          dashArray: '4 4',
          className: 'quadrant-line-glow',
          interactive: false,
        }).addTo(this.state.gridAnimLayer!);

        return {
          polyline,
          start,
          end,
          startDelay: idx * staggerMs,
          duration: singleDurationMs,
        };
      });

    this.state.gridElapsedMs = 0;
    this.state.gridTotalDurationMs =
      (this.state.gridSegments.length - 1) * staggerMs + singleDurationMs + 120;
    this.state.phase = 'grid';
  }

  private stepGridPhase(dt: number, speed: number): void {
    this.state.gridElapsedMs += dt * speed;
    const elapsed = this.state.gridElapsedMs;

    for (const seg of this.state.gridSegments) {
      const raw = (elapsed - seg.startDelay) / seg.duration;
      const t = Math.max(0, Math.min(1, raw));
      const eased = 1 - Math.pow(1 - t, 3);
      const curLat = seg.start[0] + (seg.end[0] - seg.start[0]) * eased;
      const curLng = seg.start[1] + (seg.end[1] - seg.start[1]) * eased;
      seg.polyline.setLatLngs([seg.start, [curLat, curLng]]);
    }

    if (elapsed >= this.state.gridTotalDurationMs) {
      this.finish();
    }
  }

  private finish(): void {
    const finishedId = this.state.parcelId;
    const finishedName = this.state.parcelName;

    this.hiddenGridParcelId = null;
    this.clearLayers();

    const parcel = finishedId ? this.hooks.getParcelById(finishedId) : undefined;
    if (parcel) {
      this.hooks.rerenderParcel(parcel);
      this.ngZone.run(() => {
        this.hooks.onFinished(parcel.name || finishedName);
      });
    }
  }

  private clearLayers(): void {
    if (this.state.rafId !== null) {
      cancelAnimationFrame(this.state.rafId);
      this.state.rafId = null;
    }

    if (this.state.traveledLayer) {
      this.map.removeLayer(this.state.traveledLayer);
    }
    if (this.state.pendingLayer) {
      this.map.removeLayer(this.state.pendingLayer);
    }
    if (this.state.riderMarker) {
      this.map.removeLayer(this.state.riderMarker);
    }
    if (this.state.gridAnimLayer) {
      this.map.removeLayer(this.state.gridAnimLayer);
    }

    this.state.traveledLayer = null;
    this.state.pendingLayer = null;
    this.state.riderMarker = null;
    this.state.gridAnimLayer = null;
    this.state.gridSegments = [];
    this.state.lineGeo = null;
    this.state.active = false;
    this.state.parcelId = null;
    this.state.lastTs = null;
  }
}
