import { Injectable, signal } from '@angular/core';

export interface ToastMessage {
  id: number;
  text: string;
}

@Injectable({
  providedIn: 'root',
})
export class NotificationService {
  private readonly _toast = signal<ToastMessage | null>(null);
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private counter = 0;

  readonly toast = this._toast.asReadonly();

  show(text: string, durationMs = 2600): void {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }

    this.counter += 1;
    this._toast.set({ id: this.counter, text });

    this.hideTimer = setTimeout(() => {
      this._toast.set(null);
      this.hideTimer = null;
    }, durationMs);
  }

  clear(): void {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this._toast.set(null);
  }
}
