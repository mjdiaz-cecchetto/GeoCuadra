import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { NotificationService } from '@core/services/notification.service';
import { BottomSheetSnap, SharedUiModule } from '@shared/index';
import {
  AnimSpeed,
  ExportFormat,
  ImportMergeMode,
  LngLat,
  Parcel,
  ParcelHistoryRecord,
  ParcelUpdatePayload,
} from '../../models/parcel.model';
import { ParcelStateService } from '../../services/parcel-state.service';
import { DrawingControlsComponent } from '../../ui/drawing-controls/drawing-controls.component';
import { GeometryEditBarComponent } from '../../ui/geometry-edit-bar/geometry-edit-bar.component';
import { MapFloatingControlsComponent } from '../../ui/map-floating-controls/map-floating-controls.component';
import { MapLayerSwitcherComponent } from '../../ui/map-layer-switcher/map-layer-switcher.component';
import { MapSearchBarComponent } from '../../ui/map-search-bar/map-search-bar.component';
import { MapTelemetryHudComponent } from '../../ui/map-telemetry-hud/map-telemetry-hud.component';
import { MeasureToolBarComponent } from '../../ui/measure-tool-bar/measure-tool-bar.component';
import { MobileDrawDockComponent } from '../../ui/mobile-draw-dock/mobile-draw-dock.component';
import { ParcelFormComponent } from '../../ui/parcel-form/parcel-form.component';
import { CursorUpdateEvent, ParcelMapComponent } from '../../ui/parcel-map/parcel-map.component';
import { ParcelPhotosGalleryComponent } from '../../ui/parcel-photos-gallery/parcel-photos-gallery.component';
import { ParcelReportModalComponent } from '../../ui/parcel-report-modal/parcel-report-modal.component';
import { ParcelSplitBarComponent } from '../../ui/parcel-split-bar/parcel-split-bar.component';
import { QuadrantAnimationControlsComponent } from '../../ui/quadrant-animation-controls/quadrant-animation-controls.component';
import {
  SavedParcelsDrawerComponent,
  SavedParcelsTab,
} from '../../ui/saved-parcels-drawer/saved-parcels-drawer.component';
import { SidePanelHeaderComponent } from '../../ui/side-panel-header/side-panel-header.component';
import { SubQuadrantInspectorComponent } from '../../ui/sub-quadrant-inspector/sub-quadrant-inspector.component';

interface PendingImportState {
  filename: string;
  format: ExportFormat;
  parcels: Parcel[];
  skippedCount: number;
}

type MobilePanelTab = 'parcel' | 'quadrant' | 'photos';

@Component({
  selector: 'app-parcels-workspace',
  standalone: true,
  imports: [
    SharedUiModule,
    ParcelMapComponent,
    MapTelemetryHudComponent,
    MapSearchBarComponent,
    MapLayerSwitcherComponent,
    MapFloatingControlsComponent,
    MobileDrawDockComponent,
    GeometryEditBarComponent,
    ParcelSplitBarComponent,
    MeasureToolBarComponent,
    SavedParcelsDrawerComponent,
    ParcelReportModalComponent,
    SidePanelHeaderComponent,
    DrawingControlsComponent,
    QuadrantAnimationControlsComponent,
    SubQuadrantInspectorComponent,
    ParcelFormComponent,
    ParcelPhotosGalleryComponent,
  ],
  templateUrl: './parcels-workspace.component.html',
  styleUrl: './parcels-workspace.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParcelsWorkspaceComponent {
  readonly state = inject(ParcelStateService);
  private readonly notifications = inject(NotificationService);

  readonly sheetSnap = signal<BottomSheetSnap>(
    typeof window !== 'undefined' && window.innerWidth < 900 ? 'collapsed' : 'half'
  );
  readonly mobilePanelTab = signal<MobilePanelTab>('parcel');
  readonly mobileReticle = signal<boolean>(false);
  readonly draggingHeightPx = signal<number | null>(null);
  readonly isDraggingSheet = computed(() => this.draggingHeightPx() !== null);

  readonly parcelsPaletteOpen = signal<boolean>(
    typeof window !== 'undefined' && window.innerWidth >= 1200
  );
  readonly parcelsPaletteTab = signal<SavedParcelsTab>('active');

  readonly deleteDialogOpen = signal<boolean>(false);
  readonly reportModalOpen = signal<boolean>(false);
  readonly pendingImport = signal<PendingImportState | null>(null);
  readonly pendingRestoreHistory = signal<ParcelHistoryRecord | null>(null);

  readonly mobilePanelTabIndex = computed<number>(() => {
    const tab = this.mobilePanelTab();
    return tab === 'parcel' ? 0 : tab === 'quadrant' ? 1 : 2;
  });

  readonly deleteDialogMessage = computed(() => {
    const parcel = this.state.selectedParcel();
    if (!parcel) {
      return '¿Confirmás la eliminación de esta parcela?';
    }
    return `¿Querés eliminar "${parcel.name}"? Podés deshacerlo luego con Deshacer (Ctrl+Z).`;
  });

  readonly deleteDialogDetail = computed(() => {
    const metrics = this.state.selectedMetrics();
    if (!metrics) {
      return null;
    }
    const areaText =
      metrics.areaM2 >= 10000
        ? `${(metrics.areaM2 / 10000).toFixed(2)} ha`
        : `${metrics.areaM2.toFixed(0)} m²`;
    return `${areaText} · Perímetro ${metrics.perimeterM.toFixed(0)} m · ${metrics.vertices} vértices`;
  });

  readonly importDialogTitle = computed(() => {
    const pending = this.pendingImport();
    if (!pending) {
      return 'Importar parcelas';
    }
    const count = pending.parcels.length;
    return `Importar ${count} ${count === 1 ? 'parcela' : 'parcelas'} (${pending.format.toUpperCase()})`;
  });

  readonly importDialogMessage = computed(() => {
    const pending = this.pendingImport();
    if (!pending) {
      return '';
    }
    return `Se leyeron ${pending.parcels.length} ${pending.parcels.length === 1 ? 'polígono válido' : 'polígonos válidos'} de "${pending.filename}". ¿Querés sumarlos a las parcelas actuales o reemplazarlas?`;
  });

  readonly importDialogDetail = computed(() => {
    const pending = this.pendingImport();
    if (!pending || pending.skippedCount === 0) {
      return null;
    }
    return `${pending.skippedCount} ${pending.skippedCount === 1 ? 'registro omitido' : 'registros omitidos'} por no tener un polígono válido.`;
  });

  readonly restoreDialogMessage = computed(() => {
    const rec = this.pendingRestoreHistory();
    if (!rec) {
      return '';
    }
    return `¿Querés restaurar la parcela original "${rec.originalParcel.name}"? Las ${rec.childNames.length} partes derivadas de esa división se reemplazarán por el polígono original intacto.`;
  });

  readonly restoreDialogDetail = computed(() => {
    const rec = this.pendingRestoreHistory();
    if (!rec) {
      return null;
    }
    const areaText =
      rec.originalAreaM2 >= 10000
        ? `${(rec.originalAreaM2 / 10000).toFixed(2)} ha`
        : `${rec.originalAreaM2.toFixed(0)} m²`;
    return `Superficie original: ${areaText} · Perímetro ${rec.originalPerimeterM.toFixed(0)} m`;
  });

  private dragStartHeightPx = 0;

  constructor() {
    effect(
      () => {
        const drawing = this.state.isDrawing();
        if (drawing && this.isMobileViewport()) {
          this.sheetSnap.set('collapsed');
          this.parcelsPaletteOpen.set(false);
          this.mobileReticle.set(true);
        }
        if (!drawing) {
          this.mobileReticle.set(false);
        }
      },
      { allowSignalWrites: true }
    );

    effect(
      () => {
        const busyOnMap =
          this.state.isEditingGeometry() ||
          this.state.isSplittingParcel() ||
          this.state.isMeasuring();
        if (busyOnMap && this.isMobileViewport()) {
          this.sheetSnap.set('collapsed');
          this.parcelsPaletteOpen.set(false);
        }
      },
      { allowSignalWrites: true }
    );
  }

  onMapClick(coord: LngLat): void {
    this.state.addDraftVertex(coord);
  }

  onCursorMove(event: CursorUpdateEvent): void {
    this.state.updateCursor(event.coord, event.snappingToStart);
  }

  onParcelSelectFromMap(parcelId: string): void {
    const wasSelected = this.state.selectedParcelId() === parcelId;
    this.state.selectParcel(parcelId, false);
    this.mobilePanelTab.set('parcel');

    if (this.isMobileViewport()) {
      if (this.sheetSnap() === 'collapsed') {
        this.sheetSnap.set('half');
      }
      if (!wasSelected) {
        setTimeout(() => this.state.focusSelectedParcel(), 70);
      }
    }
  }

  onSubQuadrantSelectFromMap(event: { parcelId: string; code: string }): void {
    this.state.selectSubQuadrant(event.parcelId, event.code);
    if (this.isMobileViewport()) {
      this.mobilePanelTab.set('quadrant');
      if (this.sheetSnap() === 'collapsed') {
        this.sheetSnap.set('half');
      }
    }
  }

  onReturnToOverview(): void {
    this.mobilePanelTab.set('parcel');
    if (this.isMobileViewport()) {
      this.sheetSnap.set('collapsed');
      this.parcelsPaletteOpen.set(false);
      this.state.returnToOverview(false);
      setTimeout(() => this.state.centerMap(), 70);
      return;
    }
    this.state.returnToOverview(true);
  }

  setMobilePanelTab(tab: MobilePanelTab): void {
    this.mobilePanelTab.set(tab);
    if (this.isMobileViewport() && this.sheetSnap() === 'collapsed') {
      this.sheetSnap.set('half');
    }
  }

  onSubQuadrantSelectFromPanel(code: string): void {
    const selectedId = this.state.selectedParcelId();
    if (selectedId) {
      this.state.selectSubQuadrant(selectedId, code);
    }
  }

  onParcelSelectFromDrawer(parcelId: string): void {
    this.mobilePanelTab.set('parcel');
    if (this.isMobileViewport()) {
      this.state.selectParcel(parcelId, false);
      this.parcelsPaletteOpen.set(false);
      this.sheetSnap.set('half');
      setTimeout(() => this.state.focusSelectedParcel(), 80);
      return;
    }
    this.state.selectParcel(parcelId, true);
  }

  onParcelsPaletteTabChange(tab: SavedParcelsTab): void {
    this.parcelsPaletteTab.set(tab);
  }

  onStartSplitFromDrawer(parcelId: string): void {
    this.state.startParcelSplit(parcelId);
    if (this.isMobileViewport()) {
      this.parcelsPaletteOpen.set(false);
    }
  }

  onOpenReportForSelected(): void {
    if (!this.state.selectedParcel()) {
      return;
    }
    this.reportModalOpen.set(true);
  }

  onOpenReportFromDrawer(parcelId: string): void {
    this.state.selectParcel(parcelId, false);
    if (this.isMobileViewport()) {
      this.parcelsPaletteOpen.set(false);
    }
    this.reportModalOpen.set(true);
  }

  onSearchLocationSelected(event: { lat: number; lng: number; label: string }): void {
    this.state.focusSearchResult(event.lat, event.lng, event.label);
  }

  @HostListener('document:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey)) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    if (
      this.deleteDialogOpen() ||
      this.reportModalOpen() ||
      this.pendingImport() !== null ||
      this.pendingRestoreHistory() !== null
    ) {
      return;
    }

    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) {
      if (this.state.canUndo()) {
        event.preventDefault();
        this.state.undo();
      }
      return;
    }

    if (key === 'y' || (key === 'z' && event.shiftKey)) {
      if (this.state.canRedo()) {
        event.preventDefault();
        this.state.redo();
      }
    }
  }

  onToggleParcelsPalette(): void {
    this.parcelsPaletteOpen.update((open) => !open);
  }

  onOpenOriginHistory(parentParcelId: string): void {
    this.parcelsPaletteTab.set('history');
    this.parcelsPaletteOpen.set(true);
    const rec = this.state.findHistoryRecordByParentId(parentParcelId);
    if (rec && this.state.highlightedHistoryId() !== rec.id) {
      this.state.toggleHistoryOverlay(rec.id);
    }
  }

  onRequestRestoreHistory(record: ParcelHistoryRecord): void {
    this.pendingRestoreHistory.set(record);
  }

  onConfirmRestoreHistory(): void {
    const rec = this.pendingRestoreHistory();
    this.pendingRestoreHistory.set(null);
    if (!rec) {
      return;
    }
    this.state.restoreHistoryRecord(rec.id);
  }

  onCancelRestoreHistory(): void {
    this.pendingRestoreHistory.set(null);
  }

  onAnimationFinished(parcelName: string): void {
    this.state.notifyAnimationFinished(parcelName);
    if (this.isMobileViewport() && this.sheetSnap() === 'collapsed') {
      this.sheetSnap.set('half');
    }
  }

  onSaveParcel(payload: ParcelUpdatePayload): void {
    this.state.updateSelectedParcel(payload);
  }

  onRequestDeleteParcel(): void {
    if (!this.state.selectedParcel()) {
      return;
    }
    this.deleteDialogOpen.set(true);
  }

  onConfirmDeleteParcel(): void {
    this.deleteDialogOpen.set(false);
    this.state.deleteSelectedParcel();
  }

  onCancelDeleteParcel(): void {
    this.deleteDialogOpen.set(false);
  }

  onDataMenuOpened(): void {
    if (this.isMobileViewport() && this.sheetSnap() === 'collapsed') {
      this.sheetSnap.set('half');
    }
  }

  async onImportFileSelected(file: File): Promise<void> {
    try {
      const content = await file.text();
      const result = this.state.parseImportFile(file.name, content);

      if (result.parcels.length === 0) {
        this.notifications.show(
          result.warnings[0] || 'No se encontraron parcelas válidas en el archivo.',
          3400
        );
        return;
      }

      if (this.state.parcels().length === 0) {
        this.state.applyImportedParcels(result.parcels, 'replace', result.format);
        return;
      }

      this.pendingImport.set({
        filename: file.name,
        format: result.format,
        parcels: result.parcels,
        skippedCount: result.skippedCount,
      });
    } catch {
      this.notifications.show('Error al leer el archivo seleccionado.', 3200);
    }
  }

  onConfirmImport(mode: ImportMergeMode): void {
    const pending = this.pendingImport();
    this.pendingImport.set(null);
    if (!pending) {
      return;
    }
    this.state.applyImportedParcels(pending.parcels, mode, pending.format);
  }

  onCancelImport(): void {
    this.pendingImport.set(null);
  }

  onAnimSpeedChange(speed: AnimSpeed): void {
    this.state.setAnimSpeed(speed);
  }

  onCopyDraftCoord(text: string): void {
    this.state.copyCoordinates(text, 'Vértice');
  }

  onCopyFormCoord(event: { text: string; label: string }): void {
    this.state.copyCoordinates(event.text, event.label);
  }

  onCopyMeasureSummary(text: string): void {
    this.state.copyCoordinates(text, 'Medición');
  }

  onToggleMobileReticle(): void {
    this.mobileReticle.update((active) => !active);
  }

  onToggleSheetHeader(): void {
    if (!this.isMobileViewport()) {
      return;
    }
    const current = this.sheetSnap();
    this.sheetSnap.set(current === 'collapsed' ? 'half' : 'collapsed');
  }

  onSheetSnapChange(next: BottomSheetSnap): void {
    this.sheetSnap.set(next);
  }

  onSheetDragStart(): void {
    if (!this.isMobileViewport()) {
      return;
    }
    this.dragStartHeightPx = this.getSnapHeightPx(this.sheetSnap());
    this.draggingHeightPx.set(this.dragStartHeightPx);
  }

  onSheetDragMove(deltaY: number): void {
    if (!this.isMobileViewport()) {
      return;
    }
    const minPx = 60;
    const maxPx = Math.round(window.innerHeight * 0.82);
    const nextPx = Math.max(minPx, Math.min(maxPx, this.dragStartHeightPx - deltaY));
    this.draggingHeightPx.set(nextPx);
  }

  onSheetDragEnd(deltaY: number): void {
    const finalPx = this.draggingHeightPx();
    this.draggingHeightPx.set(null);
    if (finalPx === null || !this.isMobileViewport()) {
      return;
    }

    const vh = window.innerHeight;
    const ratio = finalPx / vh;

    // Gesto rápido hacia abajo / arriba
    if (deltaY > 50) {
      this.sheetSnap.set(this.sheetSnap() === 'expanded' ? 'half' : 'collapsed');
      return;
    }
    if (deltaY < -50) {
      this.sheetSnap.set(this.sheetSnap() === 'collapsed' ? 'half' : 'expanded');
      return;
    }

    // Snap por altura final
    if (ratio < 0.24) {
      this.sheetSnap.set('collapsed');
    } else if (ratio < 0.6) {
      this.sheetSnap.set('half');
    } else {
      this.sheetSnap.set('expanded');
    }
  }

  private getSnapHeightPx(snap: BottomSheetSnap): number {
    const vh = typeof window !== 'undefined' ? window.innerHeight : 760;
    if (snap === 'collapsed') {
      return 60;
    }
    if (snap === 'half') {
      return Math.max(285, Math.min(Math.round(vh * 0.46), Math.round(vh * 0.42)));
    }
    return Math.round(vh * 0.78);
  }

  private isMobileViewport(): boolean {
    return typeof window !== 'undefined' && window.innerWidth < 900;
  }
}
