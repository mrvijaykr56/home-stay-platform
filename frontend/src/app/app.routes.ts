import { Routes } from '@angular/router';
import { authGuardTo, roleGuard } from '@homestay/shared-models';
import { LoginPageComponent } from './auth/login.page';
import { UnauthorizedPageComponent } from './auth/unauthorized.page';
import { GuestShellComponent } from './features/guest/guest-shell.component';
import { HomePageComponent } from './features/guest/home.page';

const partnerAuthGuard = authGuardTo('/partner/login');

export const routes: Routes = [
  { path: 'login', component: LoginPageComponent },
  {
    path: 'partner/login',
    loadComponent: () => import('./auth/partner-login.page').then((m) => m.PartnerLoginPageComponent),
  },
  { path: 'unauthorized', component: UnauthorizedPageComponent },
  {
    path: 'owner',
    canMatch: [partnerAuthGuard, roleGuard(['OWNER', 'ADMIN'], '/partner/login')],
    canActivate: [partnerAuthGuard, roleGuard(['OWNER', 'ADMIN'], '/partner/login')],
    loadChildren: () => import('./features/owner/owner.routes').then((m) => m.OWNER_ROUTES),
  },
  {
    path: 'ops',
    canMatch: [partnerAuthGuard, roleGuard(['CARETAKER', 'ADMIN'], '/partner/login')],
    canActivate: [partnerAuthGuard, roleGuard(['CARETAKER', 'ADMIN'], '/partner/login')],
    loadChildren: () => import('./features/ops/ops.routes').then((m) => m.OPS_ROUTES),
  },
  {
    path: 'admin',
    canMatch: [partnerAuthGuard, roleGuard(['ADMIN'], '/partner/login')],
    canActivate: [partnerAuthGuard, roleGuard(['ADMIN'], '/partner/login')],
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
      {
        path: 'shortlist/:token',
        loadComponent: () => import('./features/guest/shortlist.page').then((m) => m.ShortlistPageComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
