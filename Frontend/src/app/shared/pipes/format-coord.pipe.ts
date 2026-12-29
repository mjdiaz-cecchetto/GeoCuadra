import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'formatCoord',
  standalone: true,
})
export class FormatCoordPipe implements PipeTransform {
  transform(value: number | null | undefined, digits = 6, withDegree = true): string {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return '—';
    }
    const formatted = value.toFixed(digits);
    return withDegree ? `${formatted}°` : formatted;
  }
}
