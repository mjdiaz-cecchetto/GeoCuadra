import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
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
  readonly sheetSnap = input<BottomSheetSnap>('half');

  readonly zoomIn = output<void>();
  readonly zoomOut = output<void>();
  readonly centerMap = output<void>();
  readonly toggleDraw = output<void>();
}
