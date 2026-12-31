import { Routes } from '@angular/router';
import { roleGuard } from '@homestay/shared-models';
import { OwnerLoginPageComponent } from './owner-login.page';

export const routes: Routes = [
  { path: 'login', component: OwnerLoginPageComponent },
  {
    path: 'dashboard',
    loadComponent: () => import('./owner-dashboard.page').then((m) => m.OwnerDashboardPageComponent),
    canActivate: [roleGuard(['OWNER', 'ADMIN'], '/login')],
  },
  {
    path: 'calendar',
    loadComponent: () => import('./owner-calendar.page').then((m) => m.OwnerCalendarPageComponent),
    canActivate: [roleGuard(['OWNER', 'ADMIN'], '/login')],
  },
  {
    path: 'payouts',
    loadComponent: () => import('./owner-payouts.page').then((m) => m.OwnerPayoutsPageComponent),
    canActivate: [roleGuard(['OWNER', 'ADMIN'], '/login')],
  },
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  { path: '**', redirectTo: 'dashboard' },
];
