import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { BottomSheetSnap } from '@shared/index';

@Component({
  selector: 'app-side-panel-header',
  standalone: true,
  templateUrl: './side-panel-header.component.html',
  styleUrl: './side-panel-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidePanelHeaderComponent {
  readonly title = input<string>('GeoCuadra');
  readonly subtitle = input<string>('Parcelas & Cuadrantes · Santiago del Estero');
  readonly parcelCount = input<number>(0);
  readonly sheetSnap = input<BottomSheetSnap>('half');

  readonly centerRequested = output<void>();
  readonly exportRequested = output<void>();
  readonly toggleSheetRequested = output<void>();
}
