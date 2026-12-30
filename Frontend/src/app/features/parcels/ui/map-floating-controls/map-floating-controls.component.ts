import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { GeolocationStatus } from '@core/services/geolocation.service';
import { BottomSheetSnap } from '@shared/index';

@Component({
  selector: 'app-map-floating-controls',
  standalone: true,
  templateUrl: './map-floating-controls.component.html',
  styleUrl: './map-floating-controls.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapFloatingControlsComponent {
  readonly isDrawing = input<boolean>(false);
  readonly isMeasuring = input<boolean>(false);
  readonly hasBottomDock = input<boolean>(false);
  readonly rightDrawerOpen = input<boolean>(false);
  readonly parcelCount = input<number>(0);
  readonly sheetSnap = input<BottomSheetSnap>('half');
  readonly gpsStatus = input<GeolocationStatus>('idle');

  readonly zoomIn = output<void>();
  readonly zoomOut = output<void>();
  readonly centerMap = output<void>();
  readonly locateMe = output<void>();
  readonly toggleDraw = output<void>();
  readonly toggleMeasure = output<void>();
  readonly toggleParcelsPalette = output<void>();
}
