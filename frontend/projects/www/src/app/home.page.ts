import { NgOptimizedImage } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  AuthStateService,
  InrCurrencyPipe,
  PageResponse,
  PublicPropertyDto,
  parseProblemError,
} from '@homestay/shared-models';
import { SeoJsonLdService } from './seo-jsonld.service';

@Component({
  selector: 'app-home-page',
  imports: [FormsModule, RouterLink, NgOptimizedImage, InrCurrencyPipe],
  template: `
    <section class="relative overflow-hidden bg-stone-900 text-stone-50">
      <div class="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
        <p class="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">
          Curated Private Villas &amp; Managed Homestays
        </p>
        <h1 class="mt-3 max-w-2xl font-serif text-3xl font-semibold tracking-tight sm:text-5xl">
          Unhurried group getaways across India's finest private estates
        </h1>
        <p class="mt-4 max-w-xl text-sm text-stone-300 sm:text-base">
          Handpicked 3–8 bedroom villas for family celebrations, milestone weekends, and off-sites with verified caretakers and home-style dining.
        </p>

        <form
          (ngSubmit)="onSearch()"
          class="mt-8 grid gap-3 rounded-2xl bg-white p-3.5 text-stone-900 shadow-xl sm:grid-cols-2 lg:grid-cols-6"
        >
          <div class="lg:col-span-2">
            <label for="home-city" class="block text-[11px] font-semibold uppercase tracking-wider text-stone-500">Destination</label>
            <input
              id="home-city"
              type="text"
              [(ngModel)]="city"
              name="city"
              placeholder="e.g. Nainital, Mussoorie, Rishikesh"
              data-testid="search-city-input"
              class="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>
          <div>
            <label for="home-checkin" class="block text-[11px] font-semibold uppercase tracking-wider text-stone-500">Check-in</label>
            <input
              id="home-checkin"
              type="date"
              [(ngModel)]="checkIn"
              name="checkIn"
              data-testid="search-checkin-input"
              class="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>
          <div>
            <label for="home-checkout" class="block text-[11px] font-semibold uppercase tracking-wider text-stone-500">Check-out</label>
            <input
              id="home-checkout"
              type="date"
              [(ngModel)]="checkOut"
              name="checkOut"
              data-testid="search-checkout-input"
              class="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>
          <div>
            <label for="home-adults" class="block text-[11px] font-semibold uppercase tracking-wider text-stone-500">Guests</label>
            <div class="mt-1 flex gap-1.5">
              <input
                id="home-adults"
                type="number"
                min="1"
                max="20"
                [(ngModel)]="adults"
                name="adults"
                aria-label="Adults"
                data-testid="search-adults-input"
                class="w-1/2 rounded-xl border border-stone-200 px-2.5 py-2 text-sm outline-none focus:border-amber-700"
              />
              <input
                type="number"
                min="0"
                max="10"
                [(ngModel)]="children"
                name="children"
                aria-label="Children"
                data-testid="search-children-input"
                class="w-1/2 rounded-xl border border-stone-200 px-2.5 py-2 text-sm outline-none focus:border-amber-700"
              />
            </div>
          </div>
          <div class="flex items-end">
            <button
              type="submit"
              data-testid="search-submit-btn"
              class="w-full rounded-xl bg-amber-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-900"
            >
              Explore Villas
            </button>
          </div>
        </form>

        <div class="mt-4 flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            (click)="pool = !pool"
            [class.bg-amber-300]="pool"
            [class.text-stone-950]="pool"
            [class.bg-white/10]="!pool"
            [class.text-stone-100]="!pool"
            class="rounded-full px-3.5 py-1.5 font-medium transition hover:bg-white/20"
          >
            Private Pool
          </button>
          <button
            type="button"
            (click)="petFriendly = !petFriendly"
            [class.bg-amber-300]="petFriendly"
            [class.text-stone-950]="petFriendly"
            [class.bg-white/10]="!petFriendly"
            [class.text-stone-100]="!petFriendly"
            class="rounded-full px-3.5 py-1.5 font-medium transition hover:bg-white/20"
          >
            Pet-Friendly
          </button>
          <button
            type="button"
            (click)="lawn = !lawn"
            [class.bg-amber-300]="lawn"
            [class.text-stone-950]="lawn"
            [class.bg-white/10]="!lawn"
            [class.text-stone-100]="!lawn"
            class="rounded-full px-3.5 py-1.5 font-medium transition hover:bg-white/20"
          >
            Private Lawn
          </button>
          <button
            type="button"
            (click)="wifi = !wifi"
            [class.bg-amber-300]="wifi"
            [class.text-stone-950]="wifi"
            [class.bg-white/10]="!wifi"
            [class.text-stone-100]="!wifi"
            class="rounded-full px-3.5 py-1.5 font-medium transition hover:bg-white/20"
          >
            Workation Wi-Fi
          </button>
        </div>
      </div>
    </section>

    <section class="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
      <h2 class="font-serif text-xl font-semibold text-stone-900">Popular Destinations</h2>
      <div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        @for (dest of curatedDestinations; track dest.slug) {
          <a
            [routerLink]="['/stays', dest.slug]"
            class="rounded-2xl border border-stone-200 bg-white p-4 transition hover:border-amber-700 hover:shadow-sm"
          >
            <p class="font-serif text-base font-semibold text-stone-900">{{ dest.name }}</p>
            <p class="mt-0.5 text-xs text-stone-500">{{ dest.tagline }}</p>
          </a>
        }
      </div>
    </section>

    <section class="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 class="font-serif text-2xl font-semibold text-stone-900">Featured Estates</h2>
          <p class="text-sm text-stone-600">Standardized hospitality, transparent GST billing, and on-ground caretakers.</p>
        </div>
        <a
          [href]="conciergeUrl()"
          target="_blank"
          rel="noopener"
          data-testid="whatsapp-concierge-btn"
          class="inline-flex items-center rounded-full border border-emerald-700 px-4 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-50"
        >
          Chat on WhatsApp
        </a>
      </div>

      @if (loading()) {
        <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (item of [1, 2, 3]; track item) {
            <div class="h-64 animate-pulse rounded-2xl bg-stone-200"></div>
          }
        </div>
      } @else if (loadError()) {
        <div class="mt-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-center" role="alert">
          <p class="text-sm font-medium text-red-900">{{ loadError() }}</p>
          <button
            type="button"
            (click)="loadFeatured()"
            class="mt-3 rounded-xl bg-amber-800 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-900"
          >
            Retry
          </button>
        </div>
      } @else if (properties().length === 0) {
        <div class="mt-8 rounded-2xl border border-stone-200 bg-white p-8 text-center">
          <p class="text-base font-medium text-stone-800">No published villas found yet.</p>
          <p class="mt-1 text-sm text-stone-500">Onboard and publish properties from the Super Admin Console to showcase them here.</p>
        </div>
      } @else {
        <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (prop of properties(); track prop.id) {
            <a
              [routerLink]="['/villa', prop.slug]"
              class="group overflow-hidden rounded-2xl border border-stone-200 bg-white transition hover:shadow-lg"
            >
              <div class="relative flex h-44 items-center justify-center bg-stone-100 text-xs uppercase tracking-widest text-stone-400">
                @if (prop.heroImageUrl) {
                  <img
                    [ngSrc]="prop.heroImageUrl"
                    [alt]="prop.name"
                    fill
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    loading="lazy"
                    class="object-cover transition duration-300 group-hover:scale-[1.02]"
                  />
                } @else {
                  <span>{{ prop.city }}, {{ prop.state }}</span>
                }
              </div>
              <div class="p-5">
                <div class="flex items-start justify-between gap-2">
                  <h3 class="font-serif text-lg font-semibold text-stone-900 group-hover:text-amber-800">{{ prop.name }}</h3>
                  @if (prop.startingNightlyPrice) {
                    <span class="shrink-0 text-xs font-semibold text-amber-900">
                      From {{ prop.startingNightlyPrice | inr }}
                    </span>
                  }
                </div>
                <p class="mt-1 text-xs text-stone-500">
                  {{ prop.city }}, {{ prop.state }} · {{ prop.bedroomCount }} rooms · Up to {{ prop.maxGuests }} guests
                </p>
                <div class="mt-3 flex flex-wrap gap-1.5">
                  @for (tag of prop.amenities.slice(0, 3); track tag) {
                    <span class="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs text-stone-700">{{ tag }}</span>
                  }
                </div>
              </div>
            </a>
          }
        </div>
      }
    </section>
  `,
})
export class HomePageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoJsonLdService);
  private readonly auth = inject(AuthStateService);

  city = 'Nainital';
  checkIn = '';
  checkOut = '';
  adults = 4;
  children = 0;
  pool = false;
  petFriendly = false;
  lawn = false;
  wifi = false;

  readonly curatedDestinations = [
    { name: 'Nainital', slug: 'nainital', tagline: 'Lake-view Kumaoni stone estates' },
    { name: 'Mussoorie', slug: 'mussoorie', tagline: 'Landour ridge chalets in the clouds' },
    { name: 'Rishikesh', slug: 'rishikesh', tagline: 'Ganga riverfront forest sanctuaries' },
    { name: 'Jim Corbett', slug: 'jim-corbett', tagline: 'Mango orchard safari pool manors' },
    { name: 'Mukteshwar', slug: 'mukteshwar', tagline: 'Snow-peak orchard glass villas' },
  ];

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly properties = signal<PublicPropertyDto[]>([]);

  ngOnInit(): void {
    this.seo.setLodgingBusinessSchema({
      name: 'Haven & Hearth Private Villas',
      description: 'Curated private luxury villas and managed homestays across Uttarakhand.',
      city: 'Nainital',
      state: 'Uttarakhand',
      address: 'Uttarakhand Himalayas, India',
      url: 'https://havenandhearth.in/',
    });
    this.loadFeatured();
  }

  loadFeatured(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.http.get<PageResponse<PublicPropertyDto>>(`${this.auth.apiBaseUrl}/api/v1/properties`).subscribe({
      next: (page) => {
        this.properties.set(page.content);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.loadError.set(parseProblemError(err, 'Unable to load featured villas right now.').message);
      },
    });
  }

  conciergeUrl(): string {
    const guests = Math.max(1, (this.adults || 1) + (this.children || 0));
    const datePart = this.checkIn && this.checkOut ? ` for ${this.checkIn} to ${this.checkOut}` : '';
    const text = `Hi, I am looking for a private villa in ${this.city || 'Uttarakhand'}${datePart} for ${guests} guests.`;
    return `https://wa.me/919800000000?text=${encodeURIComponent(text)}`;
  }

  onSearch(): void {
    const rawCity = (this.city || '').trim();
    const slugCity = rawCity ? rawCity.toLowerCase().replace(/\s+/g, '-') : 'all';
    const queryParams: Record<string, string | number> = {
      adults: this.adults || 1,
      children: this.children || 0,
    };
    if (this.checkIn && this.checkOut) {
      queryParams['checkIn'] = this.checkIn;
      queryParams['checkOut'] = this.checkOut;
    }
    if (this.pool) queryParams['pool'] = 'true';
    if (this.petFriendly) queryParams['petFriendly'] = 'true';
    if (this.lawn) queryParams['lawn'] = 'true';
    if (this.wifi) queryParams['wifi'] = 'true';
    void this.router.navigate(['/stays', slugCity], { queryParams });
  }
}
