import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { BottomSheetSnap } from '@shared/index';
import { ExportFormat } from '../../models/parcel.model';

@Component({
  selector: 'app-side-panel-header',
  standalone: true,
  templateUrl: './side-panel-header.component.html',
  styleUrl: './side-panel-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidePanelHeaderComponent {
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  readonly title = input<string>('GeoCuadra');
  readonly subtitle = input<string>('Parcelas & Cuadrantes · Vista general');
  readonly activeParcelName = input<string | null>(null);
  readonly activeParcelColor = input<string | null>(null);
  readonly hasSelection = input<boolean>(false);
  readonly parcelCount = input<number>(0);
  readonly historyCount = input<number>(0);
  readonly parcelsPaletteOpen = input<boolean>(false);
  readonly canUndo = input<boolean>(false);
  readonly canRedo = input<boolean>(false);
  readonly undoLabel = input<string | null>(null);
  readonly redoLabel = input<string | null>(null);
  readonly sheetSnap = input<BottomSheetSnap>('half');

  readonly centerRequested = output<void>();
  readonly exportRequested = output<ExportFormat>();
  readonly importFileSelected = output<File>();
  readonly menuOpened = output<void>();
  readonly toggleParcelsPalette = output<void>();
  readonly undoRequested = output<void>();
  readonly redoRequested = output<void>();
  readonly toggleSheetRequested = output<void>();
  readonly returnToOverviewRequested = output<void>();

  readonly dataMenuOpen = signal<boolean>(false);

  toggleDataMenu(): void {
    const next = !this.dataMenuOpen();
    this.dataMenuOpen.set(next);
    if (next) {
      this.menuOpened.emit();
    }
  }

  onExport(format: ExportFormat): void {
    this.dataMenuOpen.set(false);
    this.exportRequested.emit(format);
  }

  onTriggerImport(): void {
    this.dataMenuOpen.set(false);
    this.fileInput()?.nativeElement.click();
  }

  onFileChange(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    if (file) {
      this.importFileSelected.emit(file);
    }
    inputEl.value = '';
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.dataMenuOpen()) {
      return;
    }
    const target = event.target as Node | null;
    if (target && !this.hostEl.nativeElement.contains(target)) {
      this.dataMenuOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.dataMenuOpen()) {
      this.dataMenuOpen.set(false);
    }
  }
}
