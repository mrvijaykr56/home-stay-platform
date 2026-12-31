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
    <div class="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      <header class="border-b border-[#E7E0D6] bg-white/95 backdrop-blur-md">
        <div class="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <a routerLink="/" class="font-display text-2xl font-semibold tracking-tight text-[#1C1917]">
            Haven &amp; Hearth
          </a>
          <a routerLink="/" class="rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-4 py-1.5 text-xs font-semibold text-[#1F3A32] transition hover:border-[#1F3A32]">
            Explore Stays →
          </a>
        </div>
      </header>

      <main class="flex min-h-[calc(100vh-4.5rem)] items-center justify-center p-4">
        <div class="w-full max-w-md rounded-2xl border border-[#E7E0D6] bg-white p-6 shadow-luxury sm:p-7">
          <p class="eyebrow-luxury text-[#9A4E2A]">Account Sign In</p>
          <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917]">Sign In to Haven &amp; Hearth</h1>
          <p class="mt-1 text-xs leading-relaxed text-[#57534E]">
            Guests and Caretakers sign in via Mobile OTP. Homeowners and Super Admins use email &amp; password.
          </p>

          @if (auth.user(); as currentUser) {
            <div class="mt-4 rounded-xl border border-[#166534]/25 bg-emerald-50/70 p-3.5 text-xs text-[#166534]" data-testid="already-signed-in-banner">
              <p>
                Signed in as <strong>{{ currentUser.fullName }}</strong> ({{ currentUser.role }}).
              </p>
              <div class="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  (click)="continueToWorkspace()"
                  data-testid="login-continue-workspace-btn"
                  class="rounded-full bg-[#1F3A32] px-4 py-1.5 font-semibold text-[#FAF8F5] transition hover:bg-[#162B25]"
                >
                  Open Workspace
                </button>
                <button
                  type="button"
                  (click)="signOutCurrent()"
                  data-testid="login-switch-account-btn"
                  class="rounded-full border border-[#166534]/30 bg-white px-4 py-1.5 font-semibold text-[#166534] transition hover:bg-[#FAF8F5]"
                >
                  Sign Out
                </button>
              </div>
            </div>
          }

          <div class="mt-5 grid grid-cols-2 gap-1 rounded-full border border-[#E7E0D6] bg-[#FAF8F5] p-1 text-xs font-semibold">
            <button
              type="button"
              (click)="switchMode('otp')"
              data-testid="login-tab-otp"
              class="rounded-full py-2 transition"
              [class.bg-[#1F3A32]]="mode() === 'otp'"
              [class.text-[#FAF8F5]]="mode() === 'otp'"
              [class.text-[#57534E]]="mode() !== 'otp'"
            >
              Mobile OTP
            </button>
            <button
              type="button"
              (click)="switchMode('password')"
              data-testid="login-tab-password"
              class="rounded-full py-2 transition"
              [class.bg-[#1F3A32]]="mode() === 'password'"
              [class.text-[#FAF8F5]]="mode() === 'password'"
              [class.text-[#57534E]]="mode() !== 'password'"
            >
              Email &amp; Password
            </button>
          </div>

          @if (errorMsg()) {
            <div class="mt-4 rounded-xl border border-[#B91C1C]/30 bg-red-50/80 p-3 text-sm text-[#B91C1C]" role="alert" data-testid="login-error">
              {{ errorMsg() }}
            </div>
          }

          @if (mode() === 'otp') {
            <form (ngSubmit)="otpSent() ? verifyOtp() : sendOtp()" class="mt-5 flex flex-col gap-4">
              <div>
                <label for="login-phone" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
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
                  class="luxury-input tabular-nums mt-1.5 w-full px-3.5 py-2.5 text-sm"
                />
              </div>
              @if (otpSent()) {
                <div>
                  <label for="login-otp" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
                    6-Digit OTP
                  </label>
                  <input
                    id="login-otp"
                    type="text"
                    name="otp"
                    [(ngModel)]="otp"
                    required
                    data-testid="login-otp-input"
                    class="luxury-input tabular-nums mt-1.5 w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
              }
              <button
                type="submit"
                [disabled]="submitting()"
                data-testid="login-otp-submit"
                class="w-full rounded-full bg-[#1F3A32] py-3 text-sm font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] disabled:opacity-50"
              >
                {{ submitting() ? 'Please wait...' : otpSent() ? 'Verify OTP' : 'Send OTP' }}
              </button>
            </form>
          } @else {
            <form (ngSubmit)="submitPassword()" class="mt-5 flex flex-col gap-4">
              <div>
                <label for="login-email" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
                  Email Address
                </label>
                <input
                  id="login-email"
                  type="email"
                  name="email"
                  [(ngModel)]="email"
                  required
                  data-testid="login-email-input"
                  class="luxury-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label for="login-password" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  name="password"
                  [(ngModel)]="password"
                  required
                  data-testid="login-password-input"
                  class="luxury-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                [disabled]="submitting()"
                data-testid="login-password-submit"
                class="w-full rounded-full bg-[#1F3A32] py-3 text-sm font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] disabled:opacity-50"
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
