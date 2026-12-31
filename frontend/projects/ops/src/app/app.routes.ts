import { Routes } from '@angular/router';
import { roleGuard } from '@homestay/shared-models';
import { OpsLoginPageComponent } from './ops-login.page';

export const routes: Routes = [
  { path: 'login', component: OpsLoginPageComponent },
  {
    path: 'today',
    loadComponent: () => import('./ops-today.page').then((m) => m.OpsTodayPageComponent),
    canActivate: [roleGuard(['CARETAKER', 'ADMIN'], '/login')],
  },
  {
    path: 'checkin/:bookingCode',
    loadComponent: () => import('./ops-checkin.page').then((m) => m.OpsCheckinPageComponent),
    canActivate: [roleGuard(['CARETAKER', 'ADMIN'], '/login')],
  },
  {
    path: 'checkout/:bookingCode',
    loadComponent: () => import('./ops-checkout.page').then((m) => m.OpsCheckoutPageComponent),
    canActivate: [roleGuard(['CARETAKER', 'ADMIN'], '/login')],
  },
  { path: '', redirectTo: 'today', pathMatch: 'full' },
  { path: '**', redirectTo: 'today' },
];
