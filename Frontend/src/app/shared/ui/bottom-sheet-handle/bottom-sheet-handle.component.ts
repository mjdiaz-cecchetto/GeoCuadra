import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export type BottomSheetSnap = 'collapsed' | 'half' | 'expanded';

@Component({
  selector: 'app-bottom-sheet-handle',
  standalone: true,
  templateUrl: './bottom-sheet-handle.component.html',
  styleUrl: './bottom-sheet-handle.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BottomSheetHandleComponent {
  readonly snap = input<BottomSheetSnap>('half');
  readonly label = input<string>('Panel');

  readonly snapChange = output<BottomSheetSnap>();
  readonly dragStart = output<number>();
  readonly dragMove = output<number>();
  readonly dragEnd = output<number>();

  private touchStartY = 0;
  private isDragging = false;
  private lastTouchY = 0;

  onTouchStart(event: TouchEvent): void {
    if (event.touches.length !== 1) {
      return;
    }
    this.touchStartY = event.touches[0].clientY;
    this.lastTouchY = this.touchStartY;
    this.isDragging = true;
    this.dragStart.emit(this.touchStartY);
  }

  onTouchMove(event: TouchEvent): void {
    if (!this.isDragging || event.touches.length !== 1) {
      return;
    }
    const currentY = event.touches[0].clientY;
    this.lastTouchY = currentY;
    const deltaY = currentY - this.touchStartY;
    if (Math.abs(deltaY) > 4) {
      event.preventDefault();
    }
    this.dragMove.emit(deltaY);
  }

  onTouchEnd(): void {
    if (!this.isDragging) {
      return;
    }
    this.isDragging = false;
    this.dragEnd.emit(this.lastTouchY - this.touchStartY);
  }

  onCycleSnap(): void {
    const current = this.snap();
    const next: BottomSheetSnap =
      current === 'collapsed' ? 'half' : current === 'half' ? 'expanded' : 'collapsed';
    this.snapChange.emit(next);
  }
}
