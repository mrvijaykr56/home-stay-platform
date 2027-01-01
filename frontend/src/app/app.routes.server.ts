import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  { path: '', renderMode: RenderMode.Server },
  { path: 'stays/:city', renderMode: RenderMode.Server },
  { path: 'villa/:slug', renderMode: RenderMode.Server },
  { path: 'checkout/:holdId', renderMode: RenderMode.Client },
  { path: 'bookings/:code', renderMode: RenderMode.Client },
  { path: 'shortlist/:token', renderMode: RenderMode.Client },
  { path: 'login', renderMode: RenderMode.Client },
  { path: 'partner/login', renderMode: RenderMode.Client },
  { path: 'unauthorized', renderMode: RenderMode.Client },
  { path: 'owner', renderMode: RenderMode.Client },
  { path: 'owner/**', renderMode: RenderMode.Client },
  { path: 'ops', renderMode: RenderMode.Client },
  { path: 'ops/**', renderMode: RenderMode.Client },
  { path: 'admin', renderMode: RenderMode.Client },
  { path: 'admin/**', renderMode: RenderMode.Client },
  { path: '**', renderMode: RenderMode.Client },
];
