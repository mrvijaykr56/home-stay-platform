import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthStateService, defaultLandingRouteForRole } from '@homestay/shared-models';

@Component({
  selector: 'app-unauthorized-page',
  imports: [RouterLink],
  template: `
    <div class="min-h-screen bg-stone-50 text-stone-900" data-testid="unauthorized-page">
      <header class="border-b border-stone-200 bg-white">
        <div class="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <a routerLink="/" class="font-serif text-xl font-semibold tracking-tight text-stone-900">
            Haven &amp; Hearth
          </a>
        </div>
      </header>

      <main class="flex min-h-[calc(100vh-4.5rem)] items-center justify-center p-4">
        <div class="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
          <p class="text-xs font-semibold uppercase tracking-widest text-red-700">403 Forbidden</p>
          <h1 class="mt-2 font-serif text-2xl font-semibold text-stone-900">Access Restricted</h1>
          <p class="mt-2 text-sm text-stone-600">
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
                  class="w-full rounded-xl bg-amber-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-900"
                >
                  Go to My Portal
                </button>
              }
            }
            <a
              routerLink="/"
              data-testid="unauthorized-home-btn"
              class="w-full rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-800 hover:bg-stone-100"
            >
              Return to Storefront
            </a>
            <button
              type="button"
              (click)="switchAccount()"
              data-testid="unauthorized-logout-btn"
              class="w-full rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stone-800"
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
    this.auth.logout().subscribe({
      next: () => void this.router.navigate(['/login']),
      error: () => {
        this.auth.clearSession();
        void this.router.navigate(['/login']);
      },
    });
  }
}
