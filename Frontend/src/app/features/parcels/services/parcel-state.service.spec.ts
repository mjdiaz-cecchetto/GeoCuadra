import { TestBed } from '@angular/core/testing';
import { MAP_CONFIG } from '@core/config/map.config';
import { Parcel } from '../models/parcel.model';
import { ParcelStateService } from './parcel-state.service';

describe('ParcelStateService', () => {
  let service: ParcelStateService;

  const sampleA: Parcel = {
    id: 'p_1',
    name: 'Parcela A',
    owner: 'Titular A',
    use: 'Residencial',
    color: '#FF3B5C',
    notes: '',
    gridCols: 3,
    gridRows: 3,
    coords: [
      [-64.262, -27.785],
      [-64.258, -27.785],
      [-64.258, -27.788],
    ],
  };

  const sampleB: Parcel = {
    ...sampleA,
    id: 'p_1',
    name: 'Parcela Importada',
  };

  beforeEach(() => {
    localStorage.removeItem(MAP_CONFIG.storageKey);
    localStorage.removeItem(MAP_CONFIG.legacyStorageKey);
    localStorage.removeItem(MAP_CONFIG.historyStorageKey);
    localStorage.removeItem(MAP_CONFIG.baseLayerStorageKey);

    TestBed.configureTestingModule({});
    service = TestBed.inject(ParcelStateService);
  });

  afterEach(() => {
    localStorage.removeItem(MAP_CONFIG.storageKey);
    localStorage.removeItem(MAP_CONFIG.historyStorageKey);
    localStorage.removeItem(MAP_CONFIG.baseLayerStorageKey);
  });

  it('should persist selected base map layer in localStorage', () => {
    expect(service.baseLayer()).toBe('streets');

    service.setBaseLayer('hybrid');

    expect(service.baseLayer()).toBe('hybrid');
    expect(JSON.parse(localStorage.getItem(MAP_CONFIG.baseLayerStorageKey) ?? '""')).toBe(
      'hybrid'
    );
  });

  it('should merge imported parcels deduplicating colliding ids and replace when requested', () => {
    service.applyImportedParcels([sampleA], 'replace', 'json');
    expect(service.parcels().length).toBe(1);

    service.applyImportedParcels([sampleB], 'merge', 'geojson');
    expect(service.parcels().length).toBe(2);
    expect(service.parcels()[0].id).not.toBe(service.parcels()[1].id);

    service.applyImportedParcels([sampleB], 'replace', 'kml');
    expect(service.parcels().length).toBe(1);
    expect(service.parcels()[0].name).toBe('Parcela Importada');
  });

  it('should delete the currently selected parcel and select the next available one', () => {
    service.applyImportedParcels(
      [sampleA, { ...sampleA, id: 'p_2', name: 'Parcela B' }],
      'replace',
      'json'
    );
    expect(service.selectedParcelId()).toBe('p_1');

    service.deleteSelectedParcel();

    expect(service.parcels().length).toBe(1);
    expect(service.selectedParcelId()).toBe('p_2');
  });

  it('should persist sub-quadrant status and notes and expose enriched views', () => {
    service.applyImportedParcels([sampleA], 'replace', 'json');
    service.selectSubQuadrant('p_1', 'A1');
    service.updateSubQuadrantStatus('A1', 'Relevado');
    service.updateSubQuadrantNotes('A1', 'Lote limpio');

    const selectedCell = service.selectedSubQuadrant();
    expect(selectedCell?.code).toBe('A1');
    expect(selectedCell?.status).toBe('Relevado');
    expect(selectedCell?.notes).toBe('Lote limpio');

    // Al volver a Pendiente sin nota, limpia la entrada del diccionario
    service.updateSubQuadrantNotes('A1', '');
    service.updateSubQuadrantStatus('A1', 'Pendiente');
    expect(service.selectedParcel()?.subQuadrants).toBeUndefined();
  });

  it('should edit vertices live, enforce minimum 3 vertices, discard or save changes', () => {
    service.applyImportedParcels([sampleA], 'replace', 'json');
    const originalArea = service.selectedMetrics()!.areaM2;

    service.startGeometryEdit();
    expect(service.isEditingGeometry()).toBeTrue();
    expect(service.canRemoveEditingVertex()).toBeFalse();

    // No permite bajar de 3 vértices
    service.removeEditingVertex(0);
    expect(service.editingCoords().length).toBe(3);

    // Inserta un 4to vértice y verifica métricas en vivo antes de guardar
    service.insertEditingVertex(1, [-64.256, -27.7865]);
    expect(service.editingCoords().length).toBe(4);
    expect(service.canRemoveEditingVertex()).toBeTrue();
    expect(service.selectedMetrics()!.vertices).toBe(4);
    expect(service.selectedMetrics()!.areaM2).toBeGreaterThan(originalArea);

    // Descartar mantiene intacta la parcela original
    service.discardGeometryEdit();
    expect(service.isEditingGeometry()).toBeFalse();
    expect(service.selectedParcel()!.coords.length).toBe(3);

    // Re-editar y guardar persiste los cambios
    service.startGeometryEdit();
    service.insertEditingVertex(2, [-64.262, -27.788]);
    service.saveGeometryEdit();
    expect(service.isEditingGeometry()).toBeFalse();
    expect(service.selectedParcel()!.coords.length).toBe(4);
  });

  it('should freely split a parcel into multiple parts, archive original history and restore it', () => {
    const squareParcel: Parcel = {
      ...sampleA,
      id: 'p_square',
      name: 'Campo Inicial',
      coords: [
        [-64.262, -27.785],
        [-64.258, -27.785],
        [-64.258, -27.788],
        [-64.262, -27.788],
      ],
    };

    service.applyImportedParcels([squareParcel], 'replace', 'json');
    service.startParcelSplit('p_square');
    expect(service.isSplittingParcel()).toBeTrue();
    expect(service.splitPieces().length).toBe(1);

    // 1er corte vertical -> 2 partes
    service.addCutPoint([-64.260, -27.784]);
    service.addCutPoint([-64.260, -27.789]);
    expect(service.splitPieces().length).toBe(2);

    // 2do corte horizontal -> 4 partes
    service.addCutPoint([-64.263, -27.7865]);
    service.addCutPoint([-64.257, -27.7865]);
    expect(service.splitPieces().length).toBe(4);

    // Deshacer último corte vuelve a 2 partes
    service.undoSplitStep();
    expect(service.splitPieces().length).toBe(2);

    // Confirmar división archiva la parcela inicial en el historial
    service.confirmParcelSplit();
    expect(service.isSplittingParcel()).toBeFalse();
    expect(service.parcels().length).toBe(2);
    expect(service.parcels()[0].origin?.parentName).toBe('Campo Inicial');
    expect(service.parcelHistory().length).toBe(1);
    expect(service.parcelHistory()[0].originalParcel.id).toBe('p_square');

    // Restaurar desde el historial devuelve la parcela original intacta
    service.restoreHistoryRecord(service.parcelHistory()[0].id);
    expect(service.parcelHistory().length).toBe(0);
    expect(service.parcels().length).toBe(1);
    expect(service.parcels()[0].id).toBe('p_square');
    expect(service.parcels()[0].name).toBe('Campo Inicial');
  });

  it('should support global undo and redo across edits and deletions', () => {
    service.applyImportedParcels([sampleA], 'replace', 'json');
    expect(service.parcels().length).toBe(1);

    service.updateSelectedParcel({
      name: 'Parcela Renombrada',
      owner: 'Nuevo Titular',
      use: 'Comercial',
      color: '#5E5CE6',
      country: 'Argentina',
      province: 'Santiago del Estero',
      city: 'La Banda',
      address: 'Av. Belgrano 250',
      notes: 'Actualizada',
    });
    expect(service.selectedParcel()?.name).toBe('Parcela Renombrada');
    expect(service.selectedParcel()?.country).toBe('Argentina');
    expect(service.selectedParcel()?.province).toBe('Santiago del Estero');
    expect(service.selectedParcel()?.city).toBe('La Banda');
    expect(service.canUndo()).toBeTrue();

    service.deleteSelectedParcel();
    expect(service.parcels().length).toBe(0);

    // Undo borrado
    service.undo();
    expect(service.parcels().length).toBe(1);
    expect(service.selectedParcel()?.name).toBe('Parcela Renombrada');
    expect(service.canRedo()).toBeTrue();

    // Undo renombrado
    service.undo();
    expect(service.selectedParcel()?.name).toBe('Parcela A');

    // Redo renombrado
    service.redo();
    expect(service.selectedParcel()?.name).toBe('Parcela Renombrada');
  });

  it('should prevent closing a self-intersecting draft polygon', () => {
    service.setDrawingMode(true);
    service.addDraftVertex([-64.262, -27.785]);
    service.addDraftVertex([-64.258, -27.788]);
    service.addDraftVertex([-64.258, -27.785]);
    service.addDraftVertex([-64.262, -27.788]);

    expect(service.draftHasSelfIntersection()).toBeTrue();
    expect(service.canCloseDraft()).toBeFalse();

    service.closeDraftAndAnimate();
    expect(service.parcels().length).toBe(0);
  });

  it('should measure multi-segment distance and temporary area without mutating parcels', () => {
    service.setMeasuringMode(true);
    expect(service.isMeasuring()).toBeTrue();

    service.addMeasurePoint([-64.262, -27.785]);
    service.addMeasurePoint([-64.258, -27.785]);
    expect(service.measureSummary().pointsCount).toBe(2);
    expect(service.measureSummary().totalDistanceM).toBeGreaterThan(300);
    expect(service.measureSummary().areaM2).toBeNull();

    service.addMeasurePoint([-64.258, -27.788]);
    expect(service.measureSummary().areaM2).toBeGreaterThan(50000);

    service.undoMeasurePoint();
    expect(service.measureSummary().pointsCount).toBe(2);

    service.setMeasuringMode(false);
    expect(service.isMeasuring()).toBeFalse();
    expect(service.measureCoords().length).toBe(0);
  });

  it('should attach, caption, delete and undo georeferenced photos on the selected parcel', () => {
    service.applyImportedParcels([sampleA], 'replace', 'json');

    const ok = service.addPhotoToSelectedParcel(
      'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      'Frente norte',
      'A1'
    );
    expect(ok).toBeTrue();
    expect(service.selectedPhotos().length).toBe(1);
    expect(service.selectedPhotos()[0].subQuadrantCode).toBe('A1');
    expect(service.selectedPhotos()[0].lat).not.toBeNull();

    const photoId = service.selectedPhotos()[0].id;
    service.updatePhotoCaption(photoId, 'Esquina norte verificada');
    expect(service.selectedPhotos()[0].caption).toBe('Esquina norte verificada');

    service.removePhotoFromSelectedParcel(photoId);
    expect(service.selectedPhotos().length).toBe(0);

    // Undo restaura la foto eliminada
    service.undo();
    expect(service.selectedPhotos().length).toBe(1);
    expect(service.selectedPhotos()[0].caption).toBe('Esquina norte verificada');
  });

  it('should start in overview mode with no parcel selected even when parcels exist in storage', () => {
    localStorage.setItem(MAP_CONFIG.storageKey, JSON.stringify([sampleA]));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const freshService = TestBed.inject(ParcelStateService);

    expect(freshService.parcels().length).toBe(1);
    expect(freshService.selectedParcelId()).toBeNull();
    expect(freshService.hasSelectedParcel()).toBeFalse();
  });

  it('should return to overview clearing selection, sub-quadrant and active modes while centering map', () => {
    const commands: string[] = [];
    const sub = service.mapCommand$.subscribe((cmd) => commands.push(cmd.type));

    service.applyImportedParcels([sampleA], 'replace', 'json');
    service.selectSubQuadrant('p_1', 'A1');
    service.startGeometryEdit();
    expect(service.hasSelectedParcel()).toBeTrue();
    expect(service.isEditingGeometry()).toBeTrue();

    service.returnToOverview(true);

    expect(service.selectedParcelId()).toBeNull();
    expect(service.hasSelectedParcel()).toBeFalse();
    expect(service.selectedSubQuadrantCode()).toBeNull();
    expect(service.isEditingGeometry()).toBeFalse();
    expect(commands).toContain('centerAll');
    sub.unsubscribe();
  });
});
