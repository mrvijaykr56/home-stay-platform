import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthStateService } from '@homestay/shared-models';

@Component({
  selector: 'app-owner-nav',
  imports: [RouterLink, RouterLinkActive, MatButtonModule],
  template: `
    <header class="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
      <nav class="flex flex-wrap gap-2 text-sm font-medium">
        <a
          routerLink="/dashboard"
          routerLinkActive="bg-stone-900 text-white"
          class="rounded-lg px-3 py-1.5 text-stone-700 hover:bg-stone-200"
        >
          Dashboard
        </a>
        <a
          routerLink="/calendar"
          routerLinkActive="bg-stone-900 text-white"
          class="rounded-lg px-3 py-1.5 text-stone-700 hover:bg-stone-200"
        >
          Calendar &amp; Blocks
        </a>
        <a
          routerLink="/payouts"
          routerLinkActive="bg-stone-900 text-white"
          class="rounded-lg px-3 py-1.5 text-stone-700 hover:bg-stone-200"
        >
          Payout Statements
        </a>
      </nav>
      <button mat-stroked-button type="button" (click)="logout()" data-testid="owner-logout-btn">
        Sign Out
      </button>
    </header>
  `,
})
export class OwnerNavComponent {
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
