import { Injectable } from '@angular/core';

export interface GeocodingResult {
  id: string;
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
  isDirectCoord?: boolean;
}

export interface ReverseGeocodeAddress {
  country: string;
  province: string;
  city: string;
  address: string;
}

export interface NominatimAddress {
  road?: string;
  house_number?: string;
  suburb?: string;
  neighbourhood?: string;
  quarter?: string;
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  county?: string;
  state?: string;
  region?: string;
  province?: string;
  country?: string;
}

interface NominatimItem {
  place_id?: number;
  display_name?: string;
  lat?: string;
  lon?: string;
  type?: string;
  address?: NominatimAddress;
}

// Bounding box aproximado de la provincia de Santiago del Estero (Oeste, Norte, Este, Sur)
const SDE_VIEWBOX = '-65.25,-25.60,-61.65,-30.15';

@Injectable({
  providedIn: 'root',
})
export class GeocodingService {
  private readonly reverseCache = new Map<string, ReverseGeocodeAddress>();

  /**
   * Detecta si el texto ingresado corresponde a un par de coordenadas "Lat, Lng"
   * (ej: "-27.7865, -64.2600", "-27.7865 -64.2600", "-27.7865° , -64.2600°").
   */
  parseDirectCoordinates(rawInput: string): { lat: number; lng: number } | null {
    const cleaned = rawInput
      .trim()
      .replace(/[°º]/g, '')
      .replace(/;/g, ',')
      .replace(/\s+/g, ' ');

    const match = cleaned.match(
      /^([+-]?\d{1,2}(?:[.,]\d+)?)\s*(?:,\s*|\s+)([+-]?\d{1,3}(?:[.,]\d+)?)$/
    );
    if (!match) {
      return null;
    }

    const lat = Number(match[1].replace(',', '.'));
    const lng = Number(match[2].replace(',', '.'));

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return null;
    }

    return { lat, lng };
  }

  async searchPlaces(query: string, signal?: AbortSignal): Promise<GeocodingResult[]> {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      return [];
    }

    // 1er intento: priorizando Santiago del Estero
    const localResults = await this.fetchNominatim(trimmed, true, signal);
    if (localResults.length > 0) {
      return localResults;
    }

    // 2do intento: acotado a toda Argentina
    return this.fetchNominatim(trimmed, false, signal);
  }

  async reverseGeocode(
    lat: number,
    lng: number,
    signal?: AbortSignal
  ): Promise<ReverseGeocodeAddress | null> {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }

    const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cached = this.reverseCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const params = new URLSearchParams({
      lat: lat.toFixed(6),
      lon: lng.toFixed(6),
      format: 'jsonv2',
      addressdetails: '1',
      zoom: '18',
      'accept-language': 'es',
    });

    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?${params.toString()}`,
      {
        signal,
        headers: {
          Accept: 'application/json',
        },
      }
    );

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as NominatimItem;
    const parsed = this.extractReverseAddress(data.address);
    if (!parsed) {
      return null;
    }

    this.reverseCache.set(cacheKey, parsed);
    return parsed;
  }

  extractReverseAddress(addr?: NominatimAddress | null): ReverseGeocodeAddress | null {
    if (!addr) {
      return null;
    }

    const country = (addr.country ?? '').trim();
    const province = (addr.state || addr.province || addr.region || '').trim();
    const city = (
      addr.city ||
      addr.town ||
      addr.village ||
      addr.municipality ||
      addr.county ||
      ''
    ).trim();

    const street = [addr.road, addr.house_number].filter(Boolean).join(' ').trim();
    const area = (addr.neighbourhood || addr.suburb || addr.quarter || '').trim();
    const address = [street, area && area !== city ? area : ''].filter(Boolean).join(' · ');

    if (!country && !province && !city && !address) {
      return null;
    }

    return { country, province, city, address };
  }

  private async fetchNominatim(
    query: string,
    boundedToSde: boolean,
    signal?: AbortSignal
  ): Promise<GeocodingResult[]> {
    const params = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      addressdetails: '1',
      limit: '6',
      countrycodes: 'ar',
      'accept-language': 'es',
      viewbox: SDE_VIEWBOX,
      bounded: boundedToSde ? '1' : '0',
    });

    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      {
        signal,
        headers: {
          Accept: 'application/json',
        },
      }
    );

    if (!response.ok) {
      throw new Error(`Error de geocodificación (${response.status})`);
    }

    const data = (await response.json()) as unknown;
    if (!Array.isArray(data)) {
      return [];
    }

    const results: GeocodingResult[] = [];
    for (const raw of data as NominatimItem[]) {
      const lat = Number(raw.lat);
      const lng = Number(raw.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        continue;
      }

      const { label, subtitle } = this.formatAddress(raw);
      results.push({
        id: String(raw.place_id ?? `${lat}_${lng}`),
        label,
        subtitle,
        lat,
        lng,
      });
    }

    return results;
  }

  private formatAddress(item: NominatimItem): { label: string; subtitle: string } {
    const addr = item.address;
    if (addr) {
      const streetPart = [addr.road, addr.house_number].filter(Boolean).join(' ');
      const areaPart = addr.neighbourhood || addr.suburb || '';
      const cityPart = addr.city || addr.town || addr.village || '';
      const statePart = addr.state || '';

      const primary = streetPart || areaPart || cityPart || item.display_name || 'Ubicación';
      const secondary = [
        streetPart ? areaPart : '',
        cityPart && cityPart !== primary ? cityPart : '',
        statePart && statePart !== primary ? statePart : '',
      ]
        .filter(Boolean)
        .join(' · ');

      return {
        label: primary,
        subtitle: secondary || (item.display_name ?? ''),
      };
    }

    const parts = (item.display_name || 'Ubicación').split(',').map((p) => p.trim());
    return {
      label: parts[0] || 'Ubicación',
      subtitle: parts.slice(1, 4).join(' · '),
    };
  }
}
