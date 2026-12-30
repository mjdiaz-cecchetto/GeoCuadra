import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SharedUiModule } from '@shared/index';
import { ParcelCutMode, SplitPieceDraft } from '../../models/parcel.model';

@Component({
  selector: 'app-parcel-split-bar',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './parcel-split-bar.component.html',
  styleUrl: './parcel-split-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParcelSplitBarComponent {
  readonly active = input<boolean>(false);
  readonly parcelName = input<string>('');
  readonly pieces = input<SplitPieceDraft[]>([]);
  readonly cutMode = input<ParcelCutMode>('straight');
  readonly cutPointsCount = input<number>(0);
  readonly canUndo = input<boolean>(false);
  readonly canConfirm = input<boolean>(false);

  readonly cutModeChange = output<ParcelCutMode>();
  readonly applyCut = output<void>();
  readonly undoStep = output<void>();
  readonly confirmSplit = output<void>();
  readonly cancelSplit = output<void>();
}
