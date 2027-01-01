import { isPlatformBrowser } from '@angular/common';
import {
  HttpClient,
  HttpContextToken,
  HttpErrorResponse,
  HttpInterceptorFn,
} from '@angular/common/http';
import { InjectionToken, Injectable, PLATFORM_ID, computed, inject, signal, untracked } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  CanMatchFn,
  GuardResult,
  Route,
  Router,
  RouterStateSnapshot,
  UrlSegment,
} from '@angular/router';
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

export const API_BASE_URL = '';
const SESSION_HINT_KEY = 'homestay_session_active';

export const API_BASE_URL_TOKEN = new InjectionToken<string>('API_BASE_URL_TOKEN', {
  providedIn: 'root',
  factory: () => {
    const g = globalThis as { __HOMESTAY_API_BASE_URL__?: string };
    return g.__HOMESTAY_API_BASE_URL__ ?? API_BASE_URL;
  },
});

export const AUTH_LOGIN_ROUTE = new InjectionToken<string | null>('AUTH_LOGIN_ROUTE', {
  providedIn: 'root',
  factory: () => '/login',
});

export const AUTH_REFRESH_RETRIED = new HttpContextToken<boolean>(() => false);

@Injectable({ providedIn: 'root' })
export class AuthStateService {
  private readonly http = inject(HttpClient);
  private readonly platformId = inject(PLATFORM_ID);
  readonly apiBaseUrl = inject(API_BASE_URL_TOKEN);

  private readonly _accessToken = signal<string | null>(null);
  private readonly _user = signal<UserSummaryDto | null>(null);
  private readonly sessionClearListeners = new Set<() => void>();
  private refreshInFlight$: Observable<AuthResponse> | null = null;

  readonly accessToken = this._accessToken.asReadonly();
  readonly user = this._user.asReadonly();
  readonly isAuthenticated = computed(() => this._accessToken() !== null && this._user() !== null);
  readonly isBrowser = isPlatformBrowser(this.platformId);

  onSessionCleared(listener: () => void): () => void {
    this.sessionClearListeners.add(listener);
    return () => this.sessionClearListeners.delete(listener);
  }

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
      .pipe(
        tap(() => this.clearSession()),
        finalize(() => {
          if (this._accessToken() || this._user() || this.hasSessionHint()) {
            this.clearSession();
          }
        }),
      );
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
    for (const listener of this.sessionClearListeners) {
      try {
        listener();
      } catch {
        // Ignore cleanup hook errors
      }
    }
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
  const token = untracked(() => auth.accessToken());
  const sentWithToken = Boolean(token);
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
      const sessionClearedAfterSend =
        sentWithToken && !untracked(() => auth.accessToken()) && !auth.hasSessionHint();
      if (
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        auth.isBrowser &&
        isApiUrl &&
        !skipRefresh &&
        !sessionClearedAfterSend &&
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
            const effectiveLoginRoute =
              router.url.startsWith('/owner') ||
              router.url.startsWith('/ops') ||
              router.url.startsWith('/admin') ||
              router.url.startsWith('/partner')
                ? PARTNER_LOGIN_ROUTE
                : loginRoute;
            if (effectiveLoginRoute && !router.url.startsWith(effectiveLoginRoute)) {
              const target =
                router.url && router.url !== '/' && !router.url.startsWith('/unauthorized')
                  ? `${effectiveLoginRoute}?returnUrl=${encodeURIComponent(router.url)}`
                  : effectiveLoginRoute;
              void router.navigateByUrl(target);
            }
            return throwError(() => refreshErr);
          }),
        );
      }
      return throwError(() => err);
    }),
  );
};

function resolveAttemptedUrl(
  router: Router,
  target: UrlSegment[] | RouterStateSnapshot,
): string {
  if (!Array.isArray(target)) {
    return target.url || '/';
  }
  const navUrl = router.currentNavigation()?.extractedUrl?.toString();
  if (navUrl) {
    return navUrl;
  }
  const path = target.map((s) => s.path).filter(Boolean).join('/');
  return path ? `/${path}` : '/';
}

function loginRedirectTree(router: Router, loginRoute: string, returnUrl: string) {
  return returnUrl && returnUrl !== '/' && !returnUrl.startsWith(loginRoute)
    ? router.createUrlTree([loginRoute], { queryParams: { returnUrl } })
    : router.createUrlTree([loginRoute]);
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

const PARTNER_LOGIN_ROUTE = '/partner/login';

export function sanitizeReturnUrl(returnUrl?: string | null): string | null {
  if (!returnUrl) {
    return null;
  }
  const trimmed = returnUrl.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed.startsWith('/login') ||
    trimmed.startsWith('/partner/login') ||
    trimmed.includes('\\') ||
    hasControlChar(trimmed) ||
    /^\/(%2f|%5c)/i.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

export function defaultLandingRouteForRole(role: UserRole, returnUrl?: string | null): string {
  const safeReturnUrl = sanitizeReturnUrl(returnUrl);
  if (safeReturnUrl) {
    if (role === 'GUEST' && (safeReturnUrl.startsWith('/owner') || safeReturnUrl.startsWith('/ops') || safeReturnUrl.startsWith('/admin'))) {
      return '/';
    }
    if (role === 'OWNER' && (safeReturnUrl.startsWith('/ops') || safeReturnUrl.startsWith('/admin'))) {
      return '/owner';
    }
    if (role === 'CARETAKER' && (safeReturnUrl.startsWith('/owner') || safeReturnUrl.startsWith('/admin'))) {
      return '/ops';
    }
    return safeReturnUrl;
  }
  switch (role) {
    case 'ADMIN':
      return '/admin';
    case 'OWNER':
      return '/owner';
    case 'CARETAKER':
      return '/ops';
    default:
      return '/';
  }
}

export function authGuardTo(loginRoute = '/login'): CanMatchFn & CanActivateFn {
  return (
    _route: Route | ActivatedRouteSnapshot,
    target: UrlSegment[] | RouterStateSnapshot,
  ): GuardResult | Observable<GuardResult> => {
    const auth = inject(AuthStateService);
    const router = inject(Router);
    if (!auth.isBrowser) {
      return false;
    }
    const attemptedUrl = resolveAttemptedUrl(router, target);
    if (auth.isAuthenticated()) {
      return true;
    }
    if (!auth.hasSessionHint()) {
      return loginRedirectTree(router, loginRoute, attemptedUrl);
    }
    return auth.ensureRefreshed().pipe(
      map(() => true),
      catchError(() => of(loginRedirectTree(router, loginRoute, attemptedUrl))),
    );
  };
}

export const authGuard: CanMatchFn & CanActivateFn = authGuardTo('/login');

export function roleGuard(
  allowedRoles: UserRole[],
  loginRoute = '/login',
  unauthorizedRoute = '/unauthorized',
): CanMatchFn & CanActivateFn {
  return (
    _route: Route | ActivatedRouteSnapshot,
    target: UrlSegment[] | RouterStateSnapshot,
  ): GuardResult | Observable<GuardResult> => {
    const auth = inject(AuthStateService);
    const router = inject(Router);
    if (!auth.isBrowser) {
      return false;
    }
    const attemptedUrl = resolveAttemptedUrl(router, target);
    const existing = auth.user();
    if (existing && auth.isAuthenticated()) {
      return allowedRoles.includes(existing.role)
        ? true
        : router.createUrlTree([unauthorizedRoute]);
    }
    if (!auth.hasSessionHint()) {
      return loginRedirectTree(router, loginRoute, attemptedUrl);
    }
    return auth.ensureRefreshed().pipe(
      map((res) =>
        allowedRoles.includes(res.user.role) ? true : router.createUrlTree([unauthorizedRoute]),
      ),
      catchError(() => of(loginRedirectTree(router, loginRoute, attemptedUrl))),
    );
  };
}
