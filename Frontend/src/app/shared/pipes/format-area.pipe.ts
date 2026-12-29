import { Pipe, PipeTransform } from '@angular/core';

@Pipe({
  name: 'formatArea',
  standalone: true,
})
export class FormatAreaPipe implements PipeTransform {
  transform(areaM2: number | null | undefined, useHectares = true): string {
    if (areaM2 === null || areaM2 === undefined || Number.isNaN(areaM2)) {
      return '—';
    }

    if (useHectares && areaM2 >= 10000) {
      return `${(areaM2 / 10000).toFixed(2)} ha`;
    }

    return `${areaM2.toFixed(0)} m²`;
  }
}
