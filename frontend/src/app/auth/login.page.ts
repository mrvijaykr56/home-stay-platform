import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AuthStateService,
  defaultLandingRouteForRole,
  parseProblemError,
} from '@homestay/shared-models';

type AuthMode = 'otp' | 'password';

@Component({
  selector: 'app-login-page',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="min-h-screen bg-stone-50 text-stone-900">
      <header class="border-b border-stone-200 bg-white">
        <div class="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <a routerLink="/" class="font-serif text-xl font-semibold tracking-tight text-stone-900">
            Haven &amp; Hearth
          </a>
          <a routerLink="/" class="text-sm font-medium text-stone-600 hover:text-stone-900">
            Explore Stays
          </a>
        </div>
      </header>

      <main class="flex min-h-[calc(100vh-4.5rem)] items-center justify-center p-4">
        <div class="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <p class="text-xs font-semibold uppercase tracking-widest text-amber-800">Account Sign In</p>
          <h1 class="mt-1 font-serif text-2xl font-semibold text-stone-900">Sign In to Haven &amp; Hearth</h1>
          <p class="mt-1 text-xs text-stone-600">
            Guests and Caretakers sign in via Mobile OTP. Homeowners and Super Admins use email &amp; password.
          </p>

          @if (auth.user(); as currentUser) {
            <div class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900" data-testid="already-signed-in-banner">
              <p>
                Signed in as <strong>{{ currentUser.fullName }}</strong> ({{ currentUser.role }}).
              </p>
              <div class="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  (click)="continueToWorkspace()"
                  data-testid="login-continue-workspace-btn"
                  class="rounded-lg bg-emerald-800 px-3 py-1.5 font-semibold text-white hover:bg-emerald-900"
                >
                  Open Workspace
                </button>
                <button
                  type="button"
                  (click)="signOutCurrent()"
                  data-testid="login-switch-account-btn"
                  class="rounded-lg border border-emerald-300 px-3 py-1.5 font-semibold text-emerald-900 hover:bg-emerald-100"
                >
                  Sign Out
                </button>
              </div>
            </div>
          }

          <div class="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 text-xs font-semibold">
            <button
              type="button"
              (click)="switchMode('otp')"
              data-testid="login-tab-otp"
              class="rounded-lg py-2 transition"
              [class.bg-white]="mode() === 'otp'"
              [class.text-stone-900]="mode() === 'otp'"
              [class.shadow-xs]="mode() === 'otp'"
              [class.text-stone-600]="mode() !== 'otp'"
            >
              Mobile OTP
            </button>
            <button
              type="button"
              (click)="switchMode('password')"
              data-testid="login-tab-password"
              class="rounded-lg py-2 transition"
              [class.bg-white]="mode() === 'password'"
              [class.text-stone-900]="mode() === 'password'"
              [class.shadow-xs]="mode() === 'password'"
              [class.text-stone-600]="mode() !== 'password'"
            >
              Email &amp; Password
            </button>
          </div>

          @if (errorMsg()) {
            <div class="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert" data-testid="login-error">
              {{ errorMsg() }}
            </div>
          }

          @if (mode() === 'otp') {
            <form (ngSubmit)="otpSent() ? verifyOtp() : sendOtp()" class="mt-5 flex flex-col gap-4">
              <div>
                <label for="login-phone" class="block text-xs font-semibold uppercase text-stone-500">
                  Mobile Number
                </label>
                <input
                  id="login-phone"
                  type="tel"
                  name="phone"
                  [(ngModel)]="phone"
                  placeholder="+919876543210"
                  required
                  data-testid="login-phone-input"
                  class="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-amber-800"
                />
              </div>
              @if (otpSent()) {
                <div>
                  <label for="login-otp" class="block text-xs font-semibold uppercase text-stone-500">
                    6-Digit OTP
                  </label>
                  <input
                    id="login-otp"
                    type="text"
                    name="otp"
                    [(ngModel)]="otp"
                    required
                    data-testid="login-otp-input"
                    class="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-amber-800"
                  />
                </div>
              }
              <button
                type="submit"
                [disabled]="submitting()"
                data-testid="login-otp-submit"
                class="w-full rounded-xl bg-amber-800 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-900 disabled:opacity-50"
              >
                {{ submitting() ? 'Please wait...' : otpSent() ? 'Verify OTP' : 'Send OTP' }}
              </button>
            </form>
          } @else {
            <form (ngSubmit)="submitPassword()" class="mt-5 flex flex-col gap-4">
              <div>
                <label for="login-email" class="block text-xs font-semibold uppercase text-stone-500">
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  name="email"
                  [(ngModel)]="email"
                  required
                  data-testid="login-email-input"
                  class="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                />
              </div>
              <div>
                <label for="login-password" class="block text-xs font-semibold uppercase text-stone-500">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  name="password"
                  [(ngModel)]="password"
                  required
                  data-testid="login-password-input"
                  class="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
                />
              </div>
              <button
                type="submit"
                [disabled]="submitting()"
                data-testid="login-password-submit"
                class="w-full rounded-xl bg-stone-900 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-50"
              >
                {{ submitting() ? 'Signing in...' : 'Sign In' }}
              </button>
            </form>
          }
        </div>
      </main>
    </div>
  `,
})
export class LoginPageComponent implements OnInit {
  readonly auth = inject(AuthStateService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly returnUrl = input<string | undefined>(undefined);
  readonly mode = signal<AuthMode>('otp');
  readonly otpSent = signal(false);
  readonly submitting = signal(false);
  readonly errorMsg = signal<string | null>(null);

  email = '';
  password = '';
  phone = '';
  otp = '';

  ngOnInit(): void {
    const target = this.resolvedReturnUrl();
    if (target && (target.startsWith('/admin') || target.startsWith('/owner'))) {
      this.mode.set('password');
    }
  }

  switchMode(next: AuthMode): void {
    this.mode.set(next);
    this.errorMsg.set(null);
  }

  sendOtp(): void {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.errorMsg.set(null);
    this.auth.sendOtp(this.phone).subscribe({
      next: () => {
        this.submitting.set(false);
        this.otpSent.set(true);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(parseProblemError(err, 'Failed to send OTP').message);
      },
    });
  }

  verifyOtp(): void {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.errorMsg.set(null);
    this.auth.verifyOtp({ phone: this.phone, otp: this.otp }).subscribe({
      next: (res) => {
        this.submitting.set(false);
        const dest = defaultLandingRouteForRole(res.user.role, this.resolvedReturnUrl());
        void this.router.navigateByUrl(dest);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(parseProblemError(err, 'Invalid OTP').message);
      },
    });
  }

  submitPassword(): void {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.errorMsg.set(null);
    this.auth.loginWithPassword({ email: this.email, password: this.password }).subscribe({
      next: (res) => {
        this.submitting.set(false);
        const dest = defaultLandingRouteForRole(res.user.role, this.resolvedReturnUrl());
        void this.router.navigateByUrl(dest);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(parseProblemError(err, 'Invalid email or password').message);
      },
    });
  }

  continueToWorkspace(): void {
    const u = this.auth.user();
    if (!u) return;
    void this.router.navigateByUrl(defaultLandingRouteForRole(u.role, this.resolvedReturnUrl()));
  }

  signOutCurrent(): void {
    this.auth.logout().subscribe({
      next: () => {
        this.errorMsg.set(null);
      },
      error: () => {
        this.auth.clearSession();
      },
    });
  }

  private resolvedReturnUrl(): string | null {
    return this.returnUrl() ?? this.route.snapshot.queryParamMap.get('returnUrl');
  }
}
