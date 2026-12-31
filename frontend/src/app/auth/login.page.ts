import { Component, inject, input, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthResponse, AuthStateService, defaultLandingRouteForRole } from '@homestay/shared-models';
import { OtpLoginFormComponent } from './otp-login-form.component';

@Component({
  selector: 'app-login-page',
  imports: [RouterLink, OtpLoginFormComponent],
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
        <div class="w-full max-w-md rounded-2xl border border-[#E7E0D6] bg-white p-6 shadow-luxury sm:p-8">
          <p class="eyebrow-luxury text-[#9A4E2A]">Guest Access</p>
          <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917]">Welcome to Haven &amp; Hearth</h1>
          <p class="mt-1.5 text-xs leading-relaxed text-[#57534E]">
            Sign in with your mobile number to view upcoming reservations, download GST invoices, or complete pre-arrival check-in.
          </p>

          @if (auth.user(); as currentUser) {
            <div class="mt-5 rounded-xl border border-[#166534]/25 bg-emerald-50/70 p-3.5 text-xs text-[#166534]" data-testid="already-signed-in-banner">
              <p>
                Signed in as <strong>{{ currentUser.fullName }}</strong>.
              </p>
              <div class="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  (click)="continueSession()"
                  data-testid="login-continue-workspace-btn"
                  class="rounded-full bg-[#1F3A32] px-4 py-1.5 font-semibold text-[#FAF8F5] transition hover:bg-[#162B25]"
                >
                  Continue to Haven &amp; Hearth
                </button>
                <button
                  type="button"
                  (click)="signOutCurrent()"
                  data-testid="login-switch-account-btn"
                  class="rounded-full border border-[#166534]/30 bg-white px-4 py-1.5 font-semibold text-[#166534] transition hover:bg-[#FAF8F5]"
                >
                  Use Another Account
                </button>
              </div>
            </div>
          }

          <div class="mt-6">
            <app-otp-login-form
              (authenticated)="onAuthenticated($event)"
            />
          </div>
        </div>
      </main>
    </div>
  `,
})
export class LoginPageComponent {
  readonly auth = inject(AuthStateService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly returnUrl = input<string | undefined>(undefined);
  readonly signingOut = signal(false);

  onAuthenticated(res: AuthResponse): void {
    const dest = defaultLandingRouteForRole(res.user.role, this.resolvedReturnUrl());
    void this.router.navigateByUrl(dest);
  }

  continueSession(): void {
    const u = this.auth.user();
    if (!u) return;
    void this.router.navigateByUrl(defaultLandingRouteForRole(u.role, this.resolvedReturnUrl()));
  }

  signOutCurrent(): void {
    if (this.signingOut()) return;
    this.signingOut.set(true);
    this.auth.logout().subscribe({
      next: () => this.signingOut.set(false),
      error: () => {
        this.signingOut.set(false);
        this.auth.clearSession();
      },
    });
  }

  private resolvedReturnUrl(): string | null {
    return this.returnUrl() ?? this.route.snapshot.queryParamMap.get('returnUrl');
  }
}
