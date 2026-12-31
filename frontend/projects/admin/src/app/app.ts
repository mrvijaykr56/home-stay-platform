import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStateService, ToastHostComponent } from '@homestay/shared-models';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastHostComponent],
  template: `
    <div class="min-h-screen bg-slate-50">
      <header class="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-4 py-3 text-white sm:px-6">
        <span class="text-base font-semibold sm:text-lg">Homestay Platform — Super Admin Console</span>
        @if (auth.isAuthenticated()) {
          <nav class="flex flex-wrap items-center gap-2 text-xs font-medium">
            <a routerLink="/onboarding" routerLinkActive="bg-white/20" class="rounded px-3 py-1.5 text-white hover:bg-white/10">
              Catalog &amp; Onboarding
            </a>
            <a routerLink="/bookings" routerLinkActive="bg-white/20" class="rounded px-3 py-1.5 text-white hover:bg-white/10">
              Bookings &amp; WhatsApp
            </a>
            <a routerLink="/finance" routerLinkActive="bg-white/20" class="rounded px-3 py-1.5 text-white hover:bg-white/10">
              Finance &amp; GSTR-8
            </a>
            <button
              type="button"
              (click)="signOut()"
              data-testid="admin-logout-btn"
              class="rounded border border-white/30 px-3 py-1.5 text-white hover:bg-white/10"
            >
              Sign Out
            </button>
          </nav>
        }
      </header>
      <router-outlet />
      <lib-toast-host />
    </div>
  `,
})
export class App {
  readonly auth = inject(AuthStateService);
  private readonly router = inject(Router);

  signOut(): void {
    this.auth.logout().subscribe({
      next: () => void this.router.navigateByUrl('/login'),
      error: () => {
        this.auth.clearSession();
        void this.router.navigateByUrl('/login');
      },
    });
  }
}
