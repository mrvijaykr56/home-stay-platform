import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStateService } from '@homestay/shared-models';

@Component({
  selector: 'app-admin-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="min-h-screen bg-slate-50">
      <header class="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-4 py-3 text-white sm:px-6">
        <span class="text-base font-semibold sm:text-lg">Homestay Platform — Super Admin Console</span>
        <nav class="flex flex-wrap items-center gap-2 text-xs font-medium">
          <a
            routerLink="/admin/properties"
            routerLinkActive="bg-white/20"
            class="rounded px-3 py-1.5 text-white hover:bg-white/10"
          >
            Properties &amp; Catalog
          </a>
          <a
            routerLink="/admin/pricing"
            routerLinkActive="bg-white/20"
            class="rounded px-3 py-1.5 text-white hover:bg-white/10"
          >
            Pricing &amp; Tax Rules
          </a>
          <a
            routerLink="/admin/bookings"
            routerLinkActive="bg-white/20"
            class="rounded px-3 py-1.5 text-white hover:bg-white/10"
          >
            Bookings &amp; WhatsApp
          </a>
          <a
            routerLink="/admin/finance"
            routerLinkActive="bg-white/20"
            class="rounded px-3 py-1.5 text-white hover:bg-white/10"
          >
            Finance &amp; GSTR-8
          </a>
          <a
            routerLink="/"
            class="rounded px-3 py-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            Storefront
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
      </header>
      <main>
        <router-outlet />
      </main>
    </div>
  `,
})
export class AdminShellComponent {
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
