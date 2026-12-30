import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { GeolocationStatus } from '@core/services/geolocation.service';
import { SharedUiModule } from '@shared/index';
import { LiveDraftTelemetry, VertexGeoDetail } from '../../models/parcel.model';

@Component({
  selector: 'app-drawing-controls',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './drawing-controls.component.html',
  styleUrl: './drawing-controls.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DrawingControlsComponent {
  readonly isDrawing = input<boolean>(false);
  readonly vertexCount = input<number>(0);
  readonly canClose = input<boolean>(false);
  readonly vertices = input<VertexGeoDetail[]>([]);
  readonly telemetry = input<LiveDraftTelemetry | null>(null);
  readonly gpsStatus = input<GeolocationStatus>('idle');
  readonly gpsAccuracy = input<number | null>(null);

  readonly toggleDraw = output<void>();
  readonly closeParcel = output<void>();
  readonly undoVertex = output<void>();
  readonly cancelDraft = output<void>();
  readonly markGpsVertex = output<void>();
  readonly copyCoord = output<string>();

  onCopyVertex(vertex: VertexGeoDetail): void {
    this.copyCoord.emit(`${vertex.lat.toFixed(6)}, ${vertex.lng.toFixed(6)}`);
  }
}
