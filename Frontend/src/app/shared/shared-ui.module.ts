import { NgModule } from '@angular/core';
import { FormatAreaPipe } from './pipes/format-area.pipe';
import { FormatCoordPipe } from './pipes/format-coord.pipe';
import { FormatDistancePipe } from './pipes/format-distance.pipe';
import { BottomSheetHandleComponent } from './ui/bottom-sheet-handle/bottom-sheet-handle.component';
import { ConfirmDialogComponent } from './ui/confirm-dialog/confirm-dialog.component';
import { MetricCardComponent } from './ui/metric-card/metric-card.component';
import { SectionCardComponent } from './ui/section-card/section-card.component';
import { ToastComponent } from './ui/toast/toast.component';

const SHARED_UI_ELEMENTS = [
  ToastComponent,
  MetricCardComponent,
  SectionCardComponent,
  BottomSheetHandleComponent,
  ConfirmDialogComponent,
  FormatAreaPipe,
  FormatCoordPipe,
  FormatDistancePipe,
];

/**
 * Módulo reutilizable que agrupa todos los componentes y pipes standalone de UI compartida.
 * Puede importarse directamente desde cualquier componente o módulo funcional de la aplicación.
 */
@NgModule({
  imports: [...SHARED_UI_ELEMENTS],
  exports: [...SHARED_UI_ELEMENTS],
})
export class SharedUiModule {}
