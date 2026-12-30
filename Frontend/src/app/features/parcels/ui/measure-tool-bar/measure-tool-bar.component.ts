import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SharedUiModule } from '@shared/index';
import { MeasureSummary } from '../../models/parcel.model';

@Component({
  selector: 'app-measure-tool-bar',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './measure-tool-bar.component.html',
  styleUrl: './measure-tool-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeasureToolBarComponent {
  readonly active = input<boolean>(false);
  readonly summary = input.required<MeasureSummary>();

  readonly undoPoint = output<void>();
  readonly clearPoints = output<void>();
  readonly copySummary = output<string>();
  readonly closeMeasure = output<void>();

  onCopy(): void {
    const s = this.summary();
    if (s.pointsCount < 2) {
      return;
    }
    const dist =
      s.totalDistanceM >= 1000
        ? `${(s.totalDistanceM / 1000).toFixed(2)} km`
        : `${s.totalDistanceM.toFixed(1)} m`;
    const areaPart =
      s.areaM2 !== null
        ? ` · Área: ${s.areaM2 >= 10000 ? `${(s.areaM2 / 10000).toFixed(2)} ha` : `${s.areaM2.toFixed(0)} m²`}`
        : '';
    this.copySummary.emit(`Distancia: ${dist}${areaPart}`);
  }
}
