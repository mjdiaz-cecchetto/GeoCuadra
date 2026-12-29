import { Injectable } from '@angular/core';
import { along } from '@turf/along';
import { area } from '@turf/area';
import { bbox } from '@turf/bbox';
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon';
import { center } from '@turf/center';
import { lineString, polygon } from '@turf/helpers';
import { length } from '@turf/length';
import { lineSliceAlong } from '@turf/line-slice-along';
import { lineSplit } from '@turf/line-split';
import { pointOnFeature } from '@turf/point-on-feature';
import { polygonToLine } from '@turf/polygon-to-line';
import type { Feature, LineString } from 'geojson';
import {
  LatLngTuple,
  LiveDraftTelemetry,
  LngLat,
  ParcelGeoSummary,
  ParcelMetrics,
  VertexGeoDetail,
} from '../models/parcel.model';

@Injectable({
  providedIn: 'root',
})
export class ParcelGeometryService {
  computeMetrics(coords: LngLat[]): ParcelMetrics {
    if (coords.length < 3) {
      return { areaM2: 0, perimeterM: 0, vertices: coords.length };
    }

    try {
      const closed = [...coords, coords[0]];
      const poly = polygon([closed]);
      const areaM2 = area(poly);
      const border = polygonToLine(poly);
      const perimeterKm = length(border, { units: 'kilometers' });

      return {
        areaM2: Number.isFinite(areaM2) ? areaM2 : 0,
        perimeterM: Number.isFinite(perimeterKm) ? perimeterKm * 1000 : 0,
        vertices: coords.length,
      };
    } catch {
      return { areaM2: 0, perimeterM: 0, vertices: coords.length };
    }
  }

  computeSegmentDistanceM(from: LngLat, to: LngLat): number {
    try {
      const distKm = length(lineString([from, to]), { units: 'kilometers' });
      return Number.isFinite(distKm) ? distKm * 1000 : 0;
    } catch {
      return 0;
    }
  }

  computeBearingDeg(from: LngLat, to: LngLat): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const toDeg = (rad: number) => (rad * 180) / Math.PI;

    const lon1 = toRad(from[0]);
    const lat1 = toRad(from[1]);
    const lon2 = toRad(to[0]);
    const lat2 = toRad(to[1]);
    const dLon = lon2 - lon1;

    const y = Math.sin(dLon) * Math.cos(lat2);
    const x =
      Math.cos(lat1) * Math.sin(lat2) -
      Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

    const deg = (toDeg(Math.atan2(y, x)) + 360) % 360;
    return Number.isFinite(deg) ? deg : 0;
  }

  computeDraftVerticesDetail(draftCoords: LngLat[]): VertexGeoDetail[] {
    return draftCoords.map((coord, idx) => {
      const prev = idx > 0 ? draftCoords[idx - 1] : null;
      return {
        index: idx,
        label: `P${idx + 1}`,
        lat: coord[1],
        lng: coord[0],
        segmentMeters: prev ? this.computeSegmentDistanceM(prev, coord) : null,
        segmentToLabel: prev ? `P${idx} → P${idx + 1}` : 'Inicio',
      };
    });
  }

  computeLiveDraftTelemetry(
    draftCoords: LngLat[],
    cursorCoord: LngLat | null,
    snappingToStart: boolean
  ): LiveDraftTelemetry {
    const effectiveCursor =
      snappingToStart && draftCoords.length >= 3 ? draftCoords[0] : cursorCoord;

    if (!effectiveCursor) {
      let existingPerimeter = 0;
      for (let i = 1; i < draftCoords.length; i++) {
        existingPerimeter += this.computeSegmentDistanceM(draftCoords[i - 1], draftCoords[i]);
      }
      const existingArea =
        draftCoords.length >= 3 ? this.computeMetrics(draftCoords).areaM2 : null;

      return {
        cursorLat: null,
        cursorLng: null,
        activeSegmentMeters: null,
        activeBearingDeg: null,
        closingSegmentMeters: null,
        projectedPerimeterM: draftCoords.length >= 2 ? existingPerimeter : null,
        projectedAreaM2: existingArea,
        snappingToStart: false,
      };
    }

    if (draftCoords.length === 0) {
      return {
        cursorLat: effectiveCursor[1],
        cursorLng: effectiveCursor[0],
        activeSegmentMeters: null,
        activeBearingDeg: null,
        closingSegmentMeters: null,
        projectedPerimeterM: null,
        projectedAreaM2: null,
        snappingToStart: false,
      };
    }

    const lastVertex = draftCoords[draftCoords.length - 1];
    const activeSegmentMeters = this.computeSegmentDistanceM(lastVertex, effectiveCursor);
    const activeBearingDeg = this.computeBearingDeg(lastVertex, effectiveCursor);

    let accumulatedMeters = 0;
    for (let i = 1; i < draftCoords.length; i++) {
      accumulatedMeters += this.computeSegmentDistanceM(draftCoords[i - 1], draftCoords[i]);
    }

    if (snappingToStart && draftCoords.length >= 3) {
      const closedMetrics = this.computeMetrics(draftCoords);
      return {
        cursorLat: effectiveCursor[1],
        cursorLng: effectiveCursor[0],
        activeSegmentMeters,
        activeBearingDeg,
        closingSegmentMeters: 0,
        projectedPerimeterM: closedMetrics.perimeterM,
        projectedAreaM2: closedMetrics.areaM2,
        snappingToStart: true,
      };
    }

    const closingSegmentMeters =
      draftCoords.length >= 2
        ? this.computeSegmentDistanceM(effectiveCursor, draftCoords[0])
        : null;

    const tentativeCoords = [...draftCoords, effectiveCursor];
    const projectedAreaM2 =
      tentativeCoords.length >= 3 ? this.computeMetrics(tentativeCoords).areaM2 : null;

    const projectedPerimeterM =
      accumulatedMeters + activeSegmentMeters + (closingSegmentMeters ?? 0);

    return {
      cursorLat: effectiveCursor[1],
      cursorLng: effectiveCursor[0],
      activeSegmentMeters,
      activeBearingDeg,
      closingSegmentMeters,
      projectedPerimeterM,
      projectedAreaM2,
      snappingToStart: false,
    };
  }

  computeGeoSummary(coords: LngLat[]): ParcelGeoSummary {
    const fallbackPoint: LatLngTuple =
      coords.length > 0 ? [coords[0][1], coords[0][0]] : [0, 0];

    if (coords.length < 3) {
      return {
        centroid: fallbackPoint,
        bounds: {
          north: fallbackPoint[0],
          south: fallbackPoint[0],
          east: fallbackPoint[1],
          west: fallbackPoint[1],
        },
        vertices: this.computeDraftVerticesDetail(coords),
      };
    }

    try {
      const closed = [...coords, coords[0]];
      const poly = polygon([closed]);
      const [minX, minY, maxX, maxY] = bbox(poly);
      const centerPt = pointOnFeature(poly).geometry.coordinates;

      const vertices: VertexGeoDetail[] = coords.map((coord, idx) => {
        const nextIdx = (idx + 1) % coords.length;
        const nextCoord = coords[nextIdx];
        return {
          index: idx,
          label: `P${idx + 1}`,
          lat: coord[1],
          lng: coord[0],
          segmentMeters: this.computeSegmentDistanceM(coord, nextCoord),
          segmentToLabel: `P${idx + 1} → P${nextIdx + 1}`,
        };
      });

      return {
        centroid: [centerPt[1], centerPt[0]],
        bounds: {
          north: maxY,
          south: minY,
          east: maxX,
          west: minX,
        },
        vertices,
      };
    } catch {
      return {
        centroid: fallbackPoint,
        bounds: {
          north: fallbackPoint[0],
          south: fallbackPoint[0],
          east: fallbackPoint[1],
          west: fallbackPoint[1],
        },
        vertices: this.computeDraftVerticesDetail(coords),
      };
    }
  }

  buildQuadrantLines(coords: LngLat[], cols: number, rows: number): LatLngTuple[][] {
    if (coords.length < 3 || (cols <= 1 && rows <= 1)) {
      return [];
    }

    try {
      const closed = [...coords, coords[0]];
      const poly = polygon([closed]);
      const [minX, minY, maxX, maxY] = bbox(poly);
      const lines: LatLngTuple[][] = [];

      for (let c = 1; c < cols; c++) {
        const x = minX + ((maxX - minX) * c) / cols;
        const vertical = lineString([
          [x, minY - 0.01],
          [x, maxY + 0.01],
        ]);
        const clipped = lineSplit(vertical, poly);
        clipped.features.forEach((segment) => {
          const mid = center(segment);
          if (booleanPointInPolygon(mid, poly)) {
            lines.push(segment.geometry.coordinates.map((pt) => [pt[1], pt[0]]));
          }
        });
      }

      for (let r = 1; r < rows; r++) {
        const y = minY + ((maxY - minY) * r) / rows;
        const horizontal = lineString([
          [minX - 0.01, y],
          [maxX + 0.01, y],
        ]);
        const clipped = lineSplit(horizontal, poly);
        clipped.features.forEach((segment) => {
          const mid = center(segment);
          if (booleanPointInPolygon(mid, poly)) {
            lines.push(segment.geometry.coordinates.map((pt) => [pt[1], pt[0]]));
          }
        });
      }

      return lines;
    } catch {
      return [];
    }
  }

  getLabelLatLng(coords: LngLat[]): LatLngTuple {
    try {
      const closed = [...coords, coords[0]];
      const poly = polygon([closed]);
      const pt = pointOnFeature(poly).geometry.coordinates;
      return [pt[1], pt[0]];
    } catch {
      return [coords[0][1], coords[0][0]];
    }
  }

  buildPerimeterLine(coords: LngLat[]): {
    lineGeo: Feature<LineString>;
    totalKm: number;
    latLngs: LatLngTuple[];
    vertexCumulativeKm: number[];
  } {
    const closedCoords = [...coords, coords[0]];
    const lineGeo = lineString(closedCoords);
    const totalKm = length(lineGeo, { units: 'kilometers' });
    const latLngs: LatLngTuple[] = closedCoords.map((c) => [c[1], c[0]]);

    const vertexCumulativeKm: number[] = [0];
    let accKm = 0;
    for (let i = 1; i < closedCoords.length; i++) {
      accKm += length(lineString([closedCoords[i - 1], closedCoords[i]]), {
        units: 'kilometers',
      });
      vertexCumulativeKm.push(accKm);
    }

    return { lineGeo, totalKm, latLngs, vertexCumulativeKm };
  }

  getPointAlongPerimeter(lineGeo: Feature<LineString>, distKm: number): LatLngTuple {
    const pt = along(lineGeo, distKm, { units: 'kilometers' });
    const [lon, lat] = pt.geometry.coordinates;
    return [lat, lon];
  }

  getTraveledSlice(lineGeo: Feature<LineString>, distKm: number): LatLngTuple[] {
    const sliced = lineSliceAlong(lineGeo, 0, distKm, { units: 'kilometers' });
    return sliced.geometry.coordinates.map((c) => [c[1], c[0]]);
  }
}
