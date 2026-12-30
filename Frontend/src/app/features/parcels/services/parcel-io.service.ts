import { Injectable, inject } from '@angular/core';
import { MAP_CONFIG } from '@core/config/map.config';
import {
  ExportFormat,
  LngLat,
  PARCEL_USE_OPTIONS,
  Parcel,
  ParcelImportResult,
  ParcelOriginRef,
  ParcelPhoto,
  ParcelUse,
  SUB_QUADRANT_STATUS_MAP,
  SubQuadrantRecord,
  SubQuadrantStatus,
} from '../models/parcel.model';
import { ParcelGeometryService } from './parcel-geometry.service';

@Injectable({
  providedIn: 'root',
})
export class ParcelIoService {
  private readonly geometry = inject(ParcelGeometryService);

  buildJsonExport(parcels: Parcel[]): string {
    const enriched = parcels.map((parcel) => ({
      ...parcel,
      metrics: this.geometry.computeMetrics(parcel.coords),
      geoSummary: this.geometry.computeGeoSummary(parcel.coords),
      subQuadrantsDetail: this.buildSubQuadrantsExportDetail(parcel),
    }));
    return JSON.stringify(enriched, null, 2);
  }

  buildGeoJsonExport(parcels: Parcel[]): string {
    const features = parcels
      .filter((parcel) => parcel.coords.length >= 3)
      .map((parcel) => {
        const metrics = this.geometry.computeMetrics(parcel.coords);
        const geoSummary = this.geometry.computeGeoSummary(parcel.coords);
        const subQuadrantsDetail = this.buildSubQuadrantsExportDetail(parcel);
        const closedRing: LngLat[] = [...parcel.coords, parcel.coords[0]];

        return {
          type: 'Feature',
          id: parcel.id,
          properties: {
            id: parcel.id,
            name: parcel.name,
            owner: parcel.owner,
            use: parcel.use,
            color: parcel.color,
            country: parcel.country ?? '',
            province: parcel.province ?? '',
            city: parcel.city ?? '',
            address: parcel.address ?? '',
            notes: parcel.notes,
            gridCols: parcel.gridCols,
            gridRows: parcel.gridRows,
            areaM2: Number(metrics.areaM2.toFixed(2)),
            perimeterM: Number(metrics.perimeterM.toFixed(2)),
            vertices: metrics.vertices,
            centroidLat: Number(geoSummary.centroid[0].toFixed(6)),
            centroidLng: Number(geoSummary.centroid[1].toFixed(6)),
            subQuadrants: parcel.subQuadrants ?? {},
            subQuadrantsDetail,
          },
          geometry: {
            type: 'Polygon',
            coordinates: [closedRing],
          },
        };
      });

    return JSON.stringify(
      {
        type: 'FeatureCollection',
        name: 'GeoCuadra Parcelas',
        features,
      },
      null,
      2
    );
  }

  buildKmlExport(parcels: Parcel[]): string {
    const placemarks = parcels
      .filter((parcel) => parcel.coords.length >= 3)
      .map((parcel) => {
        const metrics = this.geometry.computeMetrics(parcel.coords);
        const closedRing: LngLat[] = [...parcel.coords, parcel.coords[0]];
        const coordsText = closedRing.map((pt) => `${pt[0]},${pt[1]},0`).join(' ');
        const colorHex = this.sanitizeColor(parcel.color);
        const lineKmlColor = this.hexToKmlColor(colorHex, 'ff');
        const fillKmlColor = this.hexToKmlColor(colorHex, '59');

        const subQuadrantsJson =
          parcel.subQuadrants && Object.keys(parcel.subQuadrants).length > 0
            ? JSON.stringify(parcel.subQuadrants)
            : '';

        const locationText = [parcel.city, parcel.province, parcel.country]
          .filter(Boolean)
          .join(', ');

        const descriptionParts = [
          `Uso: ${parcel.use}`,
          parcel.owner ? `Titular: ${parcel.owner}` : null,
          locationText ? `Ubicación: ${locationText}` : null,
          parcel.address ? `Dirección: ${parcel.address}` : null,
          `Área: ${metrics.areaM2 >= 10000 ? `${(metrics.areaM2 / 10000).toFixed(2)} ha` : `${metrics.areaM2.toFixed(0)} m²`}`,
          `Perímetro: ${metrics.perimeterM.toFixed(0)} m`,
          `Cuadrante: ${parcel.gridCols}x${parcel.gridRows}`,
          parcel.notes ? `Obs: ${parcel.notes}` : null,
        ].filter((part): part is string => part !== null);

        return `    <Placemark>
      <name>${this.escapeXml(parcel.name)}</name>
      <description>${this.escapeXml(descriptionParts.join(' | '))}</description>
      <Style>
        <LineStyle>
          <color>${lineKmlColor}</color>
          <width>3</width>
        </LineStyle>
        <PolyStyle>
          <color>${fillKmlColor}</color>
        </PolyStyle>
      </Style>
      <ExtendedData>
        <Data name="id"><value>${this.escapeXml(parcel.id)}</value></Data>
        <Data name="owner"><value>${this.escapeXml(parcel.owner)}</value></Data>
        <Data name="use"><value>${this.escapeXml(parcel.use)}</value></Data>
        <Data name="color"><value>${this.escapeXml(colorHex)}</value></Data>
        ${parcel.country ? `<Data name="country"><value>${this.escapeXml(parcel.country)}</value></Data>` : ''}
        ${parcel.province ? `<Data name="province"><value>${this.escapeXml(parcel.province)}</value></Data>` : ''}
        ${parcel.city ? `<Data name="city"><value>${this.escapeXml(parcel.city)}</value></Data>` : ''}
        ${parcel.address ? `<Data name="address"><value>${this.escapeXml(parcel.address)}</value></Data>` : ''}
        <Data name="notes"><value>${this.escapeXml(parcel.notes)}</value></Data>
        <Data name="gridCols"><value>${parcel.gridCols}</value></Data>
        <Data name="gridRows"><value>${parcel.gridRows}</value></Data>
        <Data name="areaM2"><value>${metrics.areaM2.toFixed(2)}</value></Data>
        <Data name="perimeterM"><value>${metrics.perimeterM.toFixed(2)}</value></Data>
        ${subQuadrantsJson ? `<Data name="subQuadrants"><value>${this.escapeXml(subQuadrantsJson)}</value></Data>` : ''}
      </ExtendedData>
      <Polygon>
        <tessellate>1</tessellate>
        <outerBoundaryIs>
          <LinearRing>
            <coordinates>${coordsText}</coordinates>
          </LinearRing>
        </outerBoundaryIs>
      </Polygon>
    </Placemark>`;
      })
      .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>GeoCuadra - Parcelas</name>
    <description>Exportado desde GeoCuadra</description>
${placemarks}
  </Document>
</kml>
`;
  }

  downloadExport(parcels: Parcel[], format: ExportFormat): void {
    if (format === 'geojson') {
      const content = this.buildGeoJsonExport(parcels);
      this.downloadTextFile(content, 'geocuadra-parcelas.geojson', 'application/geo+json;charset=utf-8');
      return;
    }

    if (format === 'kml') {
      const content = this.buildKmlExport(parcels);
      this.downloadTextFile(
        content,
        'geocuadra-parcelas.kml',
        'application/vnd.google-earth.kml+xml;charset=utf-8'
      );
      return;
    }

    const content = this.buildJsonExport(parcels);
    this.downloadTextFile(content, 'geocuadra-parcelas.json', 'application/json;charset=utf-8');
  }

  parseImportedFile(filename: string, rawContent: string): ParcelImportResult {
    const trimmed = rawContent.trim();
    const lowerName = filename.toLowerCase();

    if (!trimmed) {
      return {
        parcels: [],
        skippedCount: 0,
        format: lowerName.endsWith('.kml')
          ? 'kml'
          : lowerName.endsWith('.geojson')
            ? 'geojson'
            : 'json',
        warnings: ['El archivo está vacío.'],
      };
    }

    if (lowerName.endsWith('.kml') || trimmed.startsWith('<')) {
      return this.parseKml(trimmed);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {
        parcels: [],
        skippedCount: 0,
        format: lowerName.endsWith('.geojson') ? 'geojson' : 'json',
        warnings: ['No se pudo leer el archivo JSON/GeoJSON: formato inválido.'],
      };
    }

    if (this.isGeoJsonObject(parsed)) {
      return this.parseGeoJson(parsed);
    }

    return this.parseNativeJson(parsed);
  }

  normalizeParcelCandidate(raw: unknown, fallbackIndex: number): Parcel | null {
    if (!raw || typeof raw !== 'object') {
      return null;
    }

    const candidate = raw as Record<string, unknown>;
    const rawCoords = candidate['coords'];
    if (!Array.isArray(rawCoords)) {
      return null;
    }

    const coords = this.normalizeRingCoords(rawCoords);
    if (!coords) {
      return null;
    }

    return this.buildParcelFromProps(coords, candidate, fallbackIndex);
  }

  private parseNativeJson(parsed: unknown): ParcelImportResult {
    const items = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as Record<string, unknown>)['parcels'])
        ? ((parsed as Record<string, unknown>)['parcels'] as unknown[])
        : null;

    if (!items) {
      return {
        parcels: [],
        skippedCount: 0,
        format: 'json',
        warnings: ['El JSON no contiene una lista de parcelas ni una estructura GeoJSON válida.'],
      };
    }

    const parcels: Parcel[] = [];
    let skippedCount = 0;

    items.forEach((item, idx) => {
      const normalized = this.normalizeParcelCandidate(item, idx + 1);
      if (normalized) {
        parcels.push(normalized);
      } else {
        skippedCount += 1;
      }
    });

    return {
      parcels,
      skippedCount,
      format: 'json',
      warnings:
        parcels.length === 0
          ? ['No se encontraron polígonos válidos (mínimo 3 vértices) en el JSON.']
          : [],
    };
  }

  private isGeoJsonObject(value: unknown): value is Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const type = (value as Record<string, unknown>)['type'];
    return (
      type === 'FeatureCollection' ||
      type === 'Feature' ||
      type === 'Polygon' ||
      type === 'MultiPolygon'
    );
  }

  private parseGeoJson(root: Record<string, unknown>): ParcelImportResult {
    const parcels: Parcel[] = [];
    let skippedCount = 0;
    const type = root['type'];

    const rawFeatures: Record<string, unknown>[] = [];
    if (type === 'FeatureCollection' && Array.isArray(root['features'])) {
      for (const item of root['features']) {
        if (item && typeof item === 'object') {
          rawFeatures.push(item as Record<string, unknown>);
        } else {
          skippedCount += 1;
        }
      }
    } else if (type === 'Feature') {
      rawFeatures.push(root);
    } else if (type === 'Polygon' || type === 'MultiPolygon') {
      rawFeatures.push({ type: 'Feature', properties: {}, geometry: root });
    }

    rawFeatures.forEach((feature, idx) => {
      const geometry = feature['geometry'] as Record<string, unknown> | null | undefined;
      const props =
        feature['properties'] && typeof feature['properties'] === 'object'
          ? (feature['properties'] as Record<string, unknown>)
          : {};

      if (!geometry || typeof geometry !== 'object') {
        skippedCount += 1;
        return;
      }

      const geomType = geometry['type'];
      const rawCoords = geometry['coordinates'];

      if (geomType === 'Polygon' && Array.isArray(rawCoords) && Array.isArray(rawCoords[0])) {
        const ring = this.normalizeRingCoords(rawCoords[0]);
        if (ring) {
          parcels.push(
            this.buildParcelFromProps(
              ring,
              { id: feature['id'] ?? props['id'], ...props },
              parcels.length + 1
            )
          );
        } else {
          skippedCount += 1;
        }
        return;
      }

      if (geomType === 'MultiPolygon' && Array.isArray(rawCoords)) {
        let importedAny = false;
        rawCoords.forEach((poly, partIdx) => {
          if (!Array.isArray(poly) || !Array.isArray(poly[0])) {
            return;
          }
          const ring = this.normalizeRingCoords(poly[0]);
          if (!ring) {
            return;
          }
          const baseName = this.readString(props, ['name', 'nombre', 'title', 'Name']);
          const partName =
            baseName && rawCoords.length > 1
              ? `${baseName} (${partIdx + 1})`
              : baseName || `Parcela importada #${idx + 1}`;
          parcels.push(
            this.buildParcelFromProps(
              ring,
              { ...props, name: partName, id: undefined },
              parcels.length + 1
            )
          );
          importedAny = true;
        });

        if (!importedAny) {
          skippedCount += 1;
        }
        return;
      }

      skippedCount += 1;
    });

    return {
      parcels,
      skippedCount,
      format: 'geojson',
      warnings:
        parcels.length === 0
          ? ['El archivo GeoJSON no contiene polígonos válidos (Polygon / MultiPolygon).']
          : [],
    };
  }

  private parseKml(xmlText: string): ParcelImportResult {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) {
      return {
        parcels: [],
        skippedCount: 0,
        format: 'kml',
        warnings: ['No se pudo leer el archivo KML: XML inválido.'],
      };
    }

    const placemarks = Array.from(doc.getElementsByTagName('Placemark'));
    const parcels: Parcel[] = [];
    let skippedCount = 0;

    placemarks.forEach((placemark) => {
      const nameEl = placemark.getElementsByTagName('name')[0];
      const descEl = placemark.getElementsByTagName('description')[0];
      const extendedProps = this.extractKmlExtendedData(placemark);

      const polygons = Array.from(placemark.getElementsByTagName('Polygon'));
      if (polygons.length === 0) {
        skippedCount += 1;
        return;
      }

      polygons.forEach((polyEl, partIdx) => {
        const coordsEl = polyEl.getElementsByTagName('coordinates')[0];
        const rawText = coordsEl?.textContent?.trim() ?? '';
        const rawPairs = rawText
          .split(/\s+/)
          .filter(Boolean)
          .map((token) => {
            const parts = token.split(',');
            return [Number(parts[0]), Number(parts[1])];
          });

        const ring = this.normalizeRingCoords(rawPairs);
        if (!ring) {
          skippedCount += 1;
          return;
        }

        const baseName = nameEl?.textContent?.trim() || '';
        const finalName =
          baseName && polygons.length > 1
            ? `${baseName} (${partIdx + 1})`
            : baseName || `Parcela KML #${parcels.length + 1}`;

        parcels.push(
          this.buildParcelFromProps(
            ring,
            {
              ...extendedProps,
              name: finalName,
              notes: extendedProps['notes'] ?? descEl?.textContent?.trim() ?? '',
            },
            parcels.length + 1
          )
        );
      });
    });

    return {
      parcels,
      skippedCount,
      format: 'kml',
      warnings:
        parcels.length === 0
          ? ['El archivo KML no contiene polígonos (<Polygon>) válidos.']
          : [],
    };
  }

  private extractKmlExtendedData(placemark: Element): Record<string, unknown> {
    const props: Record<string, unknown> = {};
    const dataNodes = Array.from(placemark.getElementsByTagName('Data'));
    for (const node of dataNodes) {
      const key = node.getAttribute('name');
      const valueEl = node.getElementsByTagName('value')[0];
      if (key && valueEl) {
        props[key] = valueEl.textContent?.trim() ?? '';
      }
    }
    return props;
  }

  private normalizeRingCoords(rawCoords: unknown[]): LngLat[] | null {
    const valid: LngLat[] = [];
    for (const item of rawCoords) {
      if (!Array.isArray(item) || item.length < 2) {
        continue;
      }
      const lng = Number(item[0]);
      const lat = Number(item[1]);
      if (
        !Number.isFinite(lng) ||
        !Number.isFinite(lat) ||
        lng < -180 ||
        lng > 180 ||
        lat < -90 ||
        lat > 90
      ) {
        continue;
      }
      valid.push([lng, lat]);
    }

    if (valid.length >= 2) {
      const first = valid[0];
      const last = valid[valid.length - 1];
      if (Math.abs(first[0] - last[0]) < 1e-9 && Math.abs(first[1] - last[1]) < 1e-9) {
        valid.pop();
      }
    }

    return valid.length >= 3 ? valid : null;
  }

  private buildParcelFromProps(
    coords: LngLat[],
    props: Record<string, unknown>,
    fallbackIndex: number
  ): Parcel {
    const rawUse = this.readString(props, ['use', 'uso', 'estado']);
    const use: ParcelUse = PARCEL_USE_OPTIONS.includes(rawUse as ParcelUse)
      ? (rawUse as ParcelUse)
      : 'Residencial';

    const rawId = this.readString(props, ['id']);
    const name =
      this.readString(props, ['name', 'nombre', 'title', 'Name']) ||
      `Parcela #${fallbackIndex}`;
    const owner = this.readString(props, ['owner', 'titular', 'responsable']);
    const country = this.readString(props, ['country', 'pais', 'país']);
    const province = this.readString(props, ['province', 'provincia', 'state']);
    const city = this.readString(props, ['city', 'ciudad', 'localidad']);
    const address = this.readString(props, ['address', 'direccion', 'dirección', 'barrio']);
    const notes = this.readString(props, ['notes', 'notas', 'observaciones', 'description']);
    const color = this.sanitizeColor(props['color']);
    const gridCols = this.clampGrid(Number(props['gridCols']));
    const gridRows = this.clampGrid(Number(props['gridRows']));
    const subQuadrants = this.sanitizeSubQuadrants(props['subQuadrants']);
    const origin = this.sanitizeOrigin(props['origin']);
    const photos = this.sanitizePhotos(props['photos']);

    return {
      id: rawId || `parcel_imp_${Date.now()}_${fallbackIndex}`,
      name,
      owner,
      use,
      color,
      ...(country ? { country } : {}),
      ...(province ? { province } : {}),
      ...(city ? { city } : {}),
      ...(address ? { address } : {}),
      notes,
      gridCols,
      gridRows,
      coords,
      ...(subQuadrants ? { subQuadrants } : {}),
      ...(origin ? { origin } : {}),
      ...(photos ? { photos } : {}),
    };
  }

  sanitizePhotos(raw: unknown): ParcelPhoto[] | undefined {
    if (!Array.isArray(raw)) {
      return undefined;
    }

    const cleaned: ParcelPhoto[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const obj = item as Record<string, unknown>;
      const id = typeof obj['id'] === 'string' && obj['id'].trim() ? obj['id'].trim() : '';
      const dataUrl =
        typeof obj['dataUrl'] === 'string' && obj['dataUrl'].startsWith('data:image/')
          ? obj['dataUrl']
          : '';
      if (!id || !dataUrl) {
        continue;
      }

      const latNum = typeof obj['lat'] === 'number' && Number.isFinite(obj['lat']) ? obj['lat'] : null;
      const lngNum = typeof obj['lng'] === 'number' && Number.isFinite(obj['lng']) ? obj['lng'] : null;
      const subQuadrantCode =
        typeof obj['subQuadrantCode'] === 'string' && obj['subQuadrantCode'].trim()
          ? obj['subQuadrantCode'].trim()
          : undefined;

      cleaned.push({
        id,
        dataUrl,
        caption: typeof obj['caption'] === 'string' ? obj['caption'].trim() : '',
        takenAt:
          typeof obj['takenAt'] === 'string' && obj['takenAt'].trim()
            ? obj['takenAt'].trim()
            : new Date().toISOString(),
        lat: latNum,
        lng: lngNum,
        ...(subQuadrantCode ? { subQuadrantCode } : {}),
      });
    }

    return cleaned.length > 0 ? cleaned : undefined;
  }

  sanitizeOrigin(raw: unknown): ParcelOriginRef | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return undefined;
    }
    const obj = raw as Record<string, unknown>;
    const rootParcelId = typeof obj['rootParcelId'] === 'string' ? obj['rootParcelId'].trim() : '';
    const parentParcelId =
      typeof obj['parentParcelId'] === 'string' ? obj['parentParcelId'].trim() : '';
    const parentName = typeof obj['parentName'] === 'string' ? obj['parentName'].trim() : '';
    const splitAt = typeof obj['splitAt'] === 'string' ? obj['splitAt'].trim() : '';
    const partNumber = Number(obj['partNumber']);
    const totalParts = Number(obj['totalParts']);

    if (!rootParcelId || !parentParcelId || !parentName) {
      return undefined;
    }

    return {
      rootParcelId,
      parentParcelId,
      parentName,
      splitAt: splitAt || new Date().toISOString(),
      partNumber: Number.isFinite(partNumber) && partNumber >= 1 ? Math.round(partNumber) : 1,
      totalParts: Number.isFinite(totalParts) && totalParts >= 2 ? Math.round(totalParts) : 2,
    };
  }

  sanitizeSubQuadrants(raw: unknown): Record<string, SubQuadrantRecord> | undefined {
    let source = raw;
    if (typeof source === 'string' && source.trim()) {
      try {
        source = JSON.parse(source);
      } catch {
        return undefined;
      }
    }

    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      return undefined;
    }

    const cleaned: Record<string, SubQuadrantRecord> = {};
    for (const [code, value] of Object.entries(source as Record<string, unknown>)) {
      if (!code.trim() || !value || typeof value !== 'object') {
        continue;
      }
      const rec = value as Record<string, unknown>;
      const rawStatus = typeof rec['status'] === 'string' ? rec['status'] : 'Pendiente';
      const status: SubQuadrantStatus =
        rawStatus in SUB_QUADRANT_STATUS_MAP ? (rawStatus as SubQuadrantStatus) : 'Pendiente';
      const notes = typeof rec['notes'] === 'string' ? rec['notes'].trim() : '';

      if (status !== 'Pendiente' || notes) {
        cleaned[code.trim()] = notes ? { status, notes } : { status };
      }
    }

    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
  }

  private buildSubQuadrantsExportDetail(parcel: Parcel): Array<{
    code: string;
    status: SubQuadrantStatus;
    notes: string;
    areaM2: number;
    centroidLat: number;
    centroidLng: number;
  }> {
    const cells = this.geometry.buildSubQuadrants(
      parcel.coords,
      parcel.gridCols,
      parcel.gridRows
    );
    return cells.map((cell) => {
      const saved = parcel.subQuadrants?.[cell.code];
      return {
        code: cell.code,
        status: saved?.status ?? 'Pendiente',
        notes: saved?.notes ?? '',
        areaM2: Number(cell.areaM2.toFixed(2)),
        centroidLat: Number(cell.centroid[0].toFixed(6)),
        centroidLng: Number(cell.centroid[1].toFixed(6)),
      };
    });
  }

  private readString(obj: Record<string, unknown>, keys: string[]): string {
    for (const key of keys) {
      const val = obj[key];
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
      if (typeof val === 'number' && Number.isFinite(val)) {
        return String(val);
      }
    }
    return '';
  }

  private clampGrid(value: number): number {
    if (!Number.isFinite(value)) {
      return MAP_CONFIG.defaultGridCols;
    }
    return Math.max(MAP_CONFIG.minGridSize, Math.min(MAP_CONFIG.maxGridSize, Math.round(value)));
  }

  private sanitizeColor(color: unknown): string {
    if (typeof color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(color.trim())) {
      return color.trim();
    }
    return MAP_CONFIG.defaultParcelColor;
  }

  private hexToKmlColor(hex: string, alphaHex: string): string {
    const clean = hex.replace('#', '');
    const r = clean.slice(0, 2);
    const g = clean.slice(2, 4);
    const b = clean.slice(4, 6);
    return `${alphaHex}${b}${g}${r}`.toLowerCase();
  }

  private escapeXml(value: string): string {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  private downloadTextFile(content: string, filename: string, mimeType: string): void {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
