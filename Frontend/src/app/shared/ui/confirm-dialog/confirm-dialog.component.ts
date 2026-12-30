import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  input,
  output,
} from '@angular/core';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  templateUrl: './confirm-dialog.component.html',
  styleUrl: './confirm-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialogComponent {
  readonly open = input<boolean>(false);
  readonly title = input<string>('Confirmar acción');
  readonly message = input<string>('');
  readonly detail = input<string | null>(null);
  readonly confirmLabel = input<string>('Confirmar');
  readonly secondaryLabel = input<string | null>(null);
  readonly cancelLabel = input<string>('Cancelar');
  readonly variant = input<'danger' | 'primary'>('primary');

  readonly confirm = output<void>();
  readonly secondary = output<void>();
  readonly cancel = output<void>();

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.open()) {
      this.cancel.emit();
    }
  }

  onBackdropClick(): void {
    this.cancel.emit();
  }
}
