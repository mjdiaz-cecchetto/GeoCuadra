import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'formatDistance',
  standalone: true,
})
export class FormatDistancePipe implements PipeTransform {
  transform(meters: number | null | undefined): string {
    if (meters === null || meters === undefined || !Number.isFinite(meters)) {
      return '—';
    }
    if (meters >= 1000) {
      return `${(meters / 1000).toFixed(2)} km`;
    }
    return `${meters < 100 ? meters.toFixed(1) : meters.toFixed(0)} m`;
  }
}
