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
  readonly copyCoordinates = output<{ text: string; label: string }>();

  readonly useOptions = PARCEL_USE_OPTIONS;
  readonly hasSelection = computed(() => this.parcel() !== null);
  readonly showGeoDetails = signal<boolean>(
    typeof window === 'undefined' || window.innerWidth >= 900
  );
  readonly showVerticesTable = signal<boolean>(
    typeof window === 'undefined' || window.innerWidth >= 900
  );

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
    notes: [''],
  });

  private lastSyncedSignature = '';

  constructor() {
    effect(() => {
      const selected = this.parcel();
      if (!selected) {
        if (this.lastSyncedSignature !== '') {
          this.lastSyncedSignature = '';
          this.form.reset(
            {
              name: '',
              owner: '',
              use: 'Residencial',
              color: MAP_CONFIG.defaultParcelColor,
              notes: '',
            },
            { emitEvent: false }
          );
        }
        return;
      }

      const signature = [
        selected.id,
        selected.name,
        selected.owner || '',
        selected.use || 'Residencial',
        selected.color || MAP_CONFIG.defaultParcelColor,
        selected.notes || '',
      ].join('|');

      if (signature === this.lastSyncedSignature) {
        return;
      }

      this.lastSyncedSignature = signature;
      this.form.reset(
        {
          name: selected.name,
          owner: selected.owner || '',
          use: selected.use || 'Residencial',
          color: selected.color || MAP_CONFIG.defaultParcelColor,
          notes: selected.notes || '',
        },
        { emitEvent: false }
      );
    });
  }

  onSubmit(): void {
    if (!this.hasSelection()) {
      return;
    }

    const raw = this.form.getRawValue();
    this.saveParcel.emit({
      name: raw.name,
      owner: raw.owner,
      use: raw.use,
      color: raw.color,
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
}
