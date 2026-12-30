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

  it('should build 9 clipped sub-quadrants A1..C3 whose total area matches the parcel', () => {
    const cells = service.buildSubQuadrants(sampleSquare, 3, 3);
    const totalArea = service.computeMetrics(sampleSquare).areaM2;
    const sumCellsArea = cells.reduce((acc, c) => acc + c.areaM2, 0);

    expect(cells.length).toBe(9);
    expect(cells[0].code).toBe('A1');
    expect(cells[2].code).toBe('C1');
    expect(cells[8].code).toBe('C3');
    // A1 está al noroeste de C3
    expect(cells[0].centroid[0]).toBeGreaterThan(cells[8].centroid[0]);
    expect(cells[0].centroid[1]).toBeLessThan(cells[8].centroid[1]);
    expect(Math.abs(sumCellsArea - totalArea) / totalArea).toBeLessThan(0.005);
  });

  it('should clip sub-quadrants accurately on an L-shaped concave parcel', () => {
    const lShape: LngLat[] = [
      [-64.262, -27.785],
      [-64.260, -27.785],
      [-64.260, -27.787],
      [-64.258, -27.787],
      [-64.258, -27.789],
      [-64.262, -27.789],
    ];
    const cells = service.buildSubQuadrants(lShape, 2, 2);
    const totalArea = service.computeMetrics(lShape).areaM2;
    const sumCellsArea = cells.reduce((acc, c) => acc + c.areaM2, 0);

    // El cuadrante noreste (B1) queda vacío en la L
    expect(cells.map((c) => c.code)).toEqual(['A1', 'A2', 'B2']);
    expect(Math.abs(sumCellsArea - totalArea) / totalArea).toBeLessThan(0.005);
  });

  it('should split a polygon cleanly with a straight cut line preserving total area', () => {
    const totalArea = service.computeMetrics(sampleSquare).areaM2;
    const cutLine: LngLat[] = [
      [-64.260, -27.784],
      [-64.260, -27.789],
    ];
    const parts = service.splitPolygonByLine(sampleSquare, cutLine);

    expect(parts).not.toBeNull();
    expect(parts!.length).toBe(2);
    const sumArea = parts!.reduce((acc, ring) => acc + service.computeMetrics(ring).areaM2, 0);
    expect(Math.abs(sumArea - totalArea) / totalArea).toBeLessThan(0.005);
  });

  it('should split a polygon with a bent multi-segment polyline cut', () => {
    const totalArea = service.computeMetrics(sampleSquare).areaM2;
    const bentCut: LngLat[] = [
      [-64.260, -27.784],
      [-64.260, -27.7865],
      [-64.257, -27.7865],
    ];
    const parts = service.splitPolygonByLine(sampleSquare, bentCut);

    expect(parts).not.toBeNull();
    expect(parts!.length).toBe(2);
    const sumArea = parts!.reduce((acc, ring) => acc + service.computeMetrics(ring).areaM2, 0);
    expect(Math.abs(sumArea - totalArea) / totalArea).toBeLessThan(0.005);
  });

  it('should return null when cut line does not cross from boundary to boundary', () => {
    const danglingSpur: LngLat[] = [
      [-64.260, -27.784],
      [-64.260, -27.7865],
    ];
    expect(service.splitPolygonByLine(sampleSquare, danglingSpur)).toBeNull();
  });

  it('should auto-extend a 2-point straight cut drawn inside a parcel with splitPolygonWithFlexCut', () => {
    const totalArea = service.computeMetrics(sampleSquare).areaM2;
    const innerStraight: LngLat[] = [
      [-64.260, -27.7855],
      [-64.260, -27.7875],
    ];
    const parts = service.splitPolygonWithFlexCut(sampleSquare, innerStraight, true);

    expect(parts).not.toBeNull();
    expect(parts!.length).toBe(2);
    const sumArea = parts!.reduce((acc, ring) => acc + service.computeMetrics(ring).areaM2, 0);
    expect(Math.abs(sumArea - totalArea) / totalArea).toBeLessThan(0.005);
  });

  it('should detect self-intersecting bowtie polygons and accept valid simple polygons', () => {
    expect(service.hasSelfIntersection(sampleSquare)).toBeFalse();

    const bowtie: LngLat[] = [
      [-64.262, -27.785],
      [-64.258, -27.788],
      [-64.258, -27.785],
      [-64.262, -27.788],
    ];
    expect(service.hasSelfIntersection(bowtie)).toBeTrue();
    expect(service.findSelfIntersections(bowtie).length).toBe(1);
  });
});
