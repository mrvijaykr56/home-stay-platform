import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, HttpHeaders, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { API_BASE_URL_TOKEN, AUTH_LOGIN_ROUTE, AuthStateService, authInterceptor } from './auth.service';
import {
  addDaysLocal,
  diffDaysLocal,
  formatInr,
  formatLocalDate,
  formatLocalMonth,
  parseLocalDate,
  roundInr,
  sumInr,
} from './formatters';
import { AuthResponse } from './models';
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
});
