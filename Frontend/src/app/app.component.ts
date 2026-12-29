import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SharedUiModule } from '@shared/index';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, SharedUiModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {}
