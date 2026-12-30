import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  BASE_MAP_LAYER_OPTIONS,
  BaseMapLayerId,
} from '@core/config/map.config';
import { BottomSheetSnap } from '@shared/index';

@Component({
  selector: 'app-map-layer-switcher',
  standalone: true,
  templateUrl: './map-layer-switcher.component.html',
  styleUrl: './map-layer-switcher.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapLayerSwitcherComponent {
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  readonly activeLayer = input<BaseMapLayerId>('streets');
  readonly sheetSnap = input<BottomSheetSnap>('half');
  readonly isDrawing = input<boolean>(false);
  readonly hasBottomDock = input<boolean>(false);

  readonly layerChange = output<BaseMapLayerId>();

  readonly layers = BASE_MAP_LAYER_OPTIONS;
  readonly mobileMenuOpen = signal<boolean>(false);

  readonly activeOption = computed(
    () => this.layers.find((layer) => layer.id === this.activeLayer()) ?? this.layers[0]
  );

  onSelectLayer(layerId: BaseMapLayerId): void {
    if (layerId !== this.activeLayer()) {
      this.layerChange.emit(layerId);
    }
    this.mobileMenuOpen.set(false);
  }

  toggleMobileMenu(): void {
    this.mobileMenuOpen.update((open) => !open);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.mobileMenuOpen()) {
      return;
    }
    const target = event.target as Node | null;
    if (target && !this.hostEl.nativeElement.contains(target)) {
      this.mobileMenuOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.mobileMenuOpen()) {
      this.mobileMenuOpen.set(false);
    }
  }
}
