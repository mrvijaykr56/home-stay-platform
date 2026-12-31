import { Routes } from '@angular/router';
import { OwnerShellComponent } from './owner-shell.component';

export const OWNER_ROUTES: Routes = [
  {
    path: '',
    component: OwnerShellComponent,
    children: [
      {
        path: 'dashboard',
        loadComponent: () => import('./owner-dashboard.page').then((m) => m.OwnerDashboardPageComponent),
      },
      {
        path: 'calendar',
        loadComponent: () => import('./owner-calendar.page').then((m) => m.OwnerCalendarPageComponent),
      },
      {
        path: 'payouts',
        loadComponent: () => import('./owner-payouts.page').then((m) => m.OwnerPayoutsPageComponent),
      },
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: '**', redirectTo: 'dashboard' },
    ],
  },
];
