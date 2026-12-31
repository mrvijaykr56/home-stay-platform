import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStateService } from '@homestay/shared-models';

@Component({
  selector: 'app-owner-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatButtonModule],
  template: `
    <div class="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      <header class="sticky top-0 z-30 border-b border-[#162B25] bg-[#1F3A32]/95 px-4 py-3.5 text-[#FAF8F5] shadow-sm backdrop-blur-md sm:px-6">
        <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div>
              <p class="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F2ECE4]/75">
                Haven &amp; Hearth
              </p>
              <span class="font-display text-xl font-semibold text-white sm:text-2xl">
                Homeowner Portal
              </span>
            </div>
            <span class="hidden rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#F2ECE4] sm:inline-flex">
              Owner
            </span>
          </div>
          <nav class="flex flex-wrap items-center gap-1.5 text-xs font-medium sm:gap-2">
            <a
              routerLink="/owner/dashboard"
              routerLinkActive="bg-[#FAF8F5] !text-[#1F3A32] font-semibold shadow-xs"
              class="rounded-full px-3.5 py-1.5 text-[#FAF8F5]/90 transition hover:bg-white/12"
            >
              Dashboard
            </a>
            <a
              routerLink="/owner/calendar"
              routerLinkActive="bg-[#FAF8F5] !text-[#1F3A32] font-semibold shadow-xs"
              class="rounded-full px-3.5 py-1.5 text-[#FAF8F5]/90 transition hover:bg-white/12"
            >
              Calendar &amp; Blocks
            </a>
            <a
              routerLink="/owner/payouts"
              routerLinkActive="bg-[#FAF8F5] !text-[#1F3A32] font-semibold shadow-xs"
              class="rounded-full px-3.5 py-1.5 text-[#FAF8F5]/90 transition hover:bg-white/12"
            >
              Payout Statements
            </a>
            <a
              routerLink="/"
              class="rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-[#FAF8F5] transition hover:bg-white/20"
            >
              Storefront
            </a>
            <button
              mat-stroked-button
              type="button"
              (click)="logout()"
              data-testid="owner-logout-btn"
              class="!rounded-full !border-white/30 !text-[#FAF8F5]"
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
export class OwnerShellComponent {
  private readonly auth = inject(AuthStateService);
  private readonly router = inject(Router);

  logout(): void {
    this.auth.logout().subscribe({
      next: () => void this.router.navigate(['/partner/login']),
      error: () => {
        this.auth.clearSession();
        void this.router.navigate(['/partner/login']);
      },
    });
  }
}
