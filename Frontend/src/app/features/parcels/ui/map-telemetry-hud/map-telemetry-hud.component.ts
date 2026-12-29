import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { SharedUiModule } from '@shared/index';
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

  readonly mobileExpanded = signal<boolean>(false);

  readonly statusHint = computed(() => {
    const count = this.vertexCount();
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
}
