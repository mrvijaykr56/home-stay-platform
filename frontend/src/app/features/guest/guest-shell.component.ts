import { isPlatformBrowser } from '@angular/common';
import {
  Component,
  DestroyRef,
  OnInit,
  PLATFORM_ID,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { AuthStateService, ToastService, defaultLandingRouteForRole, parseProblemError } from '@homestay/shared-models';
import { filter } from 'rxjs';
import { GuestShortlistStoreService } from './guest-shortlist-store.service';
import { WebVitalsTelemetryService } from './web-vitals-telemetry.service';

const CONCIERGE_WA_URL =
  'https://wa.me/919800000000?text=Hi%20Haven%20%26%20Hearth%20Concierge%2C%20I%27d%20like%20help%20planning%20an%20Uttarakhand%20villa%20stay.';

const FOOTER_DESTINATIONS: ReadonlyArray<{ slug: string; label: string }> = [
  { slug: 'mukteshwar', label: 'Mukteshwar' },
  { slug: 'nainital', label: 'Nainital & Bhimtal' },
  { slug: 'almora', label: 'Almora' },
  { slug: 'mussoorie', label: 'Mussoorie' },
  { slug: 'kanatal', label: 'Kanatal' },
  { slug: 'rishikesh', label: 'Rishikesh' },
  { slug: 'jim-corbett', label: 'Jim Corbett' },
];

@Component({
  selector: 'app-guest-shell',
  imports: [RouterOutlet, RouterLink],
  template: `
    <div class="flex min-h-screen flex-col overflow-x-hidden bg-[#FAF8F5] text-[#1C1917]">
      <header
        class="z-40 w-full transition-colors duration-150"
        [class.fixed]="isHomeRoute()"
        [class.inset-x-0]="isHomeRoute()"
        [class.sticky]="!isHomeRoute()"
        [class.top-0]="true"
        [class.pt-3]="isHomeRoute() && !scrolled()"
        [class.px-3]="isHomeRoute() && !scrolled()"
        [class.sm:px-6]="isHomeRoute() && !scrolled()"
        [class.bg-[#FAF8F5]/90]="!isHomeRoute() || scrolled()"
        [class.backdrop-blur-md]="!isHomeRoute() || scrolled()"
        [class.border-b]="!isHomeRoute() || scrolled()"
        [class.border-[#E7E0D6]]="!isHomeRoute() || scrolled()"
      >
        <div
          class="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 text-[#1C1917] sm:px-6"
          [class.rounded-full]="isHomeRoute() && !scrolled()"
          [class.border]="isHomeRoute() && !scrolled()"
          [class.border-[#E7E0D6]]="isHomeRoute() && !scrolled()"
          [class.bg-[#FAF8F5]/90]="isHomeRoute() && !scrolled()"
          [class.backdrop-blur-md]="isHomeRoute() && !scrolled()"
          [class.shadow-luxury]="isHomeRoute() && !scrolled()"
        >
          <a routerLink="/" class="flex shrink-0 items-center gap-2 font-display text-xl font-semibold tracking-tight text-[#1C1917] sm:text-2xl">
            <span>Haven &amp; Hearth</span>
          </a>

          <nav class="flex items-center gap-2 text-xs font-medium text-[#1C1917] sm:gap-5 sm:text-sm" aria-label="Primary navigation">
            <a routerLink="/stays/all" class="hidden transition hover:text-[#1F3A32] md:inline">Destinations</a>
            <a routerLink="/" fragment="collections" class="hidden transition hover:text-[#1F3A32] md:inline">Collections</a>
            <a routerLink="/" fragment="experience" class="hidden transition hover:text-[#1F3A32] lg:inline">The Experience</a>
            <a
              routerLink="/partner/login"
              [queryParams]="{ returnUrl: '/owner/dashboard' }"
              class="hidden transition hover:text-[#1F3A32] lg:inline"
            >
              List Your Home
            </a>

            <a
              [href]="conciergeUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="hidden items-center gap-1.5 rounded-full bg-[#1F3A32] px-3.5 py-1.5 text-xs font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] sm:inline-flex"
            >
              WhatsApp Concierge
            </a>

            @if (shortlistStore.savedCount() > 0) {
              <button
                type="button"
                (click)="openSharedShortlist()"
                [disabled]="creatingShortlist()"
                data-testid="guest-shortlist-create-btn"
                class="inline-flex items-center gap-1.5 rounded-full border border-[#9A4E2A]/40 bg-[#F2ECE4] px-3 py-1.5 text-xs font-semibold text-[#9A4E2A] transition hover:bg-[#9A4E2A] hover:text-white disabled:opacity-50"
              >
                <span>Shortlist ({{ shortlistStore.savedCount() }})</span>
                <span class="hidden sm:inline">· Share</span>
              </button>
            }

            @if (auth.user(); as user) {
              @if (user.role !== 'GUEST') {
                <a
                  [routerLink]="portalRoute(user.role)"
                  data-testid="guest-portal-link"
                  class="rounded-full bg-[#1C1917] px-3.5 py-1.5 text-xs font-semibold text-[#FAF8F5] transition hover:opacity-90"
                >
                  Portal
                </a>
              }
              <button
                type="button"
                (click)="signOut()"
                data-testid="guest-logout-btn"
                class="rounded-full border border-[#E7E0D6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:bg-[#F2ECE4]"
              >
                Sign Out
              </button>
            } @else {
              <a
                routerLink="/login"
                data-testid="guest-login-link"
                class="inline-flex items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:border-[#1F3A32] hover:bg-[#F2ECE4]"
              >
                <svg class="h-3.5 w-3.5 text-[#57534E]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
                </svg>
                <span>Sign In</span>
              </a>
            }
          </nav>
        </div>
      </header>

      <main class="flex-1">
        @if (isOffline()) {
          <div
            class="border-b border-[#B45309]/30 bg-[#FEF3C7] px-4 py-2 text-center text-xs font-medium text-[#B45309]"
            role="status"
            data-testid="offline-banner"
          >
            You appear to be offline in a low-connectivity hill zone — cached stays and itinerary details remain viewable.
          </div>
        }
        <router-outlet />
      </main>

      <footer class="border-t border-[#E7E0D6] bg-[#1F3A32] text-[#FAF8F5]">
        <div class="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div class="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div class="lg:col-span-2">
              <p class="font-display text-2xl font-semibold tracking-tight text-[#FAF8F5]">
                Haven &amp; Hearth
              </p>
              <p class="mt-2 max-w-md text-xs leading-relaxed text-[#FAF8F5]/75">
                Handpicked private mountain estates and managed homestays across Uttarakhand &amp; India. Direct-booking transparency, on-site caretakers, and vetted mountain readiness.
              </p>
              <div class="mt-4 flex flex-wrap gap-2 text-[11px] text-[#F2ECE4]/85">
                <span class="rounded-full border border-white/20 px-2.5 py-1">Zero Hidden OTA Markup</span>
                <span class="rounded-full border border-white/20 px-2.5 py-1">Verified Power &amp; Wi-Fi</span>
              </div>
              <a
                [href]="conciergeUrl"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="guest-footer-whatsapp"
                class="mt-5 inline-flex items-center gap-2 rounded-full border border-[#FAF8F5]/30 bg-white/10 px-4 py-2 text-xs font-semibold text-[#FAF8F5] transition hover:bg-white/20"
              >
                Chat with Villa Concierge
              </a>
            </div>

            <div>
              <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#F2ECE4]/70">
                Uttarakhand Destinations
              </p>
              <ul class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#FAF8F5]/85 sm:grid-cols-1">
                @for (dest of footerDestinations; track dest.slug) {
                  <li><a [routerLink]="['/stays', dest.slug]" class="hover:underline">{{ dest.label }}</a></li>
                }
              </ul>
            </div>

            <div>
              <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#F2ECE4]/70">
                Hosting &amp; Support
              </p>
              <ul class="mt-3 space-y-2 text-xs text-[#FAF8F5]/85">
                <li><a routerLink="/partner/login" [queryParams]="{ returnUrl: '/owner/dashboard' }" class="hover:underline">List Your Home (Homeowners)</a></li>
                <li><a routerLink="/partner/login" class="hover:underline">Partner &amp; Estate Portal</a></li>
                <li><a routerLink="/stays/all" class="hover:underline">Explore All Estates</a></li>
                <li class="pt-1 text-[#F2ECE4]/70">Concierge: +91 98000 00000</li>
                <li class="text-[#F2ECE4]/70">Daily 08:00 – 22:00 IST</li>
              </ul>
            </div>
          </div>

          <div class="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-6 text-[11px] text-[#FAF8F5]/65">
            <span>© 2026 Haven &amp; Hearth Hospitality Pvt. Ltd. · Transparent Indian GST Invoicing</span>
            <span>Direct Villa Concierge · Verified On-Site Caretakers</span>
          </div>
        </div>
      </footer>
    </div>
  `,
})
export class GuestShellComponent implements OnInit {
  readonly auth = inject(AuthStateService);
  readonly shortlistStore = inject(GuestShortlistStoreService);
  readonly conciergeUrl = CONCIERGE_WA_URL;
  readonly footerDestinations = FOOTER_DESTINATIONS;
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  private readonly telemetry = inject(WebVitalsTelemetryService);

  readonly currentUrl = signal(this.router.url || '/');
  readonly scrolled = signal(false);
  readonly isOffline = signal(false);
  readonly creatingShortlist = signal(false);

  readonly isHomeRoute = computed(() => {
    const clean = this.currentUrl().split('?')[0].split('#')[0];
    return clean === '/' || clean === '';
  });

  private readonly onScroll = () => {
    if (isPlatformBrowser(this.platformId)) {
      this.scrolled.set(window.scrollY > 40);
    }
  };

  ngOnInit(): void {
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((e) => {
        this.currentUrl.set(e.urlAfterRedirects);
      });

    if (isPlatformBrowser(this.platformId)) {
      this.onScroll();
      this.telemetry.startObservers();
      this.isOffline.set(typeof navigator !== 'undefined' && navigator.onLine === false);
      const onOnline = () => this.isOffline.set(false);
      const onOffline = () => this.isOffline.set(true);
      window.addEventListener('scroll', this.onScroll, { passive: true });
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      this.destroyRef.onDestroy(() => {
        window.removeEventListener('scroll', this.onScroll);
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
      });
    }
  }

  openSharedShortlist(): void {
    const ids = this.shortlistStore.savedIds();
    if (ids.length === 0 || this.creatingShortlist()) return;
    this.creatingShortlist.set(true);
    this.shortlistStore
      .createShortlist({
        title: 'Uttarakhand Group Shortlist',
        adults: 4,
        children: 0,
        propertyIds: ids,
      })
      .subscribe({
        next: (created) => {
          this.creatingShortlist.set(false);
          this.toast.success('Shareable group shortlist ready!');
          void this.router.navigate(['/shortlist', created.shareToken]);
        },
        error: (err) => {
          this.creatingShortlist.set(false);
          this.toast.error(parseProblemError(err, 'Unable to create shareable shortlist right now.').message);
        },
      });
  }

  portalRoute(role: 'GUEST' | 'OWNER' | 'CARETAKER' | 'ADMIN'): string {
    return defaultLandingRouteForRole(role);
  }

  signOut(): void {
    this.auth.logout().subscribe({
      next: () => void this.router.navigateByUrl('/'),
      error: () => {
        this.auth.clearSession();
        void this.router.navigateByUrl('/');
      },
    });
  }
}
