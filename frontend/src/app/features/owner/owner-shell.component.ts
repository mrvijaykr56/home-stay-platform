import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthStateService } from '@homestay/shared-models';

@Component({
  selector: 'app-owner-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatButtonModule],
  template: `
    <div class="min-h-screen bg-stone-50">
      <header class="border-b border-stone-200 bg-stone-900 px-4 py-3 text-white sm:px-6">
        <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <span class="text-base font-semibold sm:text-lg">Homestay Platform — Homeowner Portal</span>
          <nav class="flex flex-wrap items-center gap-2 text-xs font-medium">
            <a
              routerLink="/owner/dashboard"
              routerLinkActive="bg-white/20"
              class="rounded-lg px-3 py-1.5 text-white hover:bg-white/10"
            >
              Dashboard
            </a>
            <a
              routerLink="/owner/calendar"
              routerLinkActive="bg-white/20"
              class="rounded-lg px-3 py-1.5 text-white hover:bg-white/10"
            >
              Calendar &amp; Blocks
            </a>
            <a
              routerLink="/owner/payouts"
              routerLinkActive="bg-white/20"
              class="rounded-lg px-3 py-1.5 text-white hover:bg-white/10"
            >
              Payout Statements
            </a>
            <a
              routerLink="/"
              class="rounded-lg px-3 py-1.5 text-stone-200 hover:bg-white/10 hover:text-white"
            >
              Storefront
            </a>
            <button
              mat-stroked-button
              type="button"
              (click)="logout()"
              data-testid="owner-logout-btn"
              class="!border-white/30 !text-white"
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
