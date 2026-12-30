import { Injectable, NgZone, OnDestroy, computed, inject, signal } from '@angular/core';

export type GeolocationStatus =
  | 'idle'
  | 'locating'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'error';

export interface GpsPosition {
  lat: number;
  lng: number;
  accuracy: number;
  heading: number | null;
  speed: number | null;
  timestamp: number;
}

const DEFAULT_POSITION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 3000,
  timeout: 15000,
};

@Injectable({
  providedIn: 'root',
})
export class GeolocationService implements OnDestroy {
  private readonly ngZone = inject(NgZone);

  private readonly _status = signal<GeolocationStatus>('idle');
  private readonly _position = signal<GpsPosition | null>(null);
  private readonly _errorMessage = signal<string | null>(null);

  private watchId: number | null = null;

  readonly isSupported =
    typeof navigator !== 'undefined' && typeof navigator.geolocation !== 'undefined';

  readonly status = this._status.asReadonly();
  readonly position = this._position.asReadonly();
  readonly errorMessage = this._errorMessage.asReadonly();
  readonly isTracking = computed(
    () => this._status() === 'locating' || this._status() === 'active'
  );

  startTracking(options: PositionOptions = DEFAULT_POSITION_OPTIONS): boolean {
    if (!this.isSupported) {
      this._status.set('unavailable');
      this._errorMessage.set('Tu navegador o dispositivo no soporta geolocalización GPS.');
      return false;
    }

    if (this.watchId !== null) {
      return true;
    }

    this._errorMessage.set(null);
    this._status.set(this._position() ? 'active' : 'locating');

    this.ngZone.runOutsideAngular(() => {
      this.watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const parsed = this.mapPosition(pos);
          this.ngZone.run(() => {
            this._position.set(parsed);
            this._status.set('active');
            this._errorMessage.set(null);
          });
        },
        (err) => {
          this.ngZone.run(() => {
            this.handleError(err);
          });
        },
        options
      );
    });

    return true;
  }

  stopTracking(): void {
    if (this.watchId !== null && this.isSupported) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
    this._status.set('idle');
    this._position.set(null);
    this._errorMessage.set(null);
  }

  requestCurrentPosition(
    options: PositionOptions = DEFAULT_POSITION_OPTIONS
  ): Promise<GpsPosition> {
    if (!this.isSupported) {
      const msg = 'Tu navegador o dispositivo no soporta geolocalización GPS.';
      this._status.set('unavailable');
      this._errorMessage.set(msg);
      return Promise.reject(new Error(msg));
    }

    const cached = this._position();
    if (cached && this._status() === 'active' && Date.now() - cached.timestamp < 5000) {
      return Promise.resolve(cached);
    }

    this._errorMessage.set(null);
    if (this._status() !== 'active') {
      this._status.set('locating');
    }

    return new Promise<GpsPosition>((resolve, reject) => {
      this.ngZone.runOutsideAngular(() => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const parsed = this.mapPosition(pos);
            this.ngZone.run(() => {
              this._position.set(parsed);
              this._status.set('active');
              this._errorMessage.set(null);
              resolve(parsed);
            });
          },
          (err) => {
            this.ngZone.run(() => {
              const message = this.handleError(err);
              reject(new Error(message));
            });
          },
          options
        );
      });
    });
  }

  ngOnDestroy(): void {
    this.stopTracking();
  }

  private mapPosition(pos: GeolocationPosition): GpsPosition {
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 0,
      heading:
        typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
          ? pos.coords.heading
          : null,
      speed:
        typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed)
          ? pos.coords.speed
          : null,
      timestamp: pos.timestamp || Date.now(),
    };
  }

  private handleError(err: GeolocationPositionError): string {
    let status: GeolocationStatus = 'error';
    let message = 'No se pudo obtener la ubicación GPS.';

    if (err.code === err.PERMISSION_DENIED) {
      status = 'denied';
      message = 'Permiso de ubicación denegado. Habilitá el GPS en el navegador.';
      this.clearWatchOnly();
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      status = 'unavailable';
      message = 'Señal GPS no disponible en este momento.';
    } else if (err.code === err.TIMEOUT) {
      status = 'error';
      message = 'Tiempo agotado esperando señal GPS. Intentá nuevamente.';
    }

    this._status.set(status);
    this._errorMessage.set(message);
    return message;
  }

  private clearWatchOnly(): void {
    if (this.watchId !== null && this.isSupported) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }
}
