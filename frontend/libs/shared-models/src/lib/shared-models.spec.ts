import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, HttpHeaders, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, UrlSegment, provideRouter } from '@angular/router';
import {
  API_BASE_URL_TOKEN,
  AUTH_LOGIN_ROUTE,
  AuthStateService,
  authGuard,
  authGuardTo,
  authInterceptor,
  defaultLandingRouteForRole,
  roleGuard,
  sanitizeReturnUrl,
} from './auth.service';
import { StorefrontConfigService } from './storefront-config.service';
import {
  addDaysLocal,
  diffDaysLocal,
  formatInr,
  formatLocalDate,
  formatLocalMonth,
  formatStayDateLabel,
  normalizeMediaUrl,
  parseLocalDate,
  roundInr,
  sumInr,
} from './formatters';
import { AuthResponse, extractMountainMetadata } from './models';
import { ToastService, parseProblemError } from './problem-detail';

describe('AuthStateService, formatters & ProblemDetail', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: API_BASE_URL_TOKEN, useValue: 'http://localhost:8080' },
        { provide: AUTH_LOGIN_ROUTE, useValue: '/login' },
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
  });

  it('stores and clears access token, session hint, and user session via Signals', () => {
    const service = TestBed.inject(AuthStateService);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.hasSessionHint()).toBe(false);

    const mockAuth: AuthResponse = {
      accessToken: 'jwt-token-123',
      user: {
        id: 'u-1',
        fullName: 'Platform Admin',
        email: 'admin@homestay.local',
        phone: '+919999999999',
        role: 'ADMIN',
      },
    };
    service.setSession(mockAuth);
    expect(service.isAuthenticated()).toBe(true);
    expect(service.hasSessionHint()).toBe(true);
    expect(service.user()?.role).toBe('ADMIN');

    service.clearSession();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.hasSessionHint()).toBe(false);
    expect(service.accessToken()).toBeNull();
  });

  it('coalesces concurrent 401 responses into a single /auth/refresh request and replays both calls', () => {
    const http = TestBed.inject(HttpClient);
    const httpMock = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(AuthStateService);

    service.setSession({
      accessToken: 'expired-jwt',
      user: { id: 'u-1', fullName: 'Owner', email: 'o@t.in', phone: '+919800000001', role: 'OWNER' },
    });

    const results: unknown[] = [];
    http.get('http://localhost:8080/api/v1/owner/dashboard').subscribe((res) => results.push(res));
    http.get('http://localhost:8080/api/v1/owner/payouts').subscribe((res) => results.push(res));

    const r1 = httpMock.expectOne('http://localhost:8080/api/v1/owner/dashboard');
    const r2 = httpMock.expectOne('http://localhost:8080/api/v1/owner/payouts');
    expect(r1.request.headers.get('Authorization')).toBe('Bearer expired-jwt');
    expect(r2.request.headers.get('Authorization')).toBe('Bearer expired-jwt');

    r1.flush({ status: 401, detail: 'Expired' }, { status: 401, statusText: 'Unauthorized' });
    r2.flush({ status: 401, detail: 'Expired' }, { status: 401, statusText: 'Unauthorized' });

    const refreshReqs = httpMock.match('http://localhost:8080/api/v1/auth/refresh');
    expect(refreshReqs.length).toBe(1);
    expect(refreshReqs[0].request.withCredentials).toBe(true);
    refreshReqs[0].flush({
      accessToken: 'fresh-jwt',
      user: { id: 'u-1', fullName: 'Owner', email: 'o@t.in', phone: '+919800000001', role: 'OWNER' },
    });

    const retry1 = httpMock.expectOne('http://localhost:8080/api/v1/owner/dashboard');
    const retry2 = httpMock.expectOne('http://localhost:8080/api/v1/owner/payouts');
    expect(retry1.request.headers.get('Authorization')).toBe('Bearer fresh-jwt');
    expect(retry2.request.headers.get('Authorization')).toBe('Bearer fresh-jwt');
    retry1.flush({ ok: 'dash' });
    retry2.flush({ ok: 'payouts' });

    expect(results).toEqual([{ ok: 'dash' }, { ok: 'payouts' }]);
    httpMock.verify();
  });

  it('clears session and redirects when refresh token expires on 401', () => {
    const http = TestBed.inject(HttpClient);
    const httpMock = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(AuthStateService);
    const router = TestBed.inject(Router);
    let navigatedTo = '';
    router.navigateByUrl = ((url: string) => {
      navigatedTo = url;
      return Promise.resolve(true);
    }) as typeof router.navigateByUrl;

    service.setSession({
      accessToken: 'expired-jwt',
      user: { id: 'u-1', fullName: 'Owner', email: 'o@t.in', phone: '+919800000001', role: 'OWNER' },
    });

    let errStatus = 0;
    http.get('http://localhost:8080/api/v1/owner/dashboard').subscribe({
      error: (err: HttpErrorResponse) => {
        errStatus = err.status;
      },
    });
    httpMock
      .expectOne('http://localhost:8080/api/v1/owner/dashboard')
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    httpMock
      .expectOne('http://localhost:8080/api/v1/auth/refresh')
      .flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(errStatus).toBe(401);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.hasSessionHint()).toBe(false);
    expect(navigatedTo).toBe('/login');
    httpMock.verify();
  });

  it('formats local calendar dates without UTC drift and eliminates INR float precision errors', () => {
    const dt = new Date(2027, 9, 5, 0, 5, 0);
    expect(formatLocalDate(dt)).toBe('2027-10-05');
    expect(formatLocalMonth(dt)).toBe('2027-10');
    expect(addDaysLocal('2027-10-30', 3)).toBe('2027-11-02');
    expect(diffDaysLocal('2027-10-10', '2027-10-12')).toBe(2);
    expect(parseLocalDate('2027-02-31')).toBeNull();

    expect(roundInr(12499.999999)).toBe(12500);
    expect(sumInr(0.1, 0.2, 100.3)).toBe(100.6);
    expect(formatInr(125000)).toBe('₹1,25,000');
    expect(formatInr(12499.999999)).toBe('₹12,500');
    expect(formatInr(4284.5)).toBe('₹4,284.50');
    expect(formatInr(-2500)).toBe('-₹2,500');
  });

  it('extracts RFC 7807 ProblemDetail, field errors, and Retry-After cooldown hints', () => {
    const httpErr = new HttpErrorResponse({
      status: 429,
      statusText: 'Too Many Requests',
      headers: new HttpHeaders({ 'Retry-After': '180' }),
      error: {
        status: 429,
        code: 'OTP_RATE_LIMIT_EXCEEDED',
        detail: 'Too many OTP requests.',
        fieldErrors: { phone: 'Wait before retrying' },
      },
    });
    const parsed = parseProblemError(httpErr);
    expect(parsed.code).toBe('OTP_RATE_LIMIT_EXCEEDED');
    expect(parsed.retryAfterSeconds).toBe(180);
    expect(parsed.message).toContain('Retry after 3m.');
    expect(parsed.fieldErrors).toEqual({ phone: 'Wait before retrying' });

    const toast = TestBed.inject(ToastService);
    const id = toast.success('Saved');
    expect(toast.toasts().length).toBe(1);
    toast.dismiss(id);
    expect(toast.toasts().length).toBe(0);
  });

  it('enforces authGuard and roleGuard for unauthenticated, wrong-role, and allowed sessions', () => {
    const auth = TestBed.inject(AuthStateService);
    const router = TestBed.inject(Router);
    let clearedHookCalled = false;
    auth.onSessionCleared(() => {
      clearedHookCalled = true;
    });

    const segments = [new UrlSegment('owner', {}), new UrlSegment('dashboard', {})];
    const unauthResult = TestBed.runInInjectionContext(() => authGuard({ path: 'owner' }, segments));
    expect(router.serializeUrl(unauthResult as ReturnType<Router['createUrlTree']>)).toBe(
      '/login?returnUrl=%2Fowner%2Fdashboard',
    );
    const partnerUnauthResult = TestBed.runInInjectionContext(() =>
      authGuardTo('/partner/login')({ path: 'owner' }, segments),
    );
    expect(router.serializeUrl(partnerUnauthResult as ReturnType<Router['createUrlTree']>)).toBe(
      '/partner/login?returnUrl=%2Fowner%2Fdashboard',
    );
    expect(sanitizeReturnUrl('/partner/login?returnUrl=/owner')).toBeNull();

    auth.setSession({
      accessToken: 'guest-jwt',
      user: { id: 'g-1', fullName: 'Guest', email: null, phone: '+919800000099', role: 'GUEST' },
    });
    const wrongRoleResult = TestBed.runInInjectionContext(() =>
      roleGuard(['OWNER', 'ADMIN'])({ path: 'owner' }, segments),
    );
    expect(router.serializeUrl(wrongRoleResult as ReturnType<Router['createUrlTree']>)).toBe(
      '/unauthorized',
    );

    auth.setSession({
      accessToken: 'owner-jwt',
      user: { id: 'o-1', fullName: 'Owner', email: 'o@t.in', phone: null, role: 'OWNER' },
    });
    const allowedResult = TestBed.runInInjectionContext(() =>
      roleGuard(['OWNER', 'ADMIN'])({ path: 'owner' }, segments),
    );
    expect(allowedResult).toBe(true);

    expect(defaultLandingRouteForRole('ADMIN')).toBe('/admin');
    expect(defaultLandingRouteForRole('OWNER')).toBe('/owner');
    expect(defaultLandingRouteForRole('CARETAKER')).toBe('/ops');
    expect(defaultLandingRouteForRole('GUEST', '/checkout/new?unitId=u1')).toBe('/checkout/new?unitId=u1');
    expect(defaultLandingRouteForRole('GUEST', '/admin/properties')).toBe('/');
    expect(defaultLandingRouteForRole('GUEST', '/\\evil.com')).toBe('/');
    expect(defaultLandingRouteForRole('OWNER', '//evil.com')).toBe('/owner');
    expect(defaultLandingRouteForRole('CARETAKER', '/\tevil')).toBe('/ops');
    expect(defaultLandingRouteForRole('ADMIN', 'https://evil.com/admin')).toBe('/admin');
    expect(defaultLandingRouteForRole('GUEST', '/%2f%2fevil.com')).toBe('/');

    auth.clearSession();
    expect(clearedHookCalled).toBe(true);
  });

  it('extracts structured Uttarakhand mountain metadata with graceful fallbacks', () => {
    const rich = extractMountainMetadata({
      amenities: ['Nanda Devi Snow-Peak View', 'High-Speed Fiber Wi-Fi'],
      policies: {
        altitudeFt: 7200,
        nearestHubDrive: '2h 15m from Kathgodam Railway Station (54 km)',
        roadAccess: 'Paved mountain road; sedan & SUV access',
        heatingType: 'Suspended oak hearth + underfloor heating',
        powerBackup: '10 kVA solar + DG backup',
        networkStrength: '150 Mbps Airtel Fiber',
        regionGroup: 'Kumaon',
      },
    });
    expect(rich.altitudeFormatted).toBe('7,200 ft');
    expect(rich.regionGroup).toBe('Kumaon');
    expect(rich.nearestHubDrive).toContain('Kathgodam');

    const fallback = extractMountainMetadata({
      amenities: ['Power Backup', 'Wood-Burning Fireplace'],
      policies: { mountainAccessNote: 'Private gated drive', heatingNote: 'Firewood supplied' },
    });
    expect(fallback.altitudeFt).toBeNull();
    expect(fallback.roadAccess).toBe('Private gated drive');
    expect(fallback.heatingType).toBe('Firewood supplied');
    expect(fallback.powerBackup).toBe('Power Backup');
  });

  it('never leaks raw Angular Http failure URLs on non-JSON 500/404 responses (ISS-059)', () => {
    const err500 = new HttpErrorResponse({
      status: 500,
      statusText: 'Internal Server Error',
      url: 'http://localhost:4200/api/v1/properties',
      error: '<html>500 Internal Server Error</html>',
    });
    const parsed500 = parseProblemError(err500, 'Unable to load villas right now.');
    expect(parsed500.message).toBe('Unable to load villas right now.');
    expect(parsed500.message).not.toContain('http://localhost');

    const err404Html = new HttpErrorResponse({
      status: 404,
      statusText: 'Not Found',
      url: 'http://localhost:4200/api/v1/properties/missing',
      error: 'Not Found',
    });
    const parsed404 = parseProblemError(err404Html, 'Requested estate could not be found.');
    expect(parsed404.message).toBe('Requested estate could not be found.');
    expect(parsed404.message).not.toContain('Http failure response');
  });

  it('normalizes local backend media URLs to same-origin paths and blocks unsafe schemes (ISS-077)', () => {
    expect(normalizeMediaUrl('http://localhost:8080/media/properties/p1/hero.jpg')).toBe(
      '/media/properties/p1/hero.jpg',
    );
    expect(normalizeMediaUrl('http://127.0.0.1:8080/media/properties/p1/hero.jpg')).toBe(
      '/media/properties/p1/hero.jpg',
    );
    expect(normalizeMediaUrl('/media/properties/p1/hero.jpg')).toBe('/media/properties/p1/hero.jpg');
    expect(normalizeMediaUrl('https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    expect(normalizeMediaUrl('javascript:alert(1)')).toBe('');
    expect(normalizeMediaUrl('//evil.com/x.jpg')).toBe('');
    expect(normalizeMediaUrl(null)).toBe('');
  });

  it('clears session synchronously before logout next() and skips refresh/redirect on post-logout 401s (ISS-089)', () => {
    const http = TestBed.inject(HttpClient);
    const httpMock = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(AuthStateService);
    const router = TestBed.inject(Router);
    let authenticatedInNext = true;

    service.setSession({
      accessToken: 'active-jwt',
      user: { id: 'g-1', fullName: 'Guest', email: null, phone: '+919800000099', role: 'GUEST' },
    });

    let inflightErrStatus = 0;
    http.get('http://localhost:8080/api/v1/bookings/HS-TEST1/status').subscribe({
      error: (err: HttpErrorResponse) => {
        inflightErrStatus = err.status;
      },
    });
    const inflightReq = httpMock.expectOne('http://localhost:8080/api/v1/bookings/HS-TEST1/status');

    service.logout().subscribe({
      next: () => {
        authenticatedInNext = service.isAuthenticated();
      },
    });
    const logoutReq = httpMock.expectOne('http://localhost:8080/api/v1/auth/logout');
    logoutReq.flush(null, { status: 204, statusText: 'No Content' });
    expect(authenticatedInNext).toBe(false);

    inflightReq.flush({ status: 401, detail: 'Expired' }, { status: 401, statusText: 'Unauthorized' });
    httpMock.expectNone('http://localhost:8080/api/v1/auth/refresh');
    expect(inflightErrStatus).toBe(401);
    expect(router.url).not.toContain('/login');
    expect(formatStayDateLabel('2027-01-14')).toBe('14 Jan 2027');
    expect(formatStayDateLabel('')).toBe('Add date');
    httpMock.verify();
  });

  it('loads StorefrontConfigService once, normalizes WhatsApp digits, and falls back cleanly on error', () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const cfg = TestBed.inject(StorefrontConfigService);

    expect(cfg.onlinePaymentsEnabled()).toBe(true);
    expect(cfg.conciergeWhatsappNumber()).toBe('919800000000');

    cfg.loadConfig().subscribe();
    cfg.loadConfig().subscribe();
    const req = httpMock.expectOne('http://localhost:8080/api/v1/public/config');
    req.flush({ onlinePaymentsEnabled: false, conciergeWhatsappNumber: '+91 99112-23344' });

    expect(cfg.onlinePaymentsEnabled()).toBe(false);
    expect(cfg.conciergeWhatsappNumber()).toBe('919911223344');
    expect(cfg.buildWhatsappUrl('Hello Villa')).toBe('https://wa.me/919911223344?text=Hello%20Villa');
    httpMock.verify();
  });
});
