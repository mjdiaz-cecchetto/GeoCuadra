import { Routes } from '@angular/router';

export const APP_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'parcelas',
  },
  {
    path: 'parcelas',
    title: 'GeoCuadra · Parcelas y Cuadrantes',
    loadChildren: () =>
      import('@features/parcels/parcels.routes').then((m) => m.PARCELS_ROUTES),
  },
  {
    path: '**',
    redirectTo: 'parcelas',
  },
];
