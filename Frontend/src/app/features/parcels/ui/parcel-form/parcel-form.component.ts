import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import {
  CITIES_BY_PROVINCE,
  COUNTRY_PRESETS,
  PROVINCES_BY_COUNTRY,
} from '@core/config/location-presets';
import { MAP_CONFIG } from '@core/config/map.config';
import { SharedUiModule } from '@shared/index';
import {
  PARCEL_USE_OPTIONS,
  Parcel,
  ParcelGeoSummary,
  ParcelMetrics,
  ParcelUpdatePayload,
  ParcelUse,
  VertexGeoDetail,
} from '../../models/parcel.model';

export interface KnownLocationsPool {
  countries: string[];
  provinces: string[];
  cities: string[];
}

const COLOR_SWATCHES: readonly string[] = [
  '#FF3B5C',
  '#5E5CE6',
  '#10B981',
  '#F59E0B',
  '#06B6D4',
  '#8B5CF6',
] as const;

@Component({
  selector: 'app-parcel-form',
  standalone: true,
  imports: [ReactiveFormsModule, SharedUiModule],
  templateUrl: './parcel-form.component.html',
  styleUrl: './parcel-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParcelFormComponent {
  private readonly fb = inject(FormBuilder);

  readonly parcel = input<Parcel | null>(null);
  readonly metrics = input<ParcelMetrics | null>(null);
  readonly geoSummary = input<ParcelGeoSummary | null>(null);
  readonly isEditingGeometry = input<boolean>(false);
  readonly isSplittingParcel = input<boolean>(false);
  readonly editingHasSelfIntersection = input<boolean>(false);
  readonly activeEditVertexIndex = input<number | null>(null);
  readonly canRemoveEditingVertex = input<boolean>(false);
  readonly isDetectingLocation = input<boolean>(false);
  readonly knownLocations = input<KnownLocationsPool>({
    countries: [],
    provinces: [],
    cities: [],
  });

  readonly saveParcel = output<ParcelUpdatePayload>();
  readonly deleteParcel = output<void>();
  readonly openReport = output<void>();
  readonly startGeometryEdit = output<void>();
  readonly startParcelSplit = output<void>();
  readonly openOriginHistory = output<string>();
  readonly saveGeometryEdit = output<void>();
  readonly discardGeometryEdit = output<void>();
  readonly selectEditVertex = output<number>();
  readonly removeEditVertex = output<number>();
  readonly detectLocation = output<void>();
  readonly copyCoordinates = output<{ text: string; label: string }>();

  readonly useOptions = PARCEL_USE_OPTIONS;
  readonly colorSwatches = COLOR_SWATCHES;
  readonly hasSelection = computed(() => this.parcel() !== null);
  readonly showGeoDetails = signal<boolean>(
    typeof window === 'undefined' || window.innerWidth >= 900
  );
  readonly showVerticesTable = signal<boolean>(
    typeof window === 'undefined' || window.innerWidth >= 900
  );

  readonly selectedCountryDraft = signal<string>('');
  readonly selectedProvinceDraft = signal<string>('');
  readonly notesLength = signal<number>(0);

  readonly countrySuggestions = computed<string[]>(() =>
    this.mergeUnique(this.knownLocations().countries, COUNTRY_PRESETS)
  );

  readonly provinceSuggestions = computed<string[]>(() => {
    const countryKey = this.findMatchingKey(PROVINCES_BY_COUNTRY, this.selectedCountryDraft());
    const presetProvinces = countryKey
      ? PROVINCES_BY_COUNTRY[countryKey]
      : PROVINCES_BY_COUNTRY['Argentina'];
    return this.mergeUnique(this.knownLocations().provinces, presetProvinces);
  });

  readonly citySuggestions = computed<string[]>(() => {
    const provKey = this.findMatchingKey(CITIES_BY_PROVINCE, this.selectedProvinceDraft());
    const presetCities = provKey
      ? CITIES_BY_PROVINCE[provKey]
      : Object.values(CITIES_BY_PROVINCE).flat();
    return this.mergeUnique(this.knownLocations().cities, presetCities);
  });

  readonly perimeterDisplay = computed(() => {
    const m = this.metrics();
    return m ? `${m.perimeterM.toFixed(0)} m` : '—';
  });

  readonly verticesDisplay = computed(() => {
    const m = this.metrics();
    return m ? String(m.vertices) : '—';
  });

  readonly form = this.fb.nonNullable.group({
    name: [''],
    owner: [''],
    use: ['Residencial' as ParcelUse],
    color: [MAP_CONFIG.defaultParcelColor as string],
    country: [''],
    province: [''],
    city: [''],
    address: [''],
    notes: [''],
  });

  private lastSyncedParcelId = '';
  private lastSyncedSignature = '';

  constructor() {
    effect(() => {
      const selected = this.parcel();
      if (!selected) {
        if (this.lastSyncedSignature !== '') {
          this.lastSyncedParcelId = '';
          this.lastSyncedSignature = '';
          this.form.reset(
            {
              name: '',
              owner: '',
              use: 'Residencial',
              color: MAP_CONFIG.defaultParcelColor,
              country: '',
              province: '',
              city: '',
              address: '',
              notes: '',
            },
            { emitEvent: false }
          );
          this.selectedCountryDraft.set('');
          this.selectedProvinceDraft.set('');
          this.notesLength.set(0);
        }
        return;
      }

      const signature = [
        selected.id,
        selected.name,
        selected.owner || '',
        selected.use || 'Residencial',
        selected.color || MAP_CONFIG.defaultParcelColor,
        selected.country || '',
        selected.province || '',
        selected.city || '',
        selected.address || '',
        selected.notes || '',
      ].join('|');

      if (signature === this.lastSyncedSignature) {
        return;
      }

      const isSameParcel = selected.id === this.lastSyncedParcelId;
      this.lastSyncedParcelId = selected.id;
      this.lastSyncedSignature = signature;

      const modelValue = {
        name: selected.name,
        owner: selected.owner || '',
        use: selected.use || 'Residencial',
        color: selected.color || MAP_CONFIG.defaultParcelColor,
        country: selected.country || '',
        province: selected.province || '',
        city: selected.city || '',
        address: selected.address || '',
        notes: selected.notes || '',
      };

      if (!isSameParcel || !this.form.dirty) {
        this.form.reset(modelValue, { emitEvent: false });
        this.selectedCountryDraft.set(modelValue.country);
        this.selectedProvinceDraft.set(modelValue.province);
        this.notesLength.set(modelValue.notes.length);
        return;
      }

      // Misma parcela con edición en curso: solo completamos ubicación detectada en controles no modificados
      const locKeys = ['country', 'province', 'city', 'address'] as const;
      for (const key of locKeys) {
        const ctrl = this.form.controls[key];
        if (!ctrl.dirty && modelValue[key]) {
          ctrl.setValue(modelValue[key], { emitEvent: false });
        }
      }
      this.selectedCountryDraft.set(this.form.controls.country.value);
      this.selectedProvinceDraft.set(this.form.controls.province.value);
    });
  }

  onCountryInput(): void {
    this.selectedCountryDraft.set(this.form.controls.country.value);
  }

  onProvinceInput(): void {
    const prov = this.form.controls.province.value.trim();
    this.selectedProvinceDraft.set(prov);

    if (prov && !this.form.controls.country.value.trim()) {
      const arProvs = PROVINCES_BY_COUNTRY['Argentina'];
      if (arProvs.some((p) => p.toLowerCase() === prov.toLowerCase())) {
        this.form.controls.country.setValue('Argentina');
        this.selectedCountryDraft.set('Argentina');
      }
    }
  }

  onCityInput(): void {
    const city = this.form.controls.city.value.trim();
    if (!city) {
      return;
    }

    const lowerCity = city.toLowerCase();
    for (const [provName, cities] of Object.entries(CITIES_BY_PROVINCE)) {
      if (cities.some((c) => c.toLowerCase() === lowerCity)) {
        if (!this.form.controls.province.value.trim()) {
          this.form.controls.province.setValue(provName);
          this.selectedProvinceDraft.set(provName);
        }
        if (!this.form.controls.country.value.trim()) {
          this.form.controls.country.setValue('Argentina');
          this.selectedCountryDraft.set('Argentina');
        }
        break;
      }
    }
  }

  onNotesInput(): void {
    this.notesLength.set(this.form.controls.notes.value.length);
  }

  onSelectSwatch(color: string): void {
    this.form.controls.color.setValue(color);
    this.form.controls.color.markAsDirty();
  }

  onSubmit(): void {
    if (!this.hasSelection()) {
      return;
    }

    const raw = this.form.getRawValue();
    this.form.markAsPristine();
    this.saveParcel.emit({
      name: raw.name,
      owner: raw.owner,
      use: raw.use,
      color: raw.color,
      country: raw.country,
      province: raw.province,
      city: raw.city,
      address: raw.address,
      notes: raw.notes,
    });
  }

  toggleGeoDetails(): void {
    this.showGeoDetails.update((v) => !v);
  }

  toggleVerticesTable(): void {
    this.showVerticesTable.update((v) => !v);
  }

  onCopyCentroid(): void {
    const geo = this.geoSummary();
    if (!geo) {
      return;
    }
    const text = `${geo.centroid[0].toFixed(6)}, ${geo.centroid[1].toFixed(6)}`;
    this.copyCoordinates.emit({ text, label: 'Centroide' });
  }

  onCopyVertex(vertex: VertexGeoDetail): void {
    if (this.isEditingGeometry()) {
      this.selectEditVertex.emit(vertex.index);
      return;
    }
    const text = `${vertex.lat.toFixed(6)}, ${vertex.lng.toFixed(6)}`;
    this.copyCoordinates.emit({ text, label: `Vértice ${vertex.label}` });
  }

  onRemoveVertex(event: MouseEvent, index: number): void {
    event.stopPropagation();
    this.removeEditVertex.emit(index);
  }

  private mergeUnique(primary: readonly string[], secondary: readonly string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of [...primary, ...secondary]) {
      const trimmed = item.trim();
      const key = trimmed.toLowerCase();
      if (trimmed && !seen.has(key)) {
        seen.add(key);
        out.push(trimmed);
      }
    }
    return out;
  }

  private findMatchingKey<T>(record: Readonly<Record<string, T>>, query: string): string | null {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return null;
    }
    return Object.keys(record).find((k) => k.toLowerCase() === needle) ?? null;
  }
}
