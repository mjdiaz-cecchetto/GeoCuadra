import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { BottomSheetSnap, SharedUiModule } from '@shared/index';
import {
  AnimSpeed,
  LngLat,
  ParcelUpdatePayload,
} from '../../models/parcel.model';
import { ParcelStateService } from '../../services/parcel-state.service';
import { DrawingControlsComponent } from '../../ui/drawing-controls/drawing-controls.component';
import { MapFloatingControlsComponent } from '../../ui/map-floating-controls/map-floating-controls.component';
import { MapTelemetryHudComponent } from '../../ui/map-telemetry-hud/map-telemetry-hud.component';
import { MobileDrawDockComponent } from '../../ui/mobile-draw-dock/mobile-draw-dock.component';
import { ParcelFormComponent } from '../../ui/parcel-form/parcel-form.component';
import { ParcelListComponent } from '../../ui/parcel-list/parcel-list.component';
import { CursorUpdateEvent, ParcelMapComponent } from '../../ui/parcel-map/parcel-map.component';
import { QuadrantAnimationControlsComponent } from '../../ui/quadrant-animation-controls/quadrant-animation-controls.component';
import { SidePanelHeaderComponent } from '../../ui/side-panel-header/side-panel-header.component';

@Component({
  selector: 'app-parcels-workspace',
  standalone: true,
  imports: [
    SharedUiModule,
    ParcelMapComponent,
    MapTelemetryHudComponent,
    MapFloatingControlsComponent,
    MobileDrawDockComponent,
    SidePanelHeaderComponent,
    DrawingControlsComponent,
    QuadrantAnimationControlsComponent,
    ParcelFormComponent,
    ParcelListComponent,
  ],
  templateUrl: './parcels-workspace.component.html',
  styleUrl: './parcels-workspace.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParcelsWorkspaceComponent {
  readonly state = inject(ParcelStateService);

  readonly sheetSnap = signal<BottomSheetSnap>('half');
  readonly mobileReticle = signal<boolean>(false);
  readonly draggingHeightPx = signal<number | null>(null);
  readonly isDraggingSheet = computed(() => this.draggingHeightPx() !== null);

  private dragStartHeightPx = 0;

  constructor() {
    effect(
      () => {
        const drawing = this.state.isDrawing();
        if (drawing && this.isMobileViewport()) {
          this.sheetSnap.set('collapsed');
        }
        if (!drawing) {
          this.mobileReticle.set(false);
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
    this.state.selectParcel(parcelId, false);
    if (this.isMobileViewport() && this.sheetSnap() === 'collapsed') {
      this.sheetSnap.set('half');
    }
  }

  onParcelSelectFromList(parcelId: string): void {
    this.state.selectParcel(parcelId, true);
    if (this.isMobileViewport() && this.sheetSnap() === 'expanded') {
      this.sheetSnap.set('half');
    }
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

  onAnimSpeedChange(speed: AnimSpeed): void {
    this.state.setAnimSpeed(speed);
  }

  onCopyDraftCoord(text: string): void {
    this.state.copyCoordinates(text, 'Vértice');
  }

  onCopyFormCoord(event: { text: string; label: string }): void {
    this.state.copyCoordinates(event.text, event.label);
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
    const minPx = 76;
    const maxPx = Math.round(window.innerHeight * 0.88);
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
    if (deltaY > 55) {
      this.sheetSnap.set(this.sheetSnap() === 'expanded' ? 'half' : 'collapsed');
      return;
    }
    if (deltaY < -55) {
      this.sheetSnap.set(this.sheetSnap() === 'collapsed' ? 'half' : 'expanded');
      return;
    }

    // Snap por altura final
    if (ratio < 0.27) {
      this.sheetSnap.set('collapsed');
    } else if (ratio < 0.67) {
      this.sheetSnap.set('half');
    } else {
      this.sheetSnap.set('expanded');
    }
  }

  private getSnapHeightPx(snap: BottomSheetSnap): number {
    const vh = typeof window !== 'undefined' ? window.innerHeight : 760;
    if (snap === 'collapsed') {
      return 78;
    }
    if (snap === 'half') {
      return Math.round(vh * 0.48);
    }
    return Math.round(vh * 0.84);
  }

  private isMobileViewport(): boolean {
    return typeof window !== 'undefined' && window.innerWidth < 900;
  }
}
