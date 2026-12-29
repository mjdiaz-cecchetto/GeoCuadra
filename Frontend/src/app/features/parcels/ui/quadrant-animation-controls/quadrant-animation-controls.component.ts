import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MAP_CONFIG } from '@core/config/map.config';
import { SharedUiModule } from '@shared/index';
import { ANIM_SPEED_OPTIONS, AnimSpeed } from '../../models/parcel.model';

@Component({
  selector: 'app-quadrant-animation-controls',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './quadrant-animation-controls.component.html',
  styleUrl: './quadrant-animation-controls.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuadrantAnimationControlsComponent {
  readonly showGrid = input<boolean>(true);
  readonly gridCols = input<number>(MAP_CONFIG.defaultGridCols);
  readonly gridRows = input<number>(MAP_CONFIG.defaultGridRows);
  readonly animSpeed = input<AnimSpeed>(1);

  readonly showGridChange = output<boolean>();
  readonly gridColsChange = output<number>();
  readonly gridRowsChange = output<number>();
  readonly replayAnimation = output<void>();
  readonly animSpeedChange = output<AnimSpeed>();

  readonly minGrid = MAP_CONFIG.minGridSize;
  readonly maxGrid = MAP_CONFIG.maxGridSize;
  readonly speedOptions = ANIM_SPEED_OPTIONS;

  onToggleGrid(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    this.showGridChange.emit(inputEl.checked);
  }

  onGridColsChange(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    this.gridColsChange.emit(Number(inputEl.value));
  }

  onGridRowsChange(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    this.gridRowsChange.emit(Number(inputEl.value));
  }

  onSpeedChange(event: Event): void {
    const selectEl = event.target as HTMLSelectElement;
    const speed = Number(selectEl.value) as AnimSpeed;
    this.animSpeedChange.emit(speed);
  }
}
