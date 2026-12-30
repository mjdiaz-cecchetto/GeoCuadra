import * as L from 'leaflet';
import { BaseMapLayerId, MAP_CONFIG } from '@core/config/map.config';
import { GpsPosition } from '@core/services/geolocation.service';
import { LatLngTuple, Parcel, SearchPin } from '../../../models/parcel.model';
import { ParcelGeometryService } from '../../../services/parcel-geometry.service';

export class MapBaseOverlaysController {
  private readonly baseLayerGroup: L.LayerGroup;
  private readonly historyOverlayGroup: L.LayerGroup;
  private readonly searchPinGroup: L.LayerGroup;
  private readonly gpsGroup: L.LayerGroup;
  private readonly rippleGroup: L.LayerGroup;

  private currentBaseLayer: BaseMapLayerId | null = null;
  private gpsAccuracyCircle: L.Circle | null = null;
  private gpsUserMarker: L.Marker | null = null;

  constructor(
    private readonly map: L.Map,
    private readonly geometry: ParcelGeometryService
  ) {
    this.baseLayerGroup = L.layerGroup().addTo(this.map);
    this.historyOverlayGroup = L.layerGroup().addTo(this.map);
    this.searchPinGroup = L.layerGroup().addTo(this.map);
    this.gpsGroup = L.layerGroup().addTo(this.map);
    this.rippleGroup = L.layerGroup().addTo(this.map);
  }

  applyBaseLayer(layerId: BaseMapLayerId): void {
    if (this.currentBaseLayer === layerId) {
      return;
    }

    this.currentBaseLayer = layerId;
    this.baseLayerGroup.clearLayers();

    if (layerId === 'streets') {
      let switched = false;
      const primary = L.tileLayer(MAP_CONFIG.primaryTileUrl, {
        attribution: MAP_CONFIG.primaryTileAttribution,
        maxZoom: MAP_CONFIG.maxZoom,
      });

      primary.on('tileerror', () => {
        if (switched || this.currentBaseLayer !== 'streets') {
          return;
        }
        switched = true;
        this.baseLayerGroup.removeLayer(primary);
        L.tileLayer(MAP_CONFIG.fallbackTileUrl, {
          attribution: MAP_CONFIG.fallbackTileAttribution,
          subdomains: MAP_CONFIG.fallbackSubdomains,
          maxZoom: MAP_CONFIG.maxZoom,
        }).addTo(this.baseLayerGroup);
      });

      primary.addTo(this.baseLayerGroup);
      return;
    }

    L.tileLayer(MAP_CONFIG.satelliteTileUrl, {
      attribution: MAP_CONFIG.satelliteTileAttribution,
      maxNativeZoom: MAP_CONFIG.maxZoom,
      maxZoom: MAP_CONFIG.maxZoom,
    }).addTo(this.baseLayerGroup);

    if (layerId === 'hybrid') {
      L.tileLayer(MAP_CONFIG.hybridRoadsTileUrl, {
        attribution: MAP_CONFIG.hybridOverlayAttribution,
        maxNativeZoom: MAP_CONFIG.maxZoom,
        maxZoom: MAP_CONFIG.maxZoom,
        opacity: 0.85,
      }).addTo(this.baseLayerGroup);

      L.tileLayer(MAP_CONFIG.hybridLabelsTileUrl, {
        maxNativeZoom: MAP_CONFIG.maxZoom,
        maxZoom: MAP_CONFIG.maxZoom,
        opacity: 0.95,
      }).addTo(this.baseLayerGroup);
    }
  }

  renderGpsPosition(pos: GpsPosition | null): void {
    if (!pos) {
      this.gpsGroup.clearLayers();
      this.gpsAccuracyCircle = null;
      this.gpsUserMarker = null;
      return;
    }

    const latLng: LatLngTuple = [pos.lat, pos.lng];
    const radius = Math.max(pos.accuracy, 4);

    if (!this.gpsAccuracyCircle) {
      this.gpsAccuracyCircle = L.circle(latLng, {
        radius,
        color: '#3B82F6',
        weight: 1.5,
        opacity: 0.65,
        fillColor: '#3B82F6',
        fillOpacity: 0.16,
        interactive: false,
      }).addTo(this.gpsGroup);
    } else {
      this.gpsAccuracyCircle.setLatLng(latLng);
      this.gpsAccuracyCircle.setRadius(radius);
    }

    if (!this.gpsUserMarker) {
      this.gpsUserMarker = L.marker(latLng, {
        interactive: false,
        zIndexOffset: 950,
        icon: L.divIcon({
          className: 'custom-div-icon',
          html: '<div class="gps-user-marker"><span class="gps-user-pulse"></span><span class="gps-user-dot"></span></div>',
          iconSize: [0, 0],
        }),
      }).addTo(this.gpsGroup);
    } else {
      this.gpsUserMarker.setLatLng(latLng);
    }
  }

  renderSearchPin(pin: SearchPin | null): void {
    this.searchPinGroup.clearLayers();
    if (!pin) {
      return;
    }

    L.marker([pin.lat, pin.lng], {
      interactive: false,
      zIndexOffset: 960,
      icon: L.divIcon({
        className: 'custom-div-icon',
        html: `<div class="search-pin-wrap"><div class="search-pin-label">${this.escapeHtml(pin.label)}</div><div class="search-pin-dot"></div></div>`,
        iconSize: [0, 0],
      }),
    }).addTo(this.searchPinGroup);
  }

  renderHistoryOverlay(historyParcel: Parcel | null): void {
    this.historyOverlayGroup.clearLayers();
    if (!historyParcel || historyParcel.coords.length < 3) {
      return;
    }

    const latLngs: LatLngTuple[] = historyParcel.coords.map((pt) => [pt[1], pt[0]]);
    L.polygon(latLngs, {
      color: '#F59E0B',
      weight: 4,
      opacity: 0.95,
      dashArray: '10 6',
      fillColor: '#F59E0B',
      fillOpacity: 0.08,
      interactive: false,
    }).addTo(this.historyOverlayGroup);

    const labelPos = this.geometry.getLabelLatLng(historyParcel.coords);
    L.marker(labelPos, {
      interactive: false,
      zIndexOffset: 620,
      icon: L.divIcon({
        className: 'custom-div-icon',
        html: `<div class="history-original-label">Original: ${this.escapeHtml(historyParcel.name)}</div>`,
        iconSize: [0, 0],
      }),
    }).addTo(this.historyOverlayGroup);
  }

  spawnRipple(latLng: LatLngTuple, variant: 'coral' | 'indigo' | 'emerald'): void {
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
      this.rippleGroup.removeLayer(marker);
    }, 760);
  }

  destroy(): void {
    this.baseLayerGroup.clearLayers();
    this.historyOverlayGroup.clearLayers();
    this.searchPinGroup.clearLayers();
    this.gpsGroup.clearLayers();
    this.rippleGroup.clearLayers();
    this.gpsAccuracyCircle = null;
    this.gpsUserMarker = null;
    this.currentBaseLayer = null;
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
