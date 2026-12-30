import { TestBed } from '@angular/core/testing';
import { Parcel } from '../models/parcel.model';
import { ParcelIoService } from './parcel-io.service';

describe('ParcelIoService', () => {
  let service: ParcelIoService;

  const sampleParcel: Parcel = {
    id: 'parcel_1',
    name: 'Lote Norte <A>',
    owner: 'Matías Díaz',
    use: 'Agrícola',
    color: '#FF3B5C',
    country: 'Argentina',
    province: 'Santiago del Estero',
    city: 'La Banda',
    address: 'Ruta 51 Km 4',
    notes: 'Riego & acceso',
    gridCols: 3,
    gridRows: 2,
    coords: [
      [-64.262, -27.785],
      [-64.258, -27.785],
      [-64.258, -27.788],
      [-64.262, -27.788],
    ],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ParcelIoService);
  });

  it('should export valid GeoJSON FeatureCollection with closed polygon rings', () => {
    const raw = service.buildGeoJsonExport([sampleParcel]);
    const parsed = JSON.parse(raw);

    expect(parsed.type).toBe('FeatureCollection');
    expect(parsed.features.length).toBe(1);

    const feature = parsed.features[0];
    expect(feature.geometry.type).toBe('Polygon');
    expect(feature.geometry.coordinates[0].length).toBe(5);
    expect(feature.geometry.coordinates[0][0]).toEqual(feature.geometry.coordinates[0][4]);
    expect(feature.properties.name).toBe('Lote Norte <A>');
    expect(feature.properties.areaM2).toBeGreaterThan(100000);
  });

  it('should export valid KML with ABGR color conversion and XML escaping', () => {
    const kml = service.buildKmlExport([sampleParcel]);

    expect(kml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(kml).toContain('<name>Lote Norte &lt;A&gt;</name>');
    expect(kml).toContain('<color>ff5c3bff</color>');
    expect(kml).toContain('<color>595c3bff</color>');
    expect(kml).toContain('-64.262,-27.785,0');
  });

  it('should round-trip GeoJSON export into normalized open-ring parcels', () => {
    const geojson = service.buildGeoJsonExport([sampleParcel]);
    const result = service.parseImportedFile('lotes.geojson', geojson);

    expect(result.format).toBe('geojson');
    expect(result.skippedCount).toBe(0);
    expect(result.parcels.length).toBe(1);
    expect(result.parcels[0].coords.length).toBe(4);
    expect(result.parcels[0].name).toBe('Lote Norte <A>');
    expect(result.parcels[0].use).toBe('Agrícola');
    expect(result.parcels[0].country).toBe('Argentina');
    expect(result.parcels[0].province).toBe('Santiago del Estero');
    expect(result.parcels[0].city).toBe('La Banda');
    expect(result.parcels[0].address).toBe('Ruta 51 Km 4');
    expect(result.parcels[0].gridCols).toBe(3);
    expect(result.parcels[0].gridRows).toBe(2);
  });

  it('should round-trip KML export preserving metadata and coordinates', () => {
    const kml = service.buildKmlExport([sampleParcel]);
    const result = service.parseImportedFile('campo.kml', kml);

    expect(result.format).toBe('kml');
    expect(result.parcels.length).toBe(1);
    expect(result.parcels[0].name).toBe('Lote Norte <A>');
    expect(result.parcels[0].owner).toBe('Matías Díaz');
    expect(result.parcels[0].color).toBe('#FF3B5C');
    expect(result.parcels[0].coords.length).toBe(4);
  });

  it('should import MultiPolygon GeoJSON features as separate parcels and skip invalid features', () => {
    const rawGeoJson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { nombre: 'Chacra' },
          geometry: {
            type: 'MultiPolygon',
            coordinates: [
              [
                [
                  [-64.26, -27.78],
                  [-64.25, -27.78],
                  [-64.25, -27.79],
                  [-64.26, -27.78],
                ],
              ],
              [
                [
                  [-64.24, -27.78],
                  [-64.23, -27.78],
                  [-64.23, -27.79],
                  [-64.24, -27.78],
                ],
              ],
            ],
          },
        },
        {
          type: 'Feature',
          properties: { name: 'Punto ignorado' },
          geometry: { type: 'Point', coordinates: [-64.26, -27.78] },
        },
      ],
    });

    const result = service.parseImportedFile('multi.geojson', rawGeoJson);

    expect(result.parcels.length).toBe(2);
    expect(result.parcels[0].name).toBe('Chacra (1)');
    expect(result.parcels[1].name).toBe('Chacra (2)');
    expect(result.skippedCount).toBe(1);
  });

  it('should return warnings for invalid JSON content', () => {
    const result = service.parseImportedFile('roto.json', '{ invalid');
    expect(result.parcels.length).toBe(0);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('should preserve sub-quadrant statuses and notes across GeoJSON and KML round-trips', () => {
    const parcelWithSubs: Parcel = {
      ...sampleParcel,
      subQuadrants: {
        A1: { status: 'Relevado', notes: 'Mojón verificado' },
        B2: { status: 'Observado' },
      },
    };

    const geojson = service.buildGeoJsonExport([parcelWithSubs]);
    const fromGeoJson = service.parseImportedFile('subs.geojson', geojson);
    expect(fromGeoJson.parcels[0].subQuadrants?.['A1']).toEqual({
      status: 'Relevado',
      notes: 'Mojón verificado',
    });
    expect(fromGeoJson.parcels[0].subQuadrants?.['B2']).toEqual({ status: 'Observado' });

    const kml = service.buildKmlExport([parcelWithSubs]);
    const fromKml = service.parseImportedFile('subs.kml', kml);
    expect(fromKml.parcels[0].subQuadrants?.['A1']).toEqual({
      status: 'Relevado',
      notes: 'Mojón verificado',
    });
  });
});
