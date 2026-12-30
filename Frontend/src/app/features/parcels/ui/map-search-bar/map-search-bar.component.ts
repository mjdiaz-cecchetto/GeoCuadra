import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { GeocodingResult, GeocodingService } from '@core/services/geocoding.service';
import { SearchPin } from '../../models/parcel.model';

@Component({
  selector: 'app-map-search-bar',
  standalone: true,
  templateUrl: './map-search-bar.component.html',
  styleUrl: './map-search-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapSearchBarComponent implements OnDestroy {
  private readonly geocoding = inject(GeocodingService);
  private readonly hostEl = inject(ElementRef<HTMLElement>);

  readonly searchPin = input<SearchPin | null>(null);
  readonly rightDrawerOpen = input<boolean>(false);
  readonly hiddenOnMobile = input<boolean>(false);

  readonly locationSelected = output<{ lat: number; lng: number; label: string }>();
  readonly clearPin = output<void>();

  readonly query = signal<string>('');
  readonly focused = signal<boolean>(false);
  readonly loading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly remoteResults = signal<GeocodingResult[]>([]);

  readonly directCoordResult = computed<GeocodingResult | null>(() => {
    const parsed = this.geocoding.parseDirectCoordinates(this.query());
    if (!parsed) {
      return null;
    }
    return {
      id: 'direct_coord',
      label: `${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)}`,
      subtitle: 'Ir directo a esta coordenada Lat / Lng',
      lat: parsed.lat,
      lng: parsed.lng,
      isDirectCoord: true,
    };
  });

  readonly results = computed<GeocodingResult[]>(() => {
    const direct = this.directCoordResult();
    if (direct) {
      return [direct];
    }
    return this.remoteResults();
  });

  readonly showDropdown = computed(
    () =>
      this.focused() &&
      (this.results().length > 0 ||
        this.loading() ||
        this.errorMessage() !== null ||
        (this.query().trim().length >= 3 && !this.directCoordResult()))
  );

  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private abortController: AbortController | null = null;

  onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    this.errorMessage.set(null);

    this.cancelPendingSearch();

    if (this.directCoordResult() || value.trim().length < 3) {
      this.remoteResults.set([]);
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.debounceTimer = setTimeout(() => {
      void this.executeSearch(value.trim());
    }, 380);
  }

  onFocus(): void {
    this.focused.set(true);
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    const direct = this.directCoordResult();
    if (direct) {
      this.selectResult(direct);
      return;
    }

    const list = this.results();
    if (list.length > 0) {
      this.selectResult(list[0]);
      return;
    }

    const trimmed = this.query().trim();
    if (trimmed.length >= 3) {
      this.cancelPendingSearch();
      void this.executeSearch(trimmed);
    }
  }

  selectResult(item: GeocodingResult): void {
    this.focused.set(false);
    this.query.set(item.label);
    this.locationSelected.emit({
      lat: item.lat,
      lng: item.lng,
      label: item.label,
    });
  }

  onClear(): void {
    this.cancelPendingSearch();
    this.query.set('');
    this.remoteResults.set([]);
    this.errorMessage.set(null);
    this.loading.set(false);
    this.clearPin.emit();
  }

  ngOnDestroy(): void {
    this.cancelPendingSearch();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.focused()) {
      return;
    }
    const target = event.target as Node | null;
    if (target && !this.hostEl.nativeElement.contains(target)) {
      this.focused.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.focused()) {
      this.focused.set(false);
    }
  }

  private async executeSearch(text: string): Promise<void> {
    this.abortController = new AbortController();
    this.loading.set(true);
    this.errorMessage.set(null);

    try {
      const items = await this.geocoding.searchPlaces(text, this.abortController.signal);
      this.remoteResults.set(items);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return;
      }
      this.remoteResults.set([]);
      this.errorMessage.set('Sin conexión con el servicio de búsqueda. Podés pegar Lat, Lng.');
    } finally {
      this.loading.set(false);
    }
  }

  private cancelPendingSearch(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }
}
