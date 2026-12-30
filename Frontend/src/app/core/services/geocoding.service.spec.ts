import { TestBed } from '@angular/core/testing';
import { GeocodingService } from './geocoding.service';

describe('GeocodingService', () => {
  let service: GeocodingService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(GeocodingService);
  });

  it('should parse comma-separated, space-separated and degree-marked Lat/Lng coordinates', () => {
    expect(service.parseDirectCoordinates('-27.7865, -64.2600')).toEqual({
      lat: -27.7865,
      lng: -64.26,
    });
    expect(service.parseDirectCoordinates('-27.7865 -64.26')).toEqual({
      lat: -27.7865,
      lng: -64.26,
    });
    expect(service.parseDirectCoordinates('-27.7865°, -64.2600°')).toEqual({
      lat: -27.7865,
      lng: -64.26,
    });
  });

  it('should reject out-of-range coordinates or plain street addresses', () => {
    expect(service.parseDirectCoordinates('Av. Belgrano 450')).toBeNull();
    expect(service.parseDirectCoordinates('120.5, -64.26')).toBeNull();
    expect(service.parseDirectCoordinates('-27.78, 220.0')).toBeNull();
  });

  it('should extract country, province, city and street/neighbourhood from reverse address', () => {
    const parsed = service.extractReverseAddress({
      country: 'Argentina',
      state: 'Santiago del Estero',
      city: 'La Banda',
      road: 'Av. Besares',
      house_number: '310',
      neighbourhood: 'Centro',
    });

    expect(parsed).toEqual({
      country: 'Argentina',
      province: 'Santiago del Estero',
      city: 'La Banda',
      address: 'Av. Besares 310 · Centro',
    });
  });
});
