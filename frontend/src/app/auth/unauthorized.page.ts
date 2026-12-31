import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthStateService, defaultLandingRouteForRole } from '@homestay/shared-models';

@Component({
  selector: 'app-unauthorized-page',
  imports: [RouterLink],
  template: `
    <div class="min-h-screen bg-[#FAF8F5] text-[#1C1917]" data-testid="unauthorized-page">
      <header class="border-b border-[#E7E0D6] bg-white/95 backdrop-blur-md">
        <div class="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <a routerLink="/" class="font-display text-2xl font-semibold tracking-tight text-[#1C1917]">
            Haven &amp; Hearth
          </a>
        </div>
      </header>

      <main class="flex min-h-[calc(100vh-4.5rem)] items-center justify-center p-4">
        <div class="w-full max-w-md rounded-2xl border border-[#E7E0D6] bg-white p-8 text-center shadow-luxury">
          <p class="eyebrow-luxury text-[#B91C1C]">403 Forbidden</p>
          <h1 class="mt-2 font-display text-3xl font-semibold text-[#1C1917]">Access Restricted</h1>
          <p class="mt-2 text-sm text-[#57534E]">
            @if (auth.user(); as u) {
              Your current account ({{ u.role }}) does not have permission to view this portal.
            } @else {
              You do not have permission to view this portal.
            }
          </p>

          <div class="mt-6 flex flex-col gap-2.5">
            @if (auth.user(); as u) {
              @if (u.role !== 'GUEST') {
                <button
                  type="button"
                  (click)="goToOwnPortal()"
                  data-testid="unauthorized-portal-btn"
                  class="w-full rounded-full bg-[#1F3A32] px-4 py-2.5 text-sm font-semibold text-[#FAF8F5] transition hover:bg-[#162B25]"
                >
                  Go to My Portal
                </button>
              }
            }
            <a
              routerLink="/"
              data-testid="unauthorized-home-btn"
              class="w-full rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-4 py-2.5 text-sm font-semibold text-[#1C1917] transition hover:border-[#1F3A32]"
            >
              Return to Storefront
            </a>
            <button
              type="button"
              (click)="switchAccount()"
              data-testid="unauthorized-logout-btn"
              class="w-full rounded-full border border-[#1C1917]/20 bg-white px-4 py-2.5 text-sm font-semibold text-[#1C1917] transition hover:bg-[#F2ECE4]"
            >
              Sign Out &amp; Switch Account
            </button>
          </div>
        </div>
      </main>
    </div>
  `,
})
export class UnauthorizedPageComponent {
  readonly auth = inject(AuthStateService);
  private readonly router = inject(Router);

  goToOwnPortal(): void {
    const u = this.auth.user();
    if (!u) return;
    void this.router.navigateByUrl(defaultLandingRouteForRole(u.role));
  }

  switchAccount(): void {
    const role = this.auth.user()?.role;
    const nextLoginRoute = role && role !== 'GUEST' ? '/partner/login' : '/login';
    this.auth.logout().subscribe({
      next: () => void this.router.navigate([nextLoginRoute]),
      error: () => {
        this.auth.clearSession();
        void this.router.navigate([nextLoginRoute]);
      },
    });
  }
}
