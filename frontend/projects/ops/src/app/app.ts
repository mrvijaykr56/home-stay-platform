import { isPlatformBrowser } from '@angular/common';
import { Component, OnDestroy, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastHostComponent } from '@homestay/shared-models';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastHostComponent],
  template: `
    <div class="min-h-screen bg-slate-50">
      <header class="border-b border-slate-200 bg-slate-900 px-4 py-3 text-white sm:px-6">
        <span class="text-base font-semibold sm:text-lg">Homestay Caretaker Ops</span>
      </header>
      @if (offline()) {
        <div class="bg-amber-100 px-4 py-2 text-center text-xs font-medium text-amber-900" data-testid="ops-offline-banner">
          Offline mode active — cached roster displayed; uploads queued for sync.
        </div>
      }
      <router-outlet />
      <lib-toast-host />
    </div>
  `,
})
export class App implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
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
}
