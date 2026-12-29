import { Routes } from '@angular/router';

export const PARCELS_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/parcels-workspace/parcels-workspace.component').then(
        (m) => m.ParcelsWorkspaceComponent
      ),
  },
];
