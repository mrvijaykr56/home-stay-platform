import { isPlatformBrowser } from '@angular/common';
import {
  HttpClient,
  HttpContextToken,
  HttpErrorResponse,
  HttpInterceptorFn,
} from '@angular/common/http';
import { InjectionToken, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import {
  Observable,
  catchError,
  finalize,
  firstValueFrom,
  map,
  of,
  shareReplay,
  switchMap,
  tap,
  throwError,
} from 'rxjs';
import {
  AuthResponse,
  OtpSendResponse,
  OtpVerifyRequest,
  PasswordLoginRequest,
  UserRole,
  UserSummaryDto,
} from './models';

export const API_BASE_URL = 'http://localhost:8080';
const SESSION_HINT_KEY = 'homestay_session_active';

export const API_BASE_URL_TOKEN = new InjectionToken<string>('API_BASE_URL_TOKEN', {
  providedIn: 'root',
  factory: () => {
    const g = globalThis as { __HOMESTAY_API_BASE_URL__?: string };
    return g.__HOMESTAY_API_BASE_URL__ || API_BASE_URL;
  },
});

export const AUTH_LOGIN_ROUTE = new InjectionToken<string | null>('AUTH_LOGIN_ROUTE', {
  providedIn: 'root',
  factory: () => null,
});

export const AUTH_REFRESH_RETRIED = new HttpContextToken<boolean>(() => false);

@Injectable({ providedIn: 'root' })
export class AuthStateService {
  private readonly http = inject(HttpClient);
  private readonly platformId = inject(PLATFORM_ID);
  readonly apiBaseUrl = inject(API_BASE_URL_TOKEN);

  private readonly _accessToken = signal<string | null>(null);
  private readonly _user = signal<UserSummaryDto | null>(null);
  private refreshInFlight$: Observable<AuthResponse> | null = null;

  readonly accessToken = this._accessToken.asReadonly();
  readonly user = this._user.asReadonly();
  readonly isAuthenticated = computed(() => this._accessToken() !== null && this._user() !== null);
  readonly isBrowser = isPlatformBrowser(this.platformId);

  hasSessionHint(): boolean {
    if (!this.isBrowser) {
      return false;
    }
    try {
      return localStorage.getItem(SESSION_HINT_KEY) === '1';
    } catch {
      return false;
    }
  }

  sendOtp(phone: string) {
    return this.http.post<OtpSendResponse>(`${this.apiBaseUrl}/api/v1/auth/otp/send`, { phone });
  }

  verifyOtp(payload: OtpVerifyRequest) {
    return this.http
      .post<AuthResponse>(`${this.apiBaseUrl}/api/v1/auth/otp/verify`, payload, { withCredentials: true })
      .pipe(tap((res) => this.setSession(res)));
  }

  loginWithPassword(payload: PasswordLoginRequest) {
    return this.http
      .post<AuthResponse>(`${this.apiBaseUrl}/api/v1/auth/login`, payload, { withCredentials: true })
      .pipe(tap((res) => this.setSession(res)));
  }

  refresh() {
    return this.http
      .post<AuthResponse>(`${this.apiBaseUrl}/api/v1/auth/refresh`, {}, { withCredentials: true })
      .pipe(tap((res) => this.setSession(res)));
  }

  ensureRefreshed(): Observable<AuthResponse> {
    if (!this.refreshInFlight$) {
      this.refreshInFlight$ = this.refresh().pipe(
        catchError((err) => {
          this.clearSession();
          return throwError(() => err);
        }),
        finalize(() => {
          this.refreshInFlight$ = null;
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.refreshInFlight$;
  }

  restoreSessionOnBoot(): Promise<AuthResponse | null> {
    if (!this.isBrowser || !this.hasSessionHint()) {
      return Promise.resolve(null);
    }
    return firstValueFrom(this.ensureRefreshed().pipe(catchError(() => of(null))));
  }

  logout() {
    return this.http
      .post<void>(`${this.apiBaseUrl}/api/v1/auth/logout`, {}, { withCredentials: true })
      .pipe(finalize(() => this.clearSession()));
  }

  setSession(res: AuthResponse): void {
    this._accessToken.set(res.accessToken);
    this._user.set(res.user);
    this.writeSessionHint(true);
  }

  clearSession(): void {
    this._accessToken.set(null);
    this._user.set(null);
    this.writeSessionHint(false);
  }

  private writeSessionHint(active: boolean): void {
    if (!this.isBrowser) {
      return;
    }
    try {
      if (active) {
        localStorage.setItem(SESSION_HINT_KEY, '1');
      } else {
        localStorage.removeItem(SESSION_HINT_KEY);
      }
    } catch {
      // Ignore storage quota or sandbox restrictions
    }
  }
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthStateService);
  const router = inject(Router);
  const loginRoute = inject(AUTH_LOGIN_ROUTE);
  const token = auth.accessToken();
  const isApiUrl = req.url.startsWith(`${auth.apiBaseUrl}/api/`) || req.url.startsWith('/api/');
  const skipRefresh =
    req.url.includes('/api/v1/auth/login') ||
    req.url.includes('/api/v1/auth/otp/') ||
    req.url.includes('/api/v1/auth/refresh') ||
    req.url.includes('/api/v1/auth/logout');

  const authReq =
    token && isApiUrl
      ? req.clone({
          setHeaders: {
            Authorization: `Bearer ${token}`,
          },
        })
      : req;

  return next(authReq).pipe(
    catchError((err: unknown) => {
      if (
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        auth.isBrowser &&
        isApiUrl &&
        !skipRefresh &&
        !authReq.context.get(AUTH_REFRESH_RETRIED)
      ) {
        return auth.ensureRefreshed().pipe(
          switchMap((refreshed) =>
            next(
              authReq.clone({
                setHeaders: { Authorization: `Bearer ${refreshed.accessToken}` },
                context: authReq.context.set(AUTH_REFRESH_RETRIED, true),
              }),
            ),
          ),
          catchError((refreshErr) => {
            if (loginRoute && !router.url.startsWith(loginRoute)) {
              void router.navigateByUrl(loginRoute);
            }
            return throwError(() => refreshErr);
          }),
        );
      }
      return throwError(() => err);
    }),
  );
};

export function roleGuard(allowedRoles: UserRole[], loginRoute = '/login'): CanActivateFn {
  return () => {
    const auth = inject(AuthStateService);
    const router = inject(Router);
    if (!auth.isBrowser) {
      return false;
    }
    const existing = auth.user();
    if (existing && auth.isAuthenticated()) {
      return allowedRoles.includes(existing.role) ? true : router.createUrlTree([loginRoute]);
    }
    if (!auth.hasSessionHint()) {
      return router.createUrlTree([loginRoute]);
    }
    return auth.ensureRefreshed().pipe(
      map((res) => (allowedRoles.includes(res.user.role) ? true : router.createUrlTree([loginRoute]))),
      catchError(() => of(router.createUrlTree([loginRoute]))),
    );
  };
}
