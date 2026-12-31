import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    path: '',
    renderMode: RenderMode.Server,
  },
  {
    path: 'stays/:city',
    renderMode: RenderMode.Server,
  },
  {
    path: 'villa/:slug',
    renderMode: RenderMode.Server,
  },
  {
    path: 'checkout/:holdId',
    renderMode: RenderMode.Server,
  },
  {
    path: 'bookings/:code',
    renderMode: RenderMode.Server,
  },
  {
    path: '**',
    renderMode: RenderMode.Server,
  },
];
