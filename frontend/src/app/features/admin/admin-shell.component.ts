import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStateService } from '@homestay/shared-models';

@Component({
  selector: 'app-admin-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      <header class="sticky top-0 z-30 border-b border-[#E7E0D6] bg-[#1F3A32] px-4 py-3.5 text-[#FAF8F5] shadow-sm sm:px-6">
        <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F2ECE4]/80">
              Haven &amp; Hearth
            </p>
            <span class="font-display text-xl font-semibold text-white sm:text-2xl">
              Super Admin Console
            </span>
          </div>
          <nav class="flex flex-wrap items-center gap-1.5 text-xs font-medium sm:gap-2">
            <a
              routerLink="/admin/properties"
              routerLinkActive="bg-white/20 text-white"
              class="rounded-full px-3.5 py-1.5 text-[#FAF8F5]/90 transition hover:bg-white/10"
            >
              Properties &amp; Catalog
            </a>
            <a
              routerLink="/admin/pricing"
              routerLinkActive="bg-white/20 text-white"
              class="rounded-full px-3.5 py-1.5 text-[#FAF8F5]/90 transition hover:bg-white/10"
            >
              Pricing &amp; Tax Rules
            </a>
            <a
              routerLink="/admin/bookings"
              routerLinkActive="bg-white/20 text-white"
              class="rounded-full px-3.5 py-1.5 text-[#FAF8F5]/90 transition hover:bg-white/10"
            >
              Bookings &amp; WhatsApp
            </a>
            <a
              routerLink="/admin/finance"
              routerLinkActive="bg-white/20 text-white"
              class="rounded-full px-3.5 py-1.5 text-[#FAF8F5]/90 transition hover:bg-white/10"
            >
              Finance &amp; GSTR-8
            </a>
            <a
              routerLink="/"
              class="rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-[#FAF8F5] transition hover:bg-white/20"
            >
              Storefront
            </a>
            <button
              type="button"
              (click)="signOut()"
              data-testid="admin-logout-btn"
              class="rounded-full border border-white/30 px-3.5 py-1.5 text-[#FAF8F5] transition hover:bg-white/10"
            >
              Sign Out
            </button>
          </nav>
        </div>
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
