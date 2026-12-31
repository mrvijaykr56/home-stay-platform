import { Routes } from '@angular/router';
import { OpsShellComponent } from './ops-shell.component';

export const OPS_ROUTES: Routes = [
  {
    path: '',
    component: OpsShellComponent,
    children: [
      {
        path: 'today',
        loadComponent: () => import('./ops-today.page').then((m) => m.OpsTodayPageComponent),
      },
      {
        path: 'checkin/:bookingCode',
        loadComponent: () => import('./ops-checkin.page').then((m) => m.OpsCheckinPageComponent),
      },
      {
        path: 'checkout/:bookingCode',
        loadComponent: () => import('./ops-checkout.page').then((m) => m.OpsCheckoutPageComponent),
      },
      { path: '', redirectTo: 'today', pathMatch: 'full' },
      { path: '**', redirectTo: 'today' },
    ],
  },
];
