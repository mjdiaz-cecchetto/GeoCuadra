import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { SharedUiModule } from '@shared/index';
import { ParcelListItem } from '../../models/parcel.model';

@Component({
  selector: 'app-parcel-list',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './parcel-list.component.html',
  styleUrl: './parcel-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParcelListComponent {
  readonly items = input<ParcelListItem[]>([]);
  readonly selectedParcelId = input<string | null>(null);

  readonly selectParcel = output<string>();
}
