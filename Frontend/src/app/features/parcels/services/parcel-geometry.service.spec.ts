import { TestBed } from '@angular/core/testing';
import { LngLat } from '../models/parcel.model';
import { ParcelGeometryService } from './parcel-geometry.service';

describe('ParcelGeometryService', () => {
  let service: ParcelGeometryService;

  const sampleSquare: LngLat[] = [
    [-64.262, -27.785],
    [-64.258, -27.785],
    [-64.258, -27.788],
    [-64.262, -27.788],
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ParcelGeometryService);
  });

  it('should compute positive area and perimeter for a valid polygon', () => {
    const metrics = service.computeMetrics(sampleSquare);
    expect(metrics.vertices).toBe(4);
    expect(metrics.areaM2).toBeGreaterThan(100000);
    expect(metrics.perimeterM).toBeGreaterThan(1000);
  });

  it('should return zero metrics when fewer than 3 vertices', () => {
    const metrics = service.computeMetrics([sampleSquare[0], sampleSquare[1]]);
    expect(metrics).toEqual({ areaM2: 0, perimeterM: 0, vertices: 2 });
  });

  it('should build internal quadrant lines for a 3x3 grid', () => {
    const lines = service.buildQuadrantLines(sampleSquare, 3, 3);
    expect(lines.length).toBe(4);
  });

  it('should compute live telemetry as soon as P1 is marked', () => {
    const telemetry = service.computeLiveDraftTelemetry([sampleSquare[0]], sampleSquare[1], false);
    expect(telemetry.cursorLat).toBe(sampleSquare[1][1]);
    expect(telemetry.cursorLng).toBe(sampleSquare[1][0]);
    expect(telemetry.activeSegmentMeters).toBeGreaterThan(300);
    expect(telemetry.activeBearingDeg).toBeCloseTo(90, 0);
  });

  it('should compute projected area and snap closing metrics for P1-P2-P3-P1', () => {
    const triangle = sampleSquare.slice(0, 3);
    const snapped = service.computeLiveDraftTelemetry(triangle, triangle[0], true);
    expect(snapped.snappingToStart).toBeTrue();
    expect(snapped.closingSegmentMeters).toBe(0);
    expect(snapped.projectedAreaM2).toBeGreaterThan(50000);
  });

  it('should produce geo summary with centroid, bounds and vertex side lengths', () => {
    const summary = service.computeGeoSummary(sampleSquare);
    expect(summary.vertices.length).toBe(4);
    expect(summary.vertices[0].label).toBe('P1');
    expect(summary.vertices[3].segmentToLabel).toBe('P4 → P1');
    expect(summary.bounds.north).toBe(-27.785);
    expect(summary.bounds.south).toBe(-27.788);
  });
});
