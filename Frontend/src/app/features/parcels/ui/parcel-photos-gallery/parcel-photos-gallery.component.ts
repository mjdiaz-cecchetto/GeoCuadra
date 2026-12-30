import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NotificationService } from '@core/services/notification.service';
import { PhotoCaptureService } from '@core/services/photo-capture.service';
import { SharedUiModule } from '@shared/index';
import { ParcelPhoto } from '../../models/parcel.model';

@Component({
  selector: 'app-parcel-photos-gallery',
  standalone: true,
  imports: [SharedUiModule],
  templateUrl: './parcel-photos-gallery.component.html',
  styleUrl: './parcel-photos-gallery.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParcelPhotosGalleryComponent {
  private readonly photoCapture = inject(PhotoCaptureService);
  private readonly notifications = inject(NotificationService);

  private readonly cameraInput = viewChild<ElementRef<HTMLInputElement>>('cameraInput');
  private readonly galleryInput = viewChild<ElementRef<HTMLInputElement>>('galleryInput');

  readonly photos = input<ParcelPhoto[]>([]);
  readonly hasParcel = input<boolean>(false);
  readonly activeSubQuadrantCode = input<string | null>(null);

  readonly photoAdded = output<{ dataUrl: string; caption: string; subQuadrantCode?: string }>();
  readonly captionUpdated = output<{ photoId: string; caption: string }>();
  readonly photoRemoved = output<string>();
  readonly copyCoordinates = output<{ text: string; label: string }>();

  readonly processing = signal<boolean>(false);
  readonly filterOnlySubQuadrant = signal<boolean>(false);
  readonly lightboxPhotoId = signal<string | null>(null);
  readonly draftCaption = signal<string>('');

  readonly visiblePhotos = computed(() => {
    const all = this.photos();
    const subCode = this.activeSubQuadrantCode();
    if (this.filterOnlySubQuadrant() && subCode) {
      return all.filter((photo) => photo.subQuadrantCode === subCode);
    }
    return all;
  });

  readonly lightboxPhoto = computed<ParcelPhoto | null>(() => {
    const id = this.lightboxPhotoId();
    if (!id) {
      return null;
    }
    return this.photos().find((p) => p.id === id) ?? null;
  });

  triggerCamera(): void {
    if (!this.hasParcel() || this.processing()) {
      return;
    }
    this.cameraInput()?.nativeElement.click();
  }

  triggerGallery(): void {
    if (!this.hasParcel() || this.processing()) {
      return;
    }
    this.galleryInput()?.nativeElement.click();
  }

  async onFileSelected(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) {
      return;
    }

    this.processing.set(true);
    try {
      const dataUrl = await this.photoCapture.compressImageFile(file);
      const subCode = this.activeSubQuadrantCode() ?? undefined;
      this.photoAdded.emit({
        dataUrl,
        caption: '',
        subQuadrantCode: subCode,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo procesar la foto.';
      this.notifications.show(msg, 3200);
    } finally {
      this.processing.set(false);
    }
  }

  toggleSubQuadrantFilter(): void {
    this.filterOnlySubQuadrant.update((v) => !v);
  }

  openLightbox(photo: ParcelPhoto): void {
    this.lightboxPhotoId.set(photo.id);
    this.draftCaption.set(photo.caption);
  }

  closeLightbox(): void {
    this.lightboxPhotoId.set(null);
  }

  onCaptionInput(event: Event): void {
    this.draftCaption.set((event.target as HTMLInputElement).value);
  }

  onSaveCaption(): void {
    const photo = this.lightboxPhoto();
    if (!photo) {
      return;
    }
    this.captionUpdated.emit({ photoId: photo.id, caption: this.draftCaption() });
  }

  onDeleteLightboxPhoto(): void {
    const photo = this.lightboxPhoto();
    if (!photo) {
      return;
    }
    this.lightboxPhotoId.set(null);
    this.photoRemoved.emit(photo.id);
  }

  onCopyPhotoCoords(photo: ParcelPhoto): void {
    if (photo.lat === null || photo.lng === null) {
      return;
    }
    this.copyCoordinates.emit({
      text: `${photo.lat.toFixed(6)}, ${photo.lng.toFixed(6)}`,
      label: photo.subQuadrantCode ? `Foto ${photo.subQuadrantCode}` : 'Ubicación de foto',
    });
  }

  onDownloadPhoto(photo: ParcelPhoto): void {
    const anchor = document.createElement('a');
    anchor.href = photo.dataUrl;
    anchor.download = `geocuadra-${photo.subQuadrantCode || 'parcela'}-${photo.id}.jpg`;
    anchor.click();
  }

  formatDate(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) {
      return '';
    }
    return d.toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.lightboxPhotoId()) {
      this.closeLightbox();
    }
  }
}
