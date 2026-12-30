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
  SubQuadrantCell,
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
        hasSelfIntersection: this.hasSelfIntersection(draftCoords),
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
        hasSelfIntersection: false,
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
        hasSelfIntersection: this.hasSelfIntersection(draftCoords),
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
      hasSelfIntersection: this.hasSelfIntersection(tentativeCoords),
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

  buildSubQuadrants(coords: LngLat[], cols: number, rows: number): SubQuadrantCell[] {
    if (coords.length < 3 || (cols <= 1 && rows <= 1)) {
      return [];
    }

    try {
      const closed = [...coords, coords[0]];
      const poly = polygon([closed]);
      const [minX, minY, maxX, maxY] = bbox(poly);

      if (maxX <= minX || maxY <= minY) {
        return [];
      }

      const cells: SubQuadrantCell[] = [];
      const dx = (maxX - minX) / cols;
      const dy = (maxY - minY) / rows;

      // Recorremos filas de Norte (arriba) a Sur (abajo) y columnas de Oeste a Este (A1 arriba a la izquierda)
      for (let r = 0; r < rows; r++) {
        const cellMaxY = maxY - dy * r;
        const cellMinY = maxY - dy * (r + 1);

        for (let c = 0; c < cols; c++) {
          const cellMinX = minX + dx * c;
          const cellMaxX = minX + dx * (c + 1);

          const clipped = this.clipPolygonToRect(coords, cellMinX, cellMinY, cellMaxX, cellMaxY);
          if (clipped.length < 3) {
            continue;
          }

          const cellPoly = polygon([[...clipped, clipped[0]]]);
          const areaM2 = area(cellPoly);
          if (!Number.isFinite(areaM2) || areaM2 < 0.5) {
            continue;
          }

          const centerCoords = pointOnFeature(cellPoly).geometry.coordinates;
          const centroid: LatLngTuple = [centerCoords[1], centerCoords[0]];
          const code = `${this.columnIndexToLabel(c)}${r + 1}`;

          cells.push({
            code,
            col: c,
            row: r,
            coords: clipped,
            areaM2,
            centroid,
          });
        }
      }

      return cells;
    } catch {
      return [];
    }
  }

  private columnIndexToLabel(index: number): string {
    let n = index;
    let label = '';
    do {
      label = String.fromCharCode(65 + (n % 26)) + label;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return label;
  }

  private clipPolygonToRect(
    ring: LngLat[],
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): LngLat[] {
    let output = ring;

    output = this.clipAgainstHalfPlane(
      output,
      (p) => p[0] >= minX,
      (a, b) => {
        const denom = b[0] - a[0];
        const t = Math.abs(denom) < 1e-12 ? 0 : (minX - a[0]) / denom;
        return [minX, a[1] + t * (b[1] - a[1])];
      }
    );
    if (output.length < 3) return [];

    output = this.clipAgainstHalfPlane(
      output,
      (p) => p[0] <= maxX,
      (a, b) => {
        const denom = b[0] - a[0];
        const t = Math.abs(denom) < 1e-12 ? 0 : (maxX - a[0]) / denom;
        return [maxX, a[1] + t * (b[1] - a[1])];
      }
    );
    if (output.length < 3) return [];

    output = this.clipAgainstHalfPlane(
      output,
      (p) => p[1] >= minY,
      (a, b) => {
        const denom = b[1] - a[1];
        const t = Math.abs(denom) < 1e-12 ? 0 : (minY - a[1]) / denom;
        return [a[0] + t * (b[0] - a[0]), minY];
      }
    );
    if (output.length < 3) return [];

    output = this.clipAgainstHalfPlane(
      output,
      (p) => p[1] <= maxY,
      (a, b) => {
        const denom = b[1] - a[1];
        const t = Math.abs(denom) < 1e-12 ? 0 : (maxY - a[1]) / denom;
        return [a[0] + t * (b[0] - a[0]), maxY];
      }
    );

    return this.dedupeConsecutivePoints(output);
  }

  private clipAgainstHalfPlane(
    polygonPts: LngLat[],
    isInside: (pt: LngLat) => boolean,
    intersect: (a: LngLat, b: LngLat) => LngLat
  ): LngLat[] {
    if (polygonPts.length === 0) {
      return [];
    }

    const result: LngLat[] = [];
    let prev = polygonPts[polygonPts.length - 1];
    let prevInside = isInside(prev);

    for (const curr of polygonPts) {
      const currInside = isInside(curr);
      if (currInside) {
        if (!prevInside) {
          result.push(intersect(prev, curr));
        }
        result.push(curr);
      } else if (prevInside) {
        result.push(intersect(prev, curr));
      }
      prev = curr;
      prevInside = currInside;
    }

    return result;
  }

  private dedupeConsecutivePoints(pts: LngLat[]): LngLat[] {
    const cleaned: LngLat[] = [];
    for (const pt of pts) {
      const prev = cleaned[cleaned.length - 1];
      if (!prev || Math.abs(prev[0] - pt[0]) > 1e-10 || Math.abs(prev[1] - pt[1]) > 1e-10) {
        cleaned.push(pt);
      }
    }
    if (cleaned.length >= 2) {
      const first = cleaned[0];
      const last = cleaned[cleaned.length - 1];
      if (Math.abs(first[0] - last[0]) <= 1e-10 && Math.abs(first[1] - last[1]) <= 1e-10) {
        cleaned.pop();
      }
    }
    return cleaned;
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

  /**
   * Divide un polígono simple (convexo o cóncavo) utilizando una línea de corte libre
   * (segmento recto o polilínea quebrada de 2 o más puntos).
   * Devuelve los polígonos resultantes (>= 2) o null si la línea no divide al polígono.
   */
  splitPolygonByLine(coords: LngLat[], cutLine: LngLat[]): LngLat[][] | null {
    if (coords.length < 3 || cutLine.length < 2) {
      return null;
    }

    const EPS = 1e-9;
    const cleanPoly = this.dedupeConsecutivePoints(coords);
    if (cleanPoly.length < 3) {
      return null;
    }

    const ccwPoly = this.ensureCounterClockwise(cleanPoly);
    const polyFeature = polygon([[...ccwPoly, ccwPoly[0]]]);
    const cleanCut = this.dedupePolylinePoints(cutLine);
    if (cleanCut.length < 2) {
      return null;
    }

    const n = ccwPoly.length;
    const m = cleanCut.length - 1;

    // Intersecciones acumuladas por arista del polígono y por segmento de la línea de corte
    const polyEdgeSplits: Array<Array<{ t: number; pt: LngLat }>> = Array.from(
      { length: n },
      () => []
    );
    const cutSegSplits: Array<Array<{ u: number; pt: LngLat }>> = Array.from(
      { length: m },
      () => []
    );

    for (let i = 0; i < n; i++) {
      const a1 = ccwPoly[i];
      const a2 = ccwPoly[(i + 1) % n];

      for (let j = 0; j < m; j++) {
        const b1 = cleanCut[j];
        const b2 = cleanCut[j + 1];
        const hit = this.intersectSegments(a1, a2, b1, b2, EPS);
        if (hit) {
          polyEdgeSplits[i].push({ t: hit.t, pt: hit.pt });
          cutSegSplits[j].push({ u: hit.u, pt: hit.pt });
        }
      }
    }

    // Construimos los sub-segmentos de borde (CCW, interior siempre a la izquierda)
    const boundarySegments: Array<[LngLat, LngLat]> = [];
    for (let i = 0; i < n; i++) {
      const a1 = ccwPoly[i];
      const a2 = ccwPoly[(i + 1) % n];
      const hits = polyEdgeSplits[i].sort((x, y) => x.t - y.t);
      const chain: LngLat[] = [a1, ...hits.map((h) => h.pt), a2];
      for (let k = 0; k < chain.length - 1; k++) {
        if (!this.pointsEqual(chain[k], chain[k + 1], EPS)) {
          boundarySegments.push([chain[k], chain[k + 1]]);
        }
      }
    }

    // Construimos solo los sub-segmentos del corte que pasan estrictamente por el interior del polígono
    const interiorCutSegments: Array<[LngLat, LngLat]> = [];
    for (let j = 0; j < m; j++) {
      const b1 = cleanCut[j];
      const b2 = cleanCut[j + 1];
      const hits = cutSegSplits[j].sort((x, y) => x.u - y.u);
      const chain: LngLat[] = [b1, ...hits.map((h) => h.pt), b2];

      for (let k = 0; k < chain.length - 1; k++) {
        const p1 = chain[k];
        const p2 = chain[k + 1];
        if (this.pointsEqual(p1, p2, EPS)) {
          continue;
        }
        const mid: LngLat = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
        if (
          booleanPointInPolygon(mid, polyFeature, { ignoreBoundary: true }) &&
          !this.isPointOnPolygonBoundary(mid, ccwPoly, EPS)
        ) {
          interiorCutSegments.push([p1, p2]);
        }
      }
    }

    if (interiorCutSegments.length === 0) {
      return null;
    }

    // Unificamos nodos con tolerancia EPS y construimos el grafo planar
    const nodes: LngLat[] = [];
    const getNodeId = (pt: LngLat): number => {
      for (let idx = 0; idx < nodes.length; idx++) {
        if (this.pointsEqual(nodes[idx], pt, EPS)) {
          return idx;
        }
      }
      nodes.push(pt);
      return nodes.length - 1;
    };

    const boundaryNodeIds = new Set<number>();
    const boundaryEdges: Array<{ from: number; to: number }> = [];
    for (const [uPt, vPt] of boundarySegments) {
      const u = getNodeId(uPt);
      const v = getNodeId(vPt);
      if (u !== v) {
        boundaryEdges.push({ from: u, to: v });
        boundaryNodeIds.add(u);
        boundaryNodeIds.add(v);
      }
    }

    // Deduplicamos y podando extremos sueltos (spurs) que no cierran contra el borde
    const cutUndirected = new Map<string, [number, number]>();
    for (const [uPt, vPt] of interiorCutSegments) {
      const u = getNodeId(uPt);
      const v = getNodeId(vPt);
      if (u === v) {
        continue;
      }
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      cutUndirected.set(key, [u, v]);
    }

    let pruned = true;
    while (pruned) {
      pruned = false;
      const deg = new Map<number, number>();
      for (const [u, v] of cutUndirected.values()) {
        deg.set(u, (deg.get(u) ?? 0) + 1);
        deg.set(v, (deg.get(v) ?? 0) + 1);
      }
      for (const [key, [u, v]] of Array.from(cutUndirected.entries())) {
        const uDangling = !boundaryNodeIds.has(u) && (deg.get(u) ?? 0) <= 1;
        const vDangling = !boundaryNodeIds.has(v) && (deg.get(v) ?? 0) <= 1;
        if (uDangling || vDangling) {
          cutUndirected.delete(key);
          pruned = true;
        }
      }
    }

    if (cutUndirected.size === 0) {
      return null;
    }

    interface HalfEdge {
      id: number;
      from: number;
      to: number;
      angle: number;
      used: boolean;
    }

    const halfEdges: HalfEdge[] = [];
    const outgoing = new Map<number, HalfEdge[]>();

    const addHalfEdge = (from: number, to: number): void => {
      const pFrom = nodes[from];
      const pTo = nodes[to];
      const edge: HalfEdge = {
        id: halfEdges.length,
        from,
        to,
        angle: Math.atan2(pTo[1] - pFrom[1], pTo[0] - pFrom[0]),
        used: false,
      };
      halfEdges.push(edge);
      const list = outgoing.get(from);
      if (list) {
        list.push(edge);
      } else {
        outgoing.set(from, [edge]);
      }
    };

    for (const edge of boundaryEdges) {
      addHalfEdge(edge.from, edge.to);
    }
    for (const [u, v] of cutUndirected.values()) {
      addHalfEdge(u, v);
      addHalfEdge(v, u);
    }

    // Trazado de caras mínimas CCW (regla del giro más cerrado a la izquierda)
    const faces: LngLat[][] = [];
    const maxSteps = halfEdges.length + 4;

    for (const startEdge of halfEdges) {
      if (startEdge.used) {
        continue;
      }

      const ringIds: number[] = [];
      let current: HalfEdge | null = startEdge;
      let steps = 0;

      while (current && !current.used && steps < maxSteps) {
        current.used = true;
        ringIds.push(current.from);
        steps += 1;

        if (current.to === startEdge.from) {
          break;
        }

        const currentEdge = current;
        const nextCandidates: HalfEdge[] = (outgoing.get(currentEdge.to) ?? []).filter(
          (cand) => !cand.used && cand.to !== currentEdge.from
        );

        if (nextCandidates.length === 0) {
          current = null;
          break;
        }

        const backAngle = Math.atan2(
          nodes[current.from][1] - nodes[current.to][1],
          nodes[current.from][0] - nodes[current.to][0]
        );

        let best: HalfEdge | null = null;
        let bestSweep = Infinity;

        for (const cand of nextCandidates) {
          let sweep = (backAngle - cand.angle) % (Math.PI * 2);
          if (sweep <= 0) {
            sweep += Math.PI * 2;
          }
          if (sweep < bestSweep) {
            bestSweep = sweep;
            best = cand;
          }
        }

        current = best;
      }

      if (current && current.to === startEdge.from && ringIds.length >= 3) {
        const ringCoords = this.dedupeConsecutivePoints(ringIds.map((id) => nodes[id]));
        if (ringCoords.length >= 3 && this.computeSignedArea(ringCoords) > 0) {
          const metrics = this.computeMetrics(ringCoords);
          if (metrics.areaM2 >= 1) {
            faces.push(ringCoords);
          }
        }
      }
    }

    return faces.length >= 2 ? faces : null;
  }

  /**
   * Ejecuta un corte con ligera extensión de extremos para asegurar intersección con bordes.
   * Si es un corte recto de 2 puntos que cae parcialmente dentro del polígono objetivo,
   * extiende la recta hasta atravesar el bbox del polígono.
   */
  splitPolygonWithFlexCut(
    coords: LngLat[],
    cutLine: LngLat[],
    allowStraightAutoExtend = true
  ): LngLat[][] | null {
    if (coords.length < 3 || cutLine.length < 2) {
      return null;
    }

    const slightlyExtended = this.extendCutEndpointsSlightly(cutLine, 1e-6);
    const direct = this.splitPolygonByLine(coords, slightlyExtended);
    if (direct) {
      return direct;
    }

    if (!allowStraightAutoExtend || cutLine.length !== 2) {
      return null;
    }

    // Solo auto-extendemos si el segmento dibujado toca o entra al polígono objetivo
    const polyFeature = polygon([[...coords, coords[0]]]);
    const [a, b] = cutLine;
    const mid: LngLat = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const touchesPolygon =
      booleanPointInPolygon(a, polyFeature) ||
      booleanPointInPolygon(b, polyFeature) ||
      booleanPointInPolygon(mid, polyFeature) ||
      this.segmentIntersectsPolygonBoundary(a, b, coords);

    if (!touchesPolygon) {
      return null;
    }

    const [minX, minY, maxX, maxY] = bbox(polyFeature);
    const diag = Math.hypot(maxX - minX, maxY - minY) + 0.01;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-12) {
      return null;
    }

    const ux = dx / len;
    const uy = dy / len;
    const extended: LngLat[] = [
      [a[0] - ux * diag, a[1] - uy * diag],
      [b[0] + ux * diag, b[1] + uy * diag],
    ];
    return this.splitPolygonByLine(coords, extended);
  }

  /**
   * Detecta si los lados de un polígono cerrado se cruzan entre sí (auto-intersección)
   * y devuelve todos los puntos de cruce encontrados.
   */
  findSelfIntersections(coords: LngLat[]): LngLat[] {
    if (coords.length < 4) {
      return [];
    }

    const EPS = 1e-9;
    const intersections: LngLat[] = [];
    const n = coords.length;

    for (let i = 0; i < n; i++) {
      const a1 = coords[i];
      const a2 = coords[(i + 1) % n];

      for (let j = i + 2; j < n; j++) {
        // Las aristas 0 y n-1 comparten el vértice P1
        if (i === 0 && j === n - 1) {
          continue;
        }

        const b1 = coords[j];
        const b2 = coords[(j + 1) % n];
        const hit = this.intersectSegments(a1, a2, b1, b2, EPS);
        if (hit) {
          const alreadyListed = intersections.some((pt) => this.pointsEqual(pt, hit.pt, 1e-7));
          if (!alreadyListed) {
            intersections.push(hit.pt);
          }
        }
      }
    }

    return intersections;
  }

  hasSelfIntersection(coords: LngLat[]): boolean {
    return this.findSelfIntersections(coords).length > 0;
  }

  private segmentIntersectsPolygonBoundary(a: LngLat, b: LngLat, ring: LngLat[]): boolean {
    for (let i = 0; i < ring.length; i++) {
      if (this.intersectSegments(ring[i], ring[(i + 1) % ring.length], a, b, 1e-9)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Extiende ligeramente los extremos de una línea recta de 2 puntos si se acercan al borde
   * o proyecta un punto al segmento más cercano de un conjunto de polígonos (para snap en mapa).
   */
  findNearestEdgeSnap(
    target: LngLat,
    polygons: LngLat[][]
  ): { point: LngLat; distanceM: number } | null {
    let bestPoint: LngLat | null = null;
    let bestDistM = Infinity;

    for (const ring of polygons) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        const projected = this.projectPointToSegment(target, a, b);
        const distM = this.computeSegmentDistanceM(target, projected);
        if (distM < bestDistM) {
          bestDistM = distM;
          bestPoint = projected;
        }
      }
    }

    return bestPoint ? { point: bestPoint, distanceM: bestDistM } : null;
  }

  extendCutEndpointsSlightly(cutLine: LngLat[], epsilonDeg = 1e-6): LngLat[] {
    if (cutLine.length < 2) {
      return cutLine;
    }
    const result = cutLine.map((pt): LngLat => [pt[0], pt[1]]);
    const first = result[0];
    const second = result[1];
    const dx1 = first[0] - second[0];
    const dy1 = first[1] - second[1];
    const len1 = Math.hypot(dx1, dy1);
    if (len1 > 1e-12) {
      result[0] = [first[0] + (dx1 / len1) * epsilonDeg, first[1] + (dy1 / len1) * epsilonDeg];
    }

    const lastIdx = result.length - 1;
    const last = result[lastIdx];
    const prev = result[lastIdx - 1];
    const dx2 = last[0] - prev[0];
    const dy2 = last[1] - prev[1];
    const len2 = Math.hypot(dx2, dy2);
    if (len2 > 1e-12) {
      result[lastIdx] = [last[0] + (dx2 / len2) * epsilonDeg, last[1] + (dy2 / len2) * epsilonDeg];
    }

    return result;
  }

  private ensureCounterClockwise(ring: LngLat[]): LngLat[] {
    return this.computeSignedArea(ring) >= 0 ? ring : [...ring].reverse();
  }

  private computeSignedArea(ring: LngLat[]): number {
    let sum = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      sum += a[0] * b[1] - b[0] * a[1];
    }
    return sum / 2;
  }

  private dedupePolylinePoints(pts: LngLat[]): LngLat[] {
    const cleaned: LngLat[] = [];
    for (const pt of pts) {
      const prev = cleaned[cleaned.length - 1];
      if (!prev || !this.pointsEqual(prev, pt, 1e-10)) {
        cleaned.push(pt);
      }
    }
    return cleaned;
  }

  private pointsEqual(a: LngLat, b: LngLat, eps: number): boolean {
    return Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps;
  }

  private intersectSegments(
    a1: LngLat,
    a2: LngLat,
    b1: LngLat,
    b2: LngLat,
    eps: number
  ): { t: number; u: number; pt: LngLat } | null {
    const rX = a2[0] - a1[0];
    const rY = a2[1] - a1[1];
    const sX = b2[0] - b1[0];
    const sY = b2[1] - b1[1];

    const denom = rX * sY - rY * sX;
    if (Math.abs(denom) < 1e-14) {
      return null;
    }

    const qpx = b1[0] - a1[0];
    const qpy = b1[1] - a1[1];
    const t = (qpx * sY - qpy * sX) / denom;
    const u = (qpx * rY - qpy * rX) / denom;

    if (t >= -eps && t <= 1 + eps && u >= -eps && u <= 1 + eps) {
      const clampedT = Math.max(0, Math.min(1, t));
      const clampedU = Math.max(0, Math.min(1, u));
      return {
        t: clampedT,
        u: clampedU,
        pt: [a1[0] + clampedT * rX, a1[1] + clampedT * rY],
      };
    }

    return null;
  }

  private isPointOnPolygonBoundary(pt: LngLat, ring: LngLat[], eps: number): boolean {
    for (let i = 0; i < ring.length; i++) {
      const projected = this.projectPointToSegment(pt, ring[i], ring[(i + 1) % ring.length]);
      if (this.pointsEqual(pt, projected, eps * 10)) {
        return true;
      }
    }
    return false;
  }

  private projectPointToSegment(p: LngLat, a: LngLat, b: LngLat): LngLat {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-16) {
      return a;
    }
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
    return [a[0] + t * dx, a[1] + t * dy];
  }
}
