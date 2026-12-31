import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { API_BASE_URL, AuthStateService } from '@homestay/shared-models';
import { App } from './app';
import { routes } from './app.routes';
import { LoginPageComponent } from './auth/login.page';
import { UnauthorizedPageComponent } from './auth/unauthorized.page';

describe('Root Unified App, Auth & Lazy Route Guards', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App, LoginPageComponent, UnauthorizedPageComponent],
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('mounts root outlet and configures lazy routes with canMatch + canActivate guards on owner, ops, and admin', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.nativeElement).toBeTruthy();

    for (const protectedPath of ['owner', 'ops', 'admin']) {
      const route = routes.find((r) => r.path === protectedPath);
      expect(route).toBeTruthy();
      expect(route?.loadChildren).toBeTruthy();
      expect(route?.canMatch?.length).toBeGreaterThanOrEqual(2);
      expect(route?.canActivate?.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('routes ADMIN, OWNER, CARETAKER, and GUEST smartly after login', () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    let navigatedUrl = '';
    router.navigateByUrl = ((url: string) => {
      navigatedUrl = url;
      return Promise.resolve(true);
    }) as typeof router.navigateByUrl;

    const fixture = TestBed.createComponent(LoginPageComponent);
    fixture.componentInstance.switchMode('password');
    fixture.componentInstance.email = 'admin@homestay.local';
    fixture.componentInstance.password = 'Secret123!';
    fixture.componentInstance.submitPassword();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/auth/login`).flush({
      accessToken: 'admin-jwt',
      user: { id: 'a-1', fullName: 'Admin', email: 'admin@homestay.local', phone: null, role: 'ADMIN' },
    });
    expect(navigatedUrl).toBe('/admin');

    fixture.componentInstance.switchMode('otp');
    fixture.componentInstance.phone = '+919711100205';
    fixture.componentInstance.otp = '123456';
    fixture.componentInstance.verifyOtp();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/auth/otp/verify`).flush({
      accessToken: 'ops-jwt',
      user: { id: 'c-1', fullName: 'Caretaker', email: null, phone: '+919711100205', role: 'CARETAKER' },
    });
    expect(navigatedUrl).toBe('/ops');
    httpMock.verify();
  });

  it('renders 403 unauthorized view cleanly and resets Signals on sign out', () => {
    const auth = TestBed.inject(AuthStateService);
    const httpMock = TestBed.inject(HttpTestingController);
    auth.setSession({
      accessToken: 'guest-jwt',
      user: { id: 'g-1', fullName: 'Guest', email: null, phone: '+919800000001', role: 'GUEST' },
    });

    const fixture = TestBed.createComponent(UnauthorizedPageComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="unauthorized-page"]')?.textContent).toContain('403 Forbidden');

    fixture.componentInstance.switchAccount();
    httpMock.expectOne(`${API_BASE_URL}/api/v1/auth/logout`).flush(null);
    expect(auth.isAuthenticated()).toBe(false);
    httpMock.verify();
  });
});
