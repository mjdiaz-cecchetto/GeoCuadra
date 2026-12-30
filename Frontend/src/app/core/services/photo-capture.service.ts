import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class PhotoCaptureService {
  /**
   * Comprime una imagen a JPEG liviano manteniendo la relación de aspecto,
   * optimizada para persistencia local y futura sincronización desde campo.
   */
  async compressImageFile(file: File, maxDimension = 900, quality = 0.72): Promise<string> {
    if (!file.type.startsWith('image/')) {
      throw new Error('El archivo seleccionado no es una imagen válida.');
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await this.loadImage(objectUrl);
      const { width, height } = this.computeTargetSize(
        img.naturalWidth || img.width,
        img.naturalHeight || img.height,
        maxDimension
      );

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('No se pudo inicializar el procesador de imagen.');
      }

      ctx.drawImage(img, 0, 0, width, height);
      return canvas.toDataURL('image/jpeg', quality);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  computeTargetSize(
    origWidth: number,
    origHeight: number,
    maxDimension: number
  ): { width: number; height: number } {
    if (origWidth <= 0 || origHeight <= 0) {
      return { width: maxDimension, height: maxDimension };
    }

    if (origWidth <= maxDimension && origHeight <= maxDimension) {
      return { width: Math.round(origWidth), height: Math.round(origHeight) };
    }

    const ratio = origWidth / origHeight;
    if (origWidth >= origHeight) {
      return {
        width: maxDimension,
        height: Math.max(1, Math.round(maxDimension / ratio)),
      };
    }

    return {
      width: Math.max(1, Math.round(maxDimension * ratio)),
      height: maxDimension,
    };
  }

  private loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('No se pudo decodificar la imagen seleccionada.'));
      img.src = src;
    });
  }
}
