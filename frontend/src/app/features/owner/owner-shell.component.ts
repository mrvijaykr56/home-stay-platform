import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStateService } from '@homestay/shared-models';

@Component({
  selector: 'app-owner-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatButtonModule],
  template: `
    <div class="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      <header class="sticky top-0 z-30 border-b border-[#E7E0D6] bg-[#1F3A32] px-4 py-3.5 text-[#FAF8F5] shadow-sm sm:px-6">
        <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F2ECE4]/80">
              Haven &amp; Hearth
            </p>
            <span class="font-display text-xl font-semibold text-white sm:text-2xl">
              Homeowner Portal
            </span>
          </div>
          <nav class="flex flex-wrap items-center gap-1.5 text-xs font-medium sm:gap-2">
            <a
              routerLink="/owner/dashboard"
              routerLinkActive="bg-white/20 text-white"
              class="rounded-full px-3.5 py-1.5 text-[#FAF8F5]/90 transition hover:bg-white/10"
            >
              Dashboard
            </a>
            <a
              routerLink="/owner/calendar"
              routerLinkActive="bg-white/20 text-white"
              class="rounded-full px-3.5 py-1.5 text-[#FAF8F5]/90 transition hover:bg-white/10"
            >
              Calendar &amp; Blocks
            </a>
            <a
              routerLink="/owner/payouts"
              routerLinkActive="bg-white/20 text-white"
              class="rounded-full px-3.5 py-1.5 text-[#FAF8F5]/90 transition hover:bg-white/10"
            >
              Payout Statements
            </a>
            <a
              routerLink="/"
              class="rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-[#FAF8F5] transition hover:bg-white/20"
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
      next: () => void this.router.navigate(['/login']),
      error: () => {
        this.auth.clearSession();
        void this.router.navigate(['/login']);
      },
    });
  }
}
