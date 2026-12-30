import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { GeolocationStatus } from '@core/services/geolocation.service';

@Component({
  selector: 'app-mobile-draw-dock',
  standalone: true,
  templateUrl: './mobile-draw-dock.component.html',
  styleUrl: './mobile-draw-dock.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileDrawDockComponent {
  readonly isDrawing = input<boolean>(false);
  readonly vertexCount = input<number>(0);
  readonly canClose = input<boolean>(false);
  readonly snappingToStart = input<boolean>(false);
  readonly reticleActive = input<boolean>(false);
  readonly gpsStatus = input<GeolocationStatus>('idle');

  readonly toggleReticle = output<void>();
  readonly markCenter = output<void>();
  readonly markGps = output<void>();
  readonly undoVertex = output<void>();
  readonly closeParcel = output<void>();
  readonly cancelDraft = output<void>();
}
