import { Routes } from '@angular/router';
import { roleGuard } from '@homestay/shared-models';
import { AdminLoginPageComponent } from './admin-login.page';

export const routes: Routes = [
  { path: 'login', component: AdminLoginPageComponent },
  {
    path: 'onboarding',
    loadComponent: () => import('./admin-onboarding.page').then((m) => m.AdminOnboardingPageComponent),
    canActivate: [roleGuard(['ADMIN'], '/login')],
  },
  {
    path: 'bookings',
    loadComponent: () => import('./admin-bookings.page').then((m) => m.AdminBookingsPageComponent),
    canActivate: [roleGuard(['ADMIN'], '/login')],
  },
  {
    path: 'finance',
    loadComponent: () => import('./admin-finance.page').then((m) => m.AdminFinancePageComponent),
    canActivate: [roleGuard(['ADMIN'], '/login')],
  },
  { path: '', redirectTo: 'onboarding', pathMatch: 'full' },
  { path: '**', redirectTo: 'onboarding' },
];
