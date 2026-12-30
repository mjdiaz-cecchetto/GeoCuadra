import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { GeolocationStatus, GpsPosition } from '@core/services/geolocation.service';
import { BottomSheetSnap, SharedUiModule } from '@shared/index';
import { LiveDraftTelemetry } from '../../models/parcel.model';

@Component({
  selector: 'app-map-telemetry-hud',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './map-telemetry-hud.component.html',
  styleUrl: './map-telemetry-hud.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapTelemetryHudComponent {
  readonly isDrawing = input<boolean>(false);
  readonly vertexCount = input<number>(0);
  readonly mapZoom = input<number>(15);
  readonly telemetry = input.required<LiveDraftTelemetry>();
  readonly gpsPosition = input<GpsPosition | null>(null);
  readonly gpsStatus = input<GeolocationStatus>('idle');
  readonly rightDrawerOpen = input<boolean>(false);
  readonly sheetSnap = input<BottomSheetSnap>('collapsed');
  readonly searchHiddenOnMobile = input<boolean>(false);

  readonly stopGps = output<void>();

  readonly mobileExpanded = signal<boolean>(false);

  readonly hideIdleOnMobile = computed(
    () => !this.isDrawing() && !this.searchHiddenOnMobile() && this.sheetSnap() !== 'collapsed'
  );

  readonly isGpsTracking = computed(
    () => this.gpsStatus() === 'locating' || this.gpsStatus() === 'active'
  );

  readonly statusHint = computed(() => {
    const count = this.vertexCount();
    if (this.telemetry().hasSelfIntersection) {
      return 'Bordes cruzados · Reubicá el punto para evitar auto-intersección';
    }
    if (this.telemetry().snappingToStart) {
      return 'Snap en P1 · Hacé clic para cerrar el cuadrante';
    }
    if (count === 0) {
      return 'Tocá el mapa para marcar P1 (inicio)';
    }
    if (count === 1) {
      return 'P1 fijado · Mové y marcá P2';
    }
    if (count === 2) {
      return 'P2 fijado · Marcá P3 para habilitar el cierre en P1';
    }
    return `P${count} fijado · Tocá P1 para cerrar (P1→…→P1)`;
  });

  readonly bearingText = computed(() => {
    const deg = this.telemetry().activeBearingDeg;
    if (deg === null) {
      return '—';
    }
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    const idx = Math.round(deg / 45) % 8;
    return `${Math.round(deg)}° ${dirs[idx]}`;
  });

  toggleMobileExpanded(): void {
    this.mobileExpanded.update((value) => !value);
  }

  onStopGps(event: MouseEvent): void {
    event.stopPropagation();
    this.stopGps.emit();
  }
}
