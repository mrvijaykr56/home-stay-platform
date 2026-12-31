import { Routes } from '@angular/router';
import { BookingStatusPageComponent } from './booking-status.page';
import { CheckoutPageComponent } from './checkout.page';
import { HomePageComponent } from './home.page';
import { StaysPageComponent } from './stays.page';
import { VillaDetailPageComponent } from './villa-detail.page';

export const routes: Routes = [
  { path: '', component: HomePageComponent },
  { path: 'stays/:city', component: StaysPageComponent },
  { path: 'villa/:slug', component: VillaDetailPageComponent },
  { path: 'checkout/:holdId', component: CheckoutPageComponent },
  { path: 'bookings/:code', component: BookingStatusPageComponent },
  { path: '**', redirectTo: '' },
];
