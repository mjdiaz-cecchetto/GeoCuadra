import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { SharedUiModule } from '@shared/index';
import {
  SUB_QUADRANT_STATUS_OPTIONS,
  SubQuadrantStatus,
  SubQuadrantView,
} from '../../models/parcel.model';

@Component({
  selector: 'app-sub-quadrant-inspector',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './sub-quadrant-inspector.component.html',
  styleUrl: './sub-quadrant-inspector.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubQuadrantInspectorComponent {
  readonly subQuadrants = input<SubQuadrantView[]>([]);
  readonly selectedCode = input<string | null>(null);
  readonly selectedCell = input<SubQuadrantView | null>(null);
  readonly disabled = input<boolean>(false);

  readonly selectCell = output<string>();
  readonly clearSelection = output<void>();
  readonly statusChange = output<{ code: string; status: SubQuadrantStatus }>();
  readonly notesChange = output<{ code: string; notes: string }>();
  readonly copyCentroid = output<{ text: string; label: string }>();

  readonly statusOptions = SUB_QUADRANT_STATUS_OPTIONS;
  readonly draftNotes = signal<string>('');

  readonly statusCounts = computed(() => {
    const counts: Record<SubQuadrantStatus, number> = {
      Pendiente: 0,
      Relevado: 0,
      Observado: 0,
      Ocupado: 0,
    };
    for (const cell of this.subQuadrants()) {
      counts[cell.status] += 1;
    }
    return counts;
  });

  readonly progressLabel = computed(() => {
    const total = this.subQuadrants().length;
    if (total === 0) {
      return '0';
    }
    const relevados = this.statusCounts().Relevado;
    return `${relevados}/${total} relevados`;
  });

  constructor() {
    effect(
      () => {
        const cell = this.selectedCell();
        this.draftNotes.set(cell?.notes ?? '');
      },
      { allowSignalWrites: true }
    );
  }

  onSelectCell(code: string): void {
    if (this.disabled()) {
      return;
    }
    if (this.selectedCode() === code) {
      this.clearSelection.emit();
      return;
    }
    this.selectCell.emit(code);
  }

  onStatusClick(status: SubQuadrantStatus): void {
    const cell = this.selectedCell();
    if (!cell || this.disabled()) {
      return;
    }
    this.statusChange.emit({ code: cell.code, status });
  }

  onNotesInput(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    this.draftNotes.set(inputEl.value);
  }

  onSaveNotes(): void {
    const cell = this.selectedCell();
    if (!cell || this.disabled()) {
      return;
    }
    this.notesChange.emit({ code: cell.code, notes: this.draftNotes() });
  }

  onCopyCentroid(): void {
    const cell = this.selectedCell();
    if (!cell) {
      return;
    }
    const text = `${cell.centroid[0].toFixed(6)}, ${cell.centroid[1].toFixed(6)}`;
    this.copyCentroid.emit({ text, label: `Centroide ${cell.code}` });
  }
}
