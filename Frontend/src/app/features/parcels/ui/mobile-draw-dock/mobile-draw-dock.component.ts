import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { GeolocationStatus } from '@core/services/geolocation.service';
import { SharedUiModule } from '@shared/index';
import { LiveDraftTelemetry } from '../../models/parcel.model';

@Component({
  selector: 'app-mobile-draw-dock',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './mobile-draw-dock.component.html',
  styleUrl: './mobile-draw-dock.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileDrawDockComponent {
  readonly isDrawing = input<boolean>(false);
  readonly vertexCount = input<number>(0);
  readonly canClose = input<boolean>(false);
  readonly snappingToStart = input<boolean>(false);
  readonly hasSelfIntersection = input<boolean>(false);
  readonly reticleActive = input<boolean>(false);
  readonly gpsStatus = input<GeolocationStatus>('idle');
  readonly telemetry = input<LiveDraftTelemetry | null>(null);

  readonly toggleReticle = output<void>();
  readonly markCenter = output<void>();
  readonly markGps = output<void>();
  readonly undoVertex = output<void>();
  readonly closeParcel = output<void>();
  readonly cancelDraft = output<void>();

  readonly bearingLabel = computed(() => {
    const deg = this.telemetry()?.activeBearingDeg;
    if (deg === null || deg === undefined) {
      return '';
    }
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    return `${Math.round(deg)}° ${dirs[Math.round(deg / 45) % 8]}`;
  });
}
