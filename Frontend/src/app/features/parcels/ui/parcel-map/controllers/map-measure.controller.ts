import * as L from 'leaflet';
import { LatLngTuple, LngLat } from '../../../models/parcel.model';
import { ParcelGeometryService } from '../../../services/parcel-geometry.service';

export class MapMeasureController {
  private readonly measureGroup: L.LayerGroup;
  private readonly rubberBandGroup: L.LayerGroup;

  constructor(
    map: L.Map,
    private readonly geometry: ParcelGeometryService
  ) {
    this.measureGroup = L.layerGroup().addTo(map);
    this.rubberBandGroup = L.layerGroup().addTo(map);
  }

  render(active: boolean, coords: LngLat[], darkBase: boolean): void {
    this.measureGroup.clearLayers();
    if (!active || coords.length === 0) {
      this.rubberBandGroup.clearLayers();
      return;
    }

    const latLngs: LatLngTuple[] = coords.map((pt) => [pt[1], pt[0]]);
    const strokeColor = darkBase ? '#38BDF8' : '#0284C7';

    if (coords.length >= 3 && !this.geometry.hasSelfIntersection(coords)) {
      L.polygon(latLngs, {
        stroke: false,
        fillColor: '#0EA5E9',
        fillOpacity: darkBase ? 0.22 : 0.14,
        interactive: false,
      }).addTo(this.measureGroup);

      const areaM2 = this.geometry.computeMetrics(coords).areaM2;
      const centerPos = this.geometry.getLabelLatLng(coords);
      const areaText =
        areaM2 >= 10000 ? `${(areaM2 / 10000).toFixed(2)} ha` : `${areaM2.toFixed(0)} m²`;

      L.marker(centerPos, {
        interactive: false,
        zIndexOffset: 540,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: `<div class="measure-area-pill">Área: ${areaText}</div>`,
          iconSize: [0, 0],
        }),
      }).addTo(this.measureGroup);
    }

    if (latLngs.length >= 2) {
      L.polyline(latLngs, {
        color: strokeColor,
        weight: 3.5,
        dashArray: '8 5',
        interactive: false,
      }).addTo(this.measureGroup);

      for (let i = 1; i < coords.length; i++) {
        const segM = this.geometry.computeSegmentDistanceM(coords[i - 1], coords[i]);
        const mid: LatLngTuple = [
          (latLngs[i - 1][0] + latLngs[i][0]) / 2,
          (latLngs[i - 1][1] + latLngs[i][1]) / 2,
        ];
        L.marker(mid, {
          interactive: false,
          zIndexOffset: 620,
          icon: L.divIcon({
            className: 'custom-div-icon',
            html: `<div class="segment-distance-pill">${this.formatMeters(segM)}</div>`,
            iconSize: [0, 0],
          }),
        }).addTo(this.measureGroup);
      }
    }

    latLngs.forEach((ll, idx) => {
      L.marker(ll, {
        interactive: false,
        zIndexOffset: 860,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: `<div class="measure-pin">M${idx + 1}</div>`,
          iconSize: [0, 0],
        }),
      }).addTo(this.measureGroup);
    });
  }

  updateRubberBand(active: boolean, coords: LngLat[], cursor: L.LatLng, darkBase: boolean): void {
    this.rubberBandGroup.clearLayers();
    if (!active || coords.length === 0) {
      return;
    }

    const last = coords[coords.length - 1];
    const target: LngLat = [cursor.lng, cursor.lat];
    const lastLatLng: LatLngTuple = [last[1], last[0]];
    const targetLatLng: LatLngTuple = [cursor.lat, cursor.lng];

    L.polyline([lastLatLng, targetLatLng], {
      color: darkBase ? '#38BDF8' : '#0284C7',
      weight: 3,
      opacity: 0.9,
      dashArray: '6 6',
      className: 'rubber-band-line',
      interactive: false,
    }).addTo(this.rubberBandGroup);

    const segM = this.geometry.computeSegmentDistanceM(last, target);
    const bearing = Math.round(this.geometry.computeBearingDeg(last, target));
    const mid: LatLngTuple = [
      (lastLatLng[0] + targetLatLng[0]) / 2,
      (lastLatLng[1] + targetLatLng[1]) / 2,
    ];

    L.marker(mid, {
      interactive: false,
      zIndexOffset: 760,
      icon: L.divIcon({
        className: 'custom-div-icon',
        html: `<div class="cursor-live-pill">${this.formatMeters(segM)} · ${bearing}°</div>`,
        iconSize: [0, 0],
      }),
    }).addTo(this.rubberBandGroup);
  }

  clearRubberBand(): void {
    this.rubberBandGroup.clearLayers();
  }

  destroy(): void {
    this.measureGroup.clearLayers();
    this.rubberBandGroup.clearLayers();
  }

  private formatMeters(meters: number): string {
    if (meters >= 1000) {
      return `${(meters / 1000).toFixed(2)} km`;
    }
    return `${meters < 100 ? meters.toFixed(1) : meters.toFixed(0)} m`;
  }
}
