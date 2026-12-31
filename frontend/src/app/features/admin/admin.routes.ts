import { Routes } from '@angular/router';
import { AdminShellComponent } from './admin-shell.component';

export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminShellComponent,
    children: [
      {
        path: 'properties',
        loadComponent: () => import('./admin-properties.page').then((m) => m.AdminPropertiesPageComponent),
      },
      {
        path: 'pricing',
        loadComponent: () => import('./admin-pricing.page').then((m) => m.AdminPricingPageComponent),
      },
      {
        path: 'bookings',
        loadComponent: () => import('./admin-bookings.page').then((m) => m.AdminBookingsPageComponent),
      },
      {
        path: 'finance',
        loadComponent: () => import('./admin-finance.page').then((m) => m.AdminFinancePageComponent),
      },
      { path: '', redirectTo: 'properties', pathMatch: 'full' },
      { path: '**', redirectTo: 'properties' },
    ],
  },
];
