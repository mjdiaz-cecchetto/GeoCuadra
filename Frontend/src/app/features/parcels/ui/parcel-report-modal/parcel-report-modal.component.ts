import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  input,
  output,
} from '@angular/core';
import { SharedUiModule } from '@shared/index';
import {
  LngLat,
  Parcel,
  ParcelGeoSummary,
  ParcelMetrics,
  SUB_QUADRANT_STATUS_MAP,
  SubQuadrantView,
} from '../../models/parcel.model';

interface SvgVertexPoint {
  label: string;
  x: number;
  y: number;
}

interface SvgSubCell {
  code: string;
  points: string;
  cx: number;
  cy: number;
  color: string;
  fillOpacity: number;
}

interface ParcelSketchData {
  polygonPoints: string;
  vertices: SvgVertexPoint[];
  subCells: SvgSubCell[];
  scaleBarPx: number;
  scaleBarLabel: string;
}

const SVG_W = 360;
const SVG_H = 240;
const SVG_PAD = 30;

@Component({
  selector: 'app-parcel-report-modal',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './parcel-report-modal.component.html',
  styleUrl: './parcel-report-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParcelReportModalComponent {
  readonly open = input<boolean>(false);
  readonly parcel = input<Parcel | null>(null);
  readonly metrics = input<ParcelMetrics | null>(null);
  readonly geoSummary = input<ParcelGeoSummary | null>(null);
  readonly subQuadrants = input<SubQuadrantView[]>([]);

  readonly closeReport = output<void>();

  readonly statusMetaMap = SUB_QUADRANT_STATUS_MAP;

  readonly generatedAt = computed(() => {
    // Re-calcula cuando se abre la ficha
    if (!this.open()) {
      return '';
    }
    return new Date().toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  });

  readonly areaHectaresText = computed(() => {
    const m = this.metrics();
    if (!m) {
      return '—';
    }
    return `${(m.areaM2 / 10000).toFixed(4)} ha`;
  });

  readonly locationDisplay = computed(() => {
    const p = this.parcel();
    if (!p) {
      return '';
    }
    return [p.city, p.province, p.country].filter((v) => !!v?.trim()).join(', ');
  });

  readonly areaSquareMetersText = computed(() => {
    const m = this.metrics();
    if (!m) {
      return '—';
    }
    return `${m.areaM2.toLocaleString('es-AR', { maximumFractionDigits: 1 })} m²`;
  });

  readonly sketch = computed<ParcelSketchData | null>(() => {
    const parcel = this.parcel();
    if (!parcel || parcel.coords.length < 3) {
      return null;
    }

    const coords = parcel.coords;
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;

    for (const [lng, lat] of coords) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }

    const meanLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
    const cosLat = Math.max(0.15, Math.cos(meanLatRad));
    const spanX = Math.max((maxLng - minLng) * cosLat, 1e-6);
    const spanY = Math.max(maxLat - minLat, 1e-6);

    const availW = SVG_W - SVG_PAD * 2;
    const availH = SVG_H - SVG_PAD * 2 - 14;
    const scale = Math.min(availW / spanX, availH / spanY);

    const drawW = spanX * scale;
    const drawH = spanY * scale;
    const offsetX = (SVG_W - drawW) / 2;
    const offsetY = (SVG_H - 12 - drawH) / 2;

    const project = (pt: LngLat): { x: number; y: number } => ({
      x: offsetX + (pt[0] - minLng) * cosLat * scale,
      y: offsetY + (maxLat - pt[1]) * scale,
    });

    const vertices: SvgVertexPoint[] = coords.map((pt, idx) => {
      const p = project(pt);
      return {
        label: `P${idx + 1}`,
        x: Number(p.x.toFixed(1)),
        y: Number(p.y.toFixed(1)),
      };
    });

    const polygonPoints = vertices.map((v) => `${v.x},${v.y}`).join(' ');

    const subCells: SvgSubCell[] = this.subQuadrants().map((cell) => {
      const pts = cell.coords
        .map((pt) => {
          const p = project(pt);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ');
      const centerPt = project([cell.centroid[1], cell.centroid[0]]);
      return {
        code: cell.code,
        points: pts,
        cx: Number(centerPt.x.toFixed(1)),
        cy: Number(centerPt.y.toFixed(1)),
        color: cell.color,
        fillOpacity: cell.status === 'Pendiente' ? 0.04 : 0.28,
      };
    });

    // Barra de escala aproximada (1 grado lat ~ 111.320 m)
    const metersPerPx = 111320 / scale;
    const niceSteps = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
    const targetMeters = metersPerPx * 72;
    let chosenMeters = niceSteps[0];
    for (const step of niceSteps) {
      if (step <= targetMeters * 1.25) {
        chosenMeters = step;
      }
    }
    const scaleBarPx = Math.max(28, Math.min(110, Math.round(chosenMeters / metersPerPx)));
    const scaleBarLabel =
      chosenMeters >= 1000 ? `${chosenMeters / 1000} km` : `${chosenMeters} m`;

    return {
      polygonPoints,
      vertices,
      subCells,
      scaleBarPx,
      scaleBarLabel,
    };
  });

  onPrint(): void {
    window.print();
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.open()) {
      this.closeReport.emit();
    }
  }
}
