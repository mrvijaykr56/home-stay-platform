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
    <div class="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      <header class="sticky top-0 z-30 border-b border-[#162B25] bg-[#1F3A32]/95 px-4 py-3.5 text-[#FAF8F5] shadow-sm backdrop-blur-md sm:px-6">
        <div class="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2.5">
            <div>
              <p class="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F2ECE4]/75">
                Haven &amp; Hearth
              </p>
              <a routerLink="/ops/today" class="font-display text-xl font-semibold text-white sm:text-2xl">
                Homestay Caretaker Ops
              </a>
            </div>
            <span class="hidden rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#F2ECE4] sm:inline-flex">
              Field PWA
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-xs font-medium">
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
              data-testid="ops-logout-btn"
              class="!rounded-full !border-white/30 !text-[#FAF8F5]"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>
      @if (offline()) {
        <div
          class="border-b border-[#B45309]/25 bg-[#FEF3C7] px-4 py-2 text-center text-xs font-semibold text-[#B45309]"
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
      next: () => void this.router.navigate(['/partner/login']),
      error: () => {
        this.auth.clearSession();
        void this.router.navigate(['/partner/login']);
      },
    });
  }
}
