import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { SharedUiModule } from '@shared/index';
import {
  PARCEL_USE_OPTIONS,
  Parcel,
  ParcelHistoryRecord,
  ParcelListItem,
  ParcelUse,
} from '../../models/parcel.model';

export type SavedParcelsTab = 'active' | 'history';

@Component({
  selector: 'app-saved-parcels-drawer',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './saved-parcels-drawer.component.html',
  styleUrl: './saved-parcels-drawer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SavedParcelsDrawerComponent {
  readonly open = input<boolean>(false);
  readonly activeTabRequest = input<SavedParcelsTab>('active');
  readonly items = input<ParcelListItem[]>([]);
  readonly selectedParcelId = input<string | null>(null);
  readonly history = input<ParcelHistoryRecord[]>([]);
  readonly highlightedHistoryId = input<string | null>(null);

  readonly closeDrawer = output<void>();
  readonly tabChange = output<SavedParcelsTab>();
  readonly selectParcel = output<string>();
  readonly returnToOverview = output<void>();
  readonly splitParcel = output<string>();
  readonly openReport = output<string>();
  readonly toggleHistoryOverlay = output<string>();
  readonly restoreHistory = output<ParcelHistoryRecord>();

  readonly activeTab = signal<SavedParcelsTab>('active');
  readonly searchQuery = signal<string>('');
  readonly selectedUseFilter = signal<'Todos' | ParcelUse>('Todos');

  readonly useFilterOptions: readonly ('Todos' | ParcelUse)[] = [
    'Todos',
    ...PARCEL_USE_OPTIONS,
  ];

  readonly activeParcelIds = computed(
    () => new Set(this.items().map((item) => item.parcel.id))
  );

  readonly totalActiveAreaM2 = computed(() =>
    this.items().reduce((acc, item) => acc + item.metrics.areaM2, 0)
  );

  readonly filteredItems = computed<ParcelListItem[]>(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const useFilter = this.selectedUseFilter();

    return this.items().filter((item) => {
      if (useFilter !== 'Todos' && item.parcel.use !== useFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      const haystack = [
        item.parcel.name,
        item.parcel.owner,
        item.parcel.use,
        item.parcel.country ?? '',
        item.parcel.province ?? '',
        item.parcel.city ?? '',
        item.parcel.address ?? '',
        item.parcel.notes,
        item.parcel.origin?.parentName ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  });

  constructor() {
    effect(
      () => {
        const requested = this.activeTabRequest();
        this.activeTab.set(requested);
      },
      { allowSignalWrites: true }
    );
  }

  setTab(tab: SavedParcelsTab): void {
    this.activeTab.set(tab);
    this.tabChange.emit(tab);
  }

  onSearchInput(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    this.searchQuery.set(inputEl.value);
  }

  clearSearch(): void {
    this.searchQuery.set('');
  }

  setUseFilter(filter: 'Todos' | ParcelUse): void {
    this.selectedUseFilter.set(filter);
  }

  onSplitClick(event: MouseEvent, parcelId: string): void {
    event.stopPropagation();
    this.splitParcel.emit(parcelId);
  }

  onReportClick(event: MouseEvent, parcelId: string): void {
    event.stopPropagation();
    this.openReport.emit(parcelId);
  }

  onOpenOriginHistory(event: MouseEvent, parentId: string): void {
    event.stopPropagation();
    this.activeTab.set('history');
    this.tabChange.emit('history');
    const match = this.history().find((rec) => rec.originalParcel.id === parentId);
    if (match && this.highlightedHistoryId() !== match.id) {
      this.toggleHistoryOverlay.emit(match.id);
    }
  }

  isChildActive(childId: string): boolean {
    return this.activeParcelIds().has(childId);
  }

  formatLocation(parcel: Parcel): string {
    return [parcel.city, parcel.province, parcel.country]
      .filter((v): v is string => !!v?.trim())
      .join(', ');
  }

  formatSplitDate(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      return '';
    }
    return date.toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.open()) {
      this.closeDrawer.emit();
    }
  }
}
