import { Routes } from '@angular/router';
import { authGuard, roleGuard } from '@homestay/shared-models';
import { LoginPageComponent } from './auth/login.page';
import { UnauthorizedPageComponent } from './auth/unauthorized.page';
import { GuestShellComponent } from './features/guest/guest-shell.component';
import { HomePageComponent } from './features/guest/home.page';

export const routes: Routes = [
  { path: 'login', component: LoginPageComponent },
  { path: 'unauthorized', component: UnauthorizedPageComponent },
  {
    path: 'owner',
    canMatch: [authGuard, roleGuard(['OWNER', 'ADMIN'])],
    canActivate: [authGuard, roleGuard(['OWNER', 'ADMIN'])],
    loadChildren: () => import('./features/owner/owner.routes').then((m) => m.OWNER_ROUTES),
  },
  {
    path: 'ops',
    canMatch: [authGuard, roleGuard(['CARETAKER', 'ADMIN'])],
    canActivate: [authGuard, roleGuard(['CARETAKER', 'ADMIN'])],
    loadChildren: () => import('./features/ops/ops.routes').then((m) => m.OPS_ROUTES),
  },
  {
    path: 'admin',
    canMatch: [authGuard, roleGuard(['ADMIN'])],
    canActivate: [authGuard, roleGuard(['ADMIN'])],
    loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  {
    path: '',
    component: GuestShellComponent,
    children: [
      {
        path: '',
        component: HomePageComponent,
      },
      {
        path: 'stays/:city',
        loadComponent: () => import('./features/guest/stays.page').then((m) => m.StaysPageComponent),
      },
      {
        path: 'villa/:slug',
        loadComponent: () => import('./features/guest/villa-detail.page').then((m) => m.VillaDetailPageComponent),
      },
      {
        path: 'checkout/:holdId',
        loadComponent: () => import('./features/guest/checkout.page').then((m) => m.CheckoutPageComponent),
      },
      {
        path: 'bookings/:code',
        loadComponent: () => import('./features/guest/booking-status.page').then((m) => m.BookingStatusPageComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
