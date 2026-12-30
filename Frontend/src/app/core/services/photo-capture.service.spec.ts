import { TestBed } from '@angular/core/testing';
import { PhotoCaptureService } from './photo-capture.service';

describe('PhotoCaptureService', () => {
  let service: PhotoCaptureService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(PhotoCaptureService);
  });

  it('should scale landscape and portrait dimensions down proportionally to maxDimension', () => {
    expect(service.computeTargetSize(1800, 900, 900)).toEqual({ width: 900, height: 450 });
    expect(service.computeTargetSize(1000, 2000, 900)).toEqual({ width: 450, height: 900 });
  });

  it('should keep dimensions unchanged when already within maxDimension', () => {
    expect(service.computeTargetSize(640, 480, 900)).toEqual({ width: 640, height: 480 });
  });
});
