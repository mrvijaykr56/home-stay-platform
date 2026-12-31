import { isPlatformBrowser } from '@angular/common';
import { Component, OnDestroy, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { AuthStateService } from '@homestay/shared-models';
import { OpsOfflineQueueService } from './ops-offline-queue.service';

@Component({
  selector: 'app-ops-shell',
  imports: [RouterOutlet, RouterLink, MatButtonModule],
  template: `
    <div class="min-h-screen bg-slate-50">
      <header class="border-b border-slate-200 bg-slate-900 px-4 py-3 text-white sm:px-6">
        <div class="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2">
          <a routerLink="/ops/today" class="text-base font-semibold text-white sm:text-lg">
            Homestay Caretaker Ops
          </a>
          <div class="flex items-center gap-2 text-xs">
            <a routerLink="/" class="rounded px-2.5 py-1 text-slate-200 hover:bg-white/10">
              Storefront
            </a>
            <button
              mat-stroked-button
              type="button"
              (click)="logout()"
              data-testid="ops-logout-btn"
              class="!border-white/30 !text-white"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>
      @if (offline()) {
        <div
          class="bg-amber-100 px-4 py-2 text-center text-xs font-medium text-amber-900"
          data-testid="ops-offline-banner"
        >
          Offline mode active — cached roster displayed; uploads queued for sync.
        </div>
      }
      <main>
        <router-outlet />
      </main>
    </div>
  `,
})
export class OpsShellComponent implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly auth = inject(AuthStateService);
  private readonly router = inject(Router);
  private readonly offlineQueue = inject(OpsOfflineQueueService);

  readonly offline = signal(false);

  private readonly onOffline = () => this.offline.set(true);
  private readonly onOnline = () => this.offline.set(false);

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.offline.set(!navigator.onLine);
      window.addEventListener('offline', this.onOffline);
      window.addEventListener('online', this.onOnline);
    }
  }

  ngOnDestroy(): void {
    if (isPlatformBrowser(this.platformId)) {
      window.removeEventListener('offline', this.onOffline);
      window.removeEventListener('online', this.onOnline);
    }
  }

  logout(): void {
    this.offlineQueue.clearAllLocalData();
    this.auth.logout().subscribe({
      next: () => void this.router.navigate(['/login']),
      error: () => {
        this.auth.clearSession();
        void this.router.navigate(['/login']);
      },
    });
  }
}
