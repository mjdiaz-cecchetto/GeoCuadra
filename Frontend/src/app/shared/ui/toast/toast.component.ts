import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NotificationService } from '@core/services/notification.service';

@Component({
  selector: 'app-toast',
  standalone: true,
  templateUrl: './toast.component.html',
  styleUrl: './toast.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastComponent {
  private readonly notificationService = inject(NotificationService);

  readonly activeToasts = computed(() => {
    const current = this.notificationService.toast();
    return current ? [current] : [];
  });
}
