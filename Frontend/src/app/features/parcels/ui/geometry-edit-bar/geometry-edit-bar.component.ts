import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SharedUiModule } from '@shared/index';
import { ParcelMetrics } from '../../models/parcel.model';

@Component({
  selector: 'app-geometry-edit-bar',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './geometry-edit-bar.component.html',
  styleUrl: './geometry-edit-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GeometryEditBarComponent {
  readonly active = input<boolean>(false);
  readonly parcelName = input<string>('');
  readonly metrics = input<ParcelMetrics | null>(null);
  readonly activeVertexIndex = input<number | null>(null);
  readonly canRemoveVertex = input<boolean>(false);
  readonly hasSelfIntersection = input<boolean>(false);

  readonly removeActiveVertex = output<number>();
  readonly save = output<void>();
  readonly discard = output<void>();

  onRemoveActive(): void {
    const idx = this.activeVertexIndex();
    if (idx !== null && this.canRemoveVertex()) {
      this.removeActiveVertex.emit(idx);
    }
  }
}
