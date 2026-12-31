import { NgOptimizedImage } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AuthStateService,
  InrCurrencyPipe,
  PageResponse,
  PublicPropertyDto,
  addDaysLocal,
  diffDaysLocal,
  parseProblemError,
  todayLocalIso,
} from '@homestay/shared-models';
import { Subject, catchError, combineLatest, debounceTime, map, merge, of, switchMap } from 'rxjs';
import { SeoJsonLdService } from './seo-jsonld.service';

@Component({
  selector: 'app-stays-page',
  imports: [FormsModule, RouterLink, NgOptimizedImage, InrCurrencyPipe],
  template: `
    <div class="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="text-xs font-semibold uppercase tracking-widest text-amber-800">Destination Guide</p>
          <h1 class="mt-1 font-serif text-3xl font-semibold text-stone-900">
            Private Villas in {{ cityDisplay() }}
          </h1>
          <p class="mt-1 text-sm text-stone-600">
            Verified group stays with full-villa or individual-room availability.
          </p>
        </div>
        <a
          [href]="conciergeUrl()"
          target="_blank"
          rel="noopener"
          class="rounded-full border border-emerald-700 px-4 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-50"
        >
          Ask WhatsApp Concierge
        </a>
      </div>

      <form
        (ngSubmit)="applyFilters()"
        class="mt-6 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-7"
      >
        <div>
          <label for="filter-checkin" class="block text-[11px] font-semibold uppercase text-stone-500">Check-in</label>
          <input
            id="filter-checkin"
            type="date"
            [(ngModel)]="checkIn"
            (ngModelChange)="scheduleFilterRefresh()"
            name="checkIn"
            data-testid="filter-checkin-input"
            class="mt-1 w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label for="filter-checkout" class="block text-[11px] font-semibold uppercase text-stone-500">Check-out</label>
          <input
            id="filter-checkout"
            type="date"
            [(ngModel)]="checkOut"
            (ngModelChange)="scheduleFilterRefresh()"
            name="checkOut"
            data-testid="filter-checkout-input"
            class="mt-1 w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
          />
        </div>
        <div>
          <label for="filter-adults" class="block text-[11px] font-semibold uppercase text-stone-500">Guests &amp; Pets</label>
          <div class="mt-1 flex gap-1">
            <input
              id="filter-adults"
              type="number"
              min="1"
              [(ngModel)]="adults"
              (ngModelChange)="scheduleFilterRefresh()"
              name="adults"
              aria-label="Adults"
              data-testid="filter-adults-input"
              class="w-1/3 rounded-lg border border-stone-200 px-2 py-1.5 text-xs"
            />
            <input
              type="number"
              min="0"
              [(ngModel)]="children"
              (ngModelChange)="scheduleFilterRefresh()"
              name="children"
              aria-label="Children"
              data-testid="filter-children-input"
              class="w-1/3 rounded-lg border border-stone-200 px-2 py-1.5 text-xs"
            />
            <input
              type="number"
              min="0"
              [(ngModel)]="pets"
              (ngModelChange)="scheduleFilterRefresh()"
              name="pets"
              aria-label="Pets"
              title="Pets"
              data-testid="filter-pets-input"
              class="w-1/3 rounded-lg border border-stone-200 px-2 py-1.5 text-xs"
            />
          </div>
        </div>
        <div>
          <label for="filter-bedrooms" class="block text-[11px] font-semibold uppercase text-stone-500">Min Bedrooms</label>
          <select
            id="filter-bedrooms"
            [(ngModel)]="bedrooms"
            (ngModelChange)="scheduleFilterRefresh()"
            name="bedrooms"
            data-testid="filter-bedrooms-select"
            class="mt-1 w-full rounded-lg border border-stone-200 px-2 py-1.5 text-xs"
          >
            <option [ngValue]="null">Any</option>
            <option [ngValue]="2">2+ Rooms</option>
            <option [ngValue]="3">3+ Rooms</option>
            <option [ngValue]="4">4+ Rooms</option>
          </select>
        </div>
        <div>
          <label for="filter-maxprice" class="block text-[11px] font-semibold uppercase text-stone-500">Max Budget (₹)</label>
          <input
            id="filter-maxprice"
            type="number"
            min="0"
            [(ngModel)]="maxPrice"
            (ngModelChange)="scheduleFilterRefresh()"
            name="maxPrice"
            placeholder="Any"
            data-testid="filter-maxprice-input"
            class="mt-1 w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
          />
        </div>
        <div class="grid grid-cols-2 gap-1 text-[11px] text-stone-700">
          <label class="inline-flex items-center gap-1">
            <input type="checkbox" [(ngModel)]="pool" (ngModelChange)="scheduleFilterRefresh()" name="pool" data-testid="filter-pool-checkbox" />
            Pool
          </label>
          <label class="inline-flex items-center gap-1">
            <input type="checkbox" [(ngModel)]="petFriendly" (ngModelChange)="scheduleFilterRefresh()" name="petFriendly" data-testid="filter-pet-checkbox" />
            Pets
          </label>
          <label class="inline-flex items-center gap-1">
            <input type="checkbox" [(ngModel)]="lawn" (ngModelChange)="scheduleFilterRefresh()" name="lawn" data-testid="filter-lawn-checkbox" />
            Lawn
          </label>
          <label class="inline-flex items-center gap-1">
            <input type="checkbox" [(ngModel)]="wifi" (ngModelChange)="scheduleFilterRefresh()" name="wifi" data-testid="filter-wifi-checkbox" />
            Wi-Fi
          </label>
        </div>
        <div class="flex items-end">
          <button
            type="submit"
            data-testid="filter-apply-btn"
            class="w-full rounded-xl bg-amber-800 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-900"
          >
            Update Search
          </button>
        </div>
      </form>

      @if (loading()) {
        <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (item of [1, 2, 3]; track item) {
            <div class="h-64 animate-pulse rounded-2xl bg-stone-200"></div>
          }
        </div>
      } @else if (loadError()) {
        <div
          class="mt-8 rounded-2xl border border-red-200 bg-red-50 p-8 text-center"
          role="alert"
          data-testid="stays-error-banner"
        >
          <p class="font-serif text-lg font-semibold text-red-900">{{ loadError() }}</p>
          <button
            type="button"
            (click)="triggerImmediateFetch()"
            class="mt-4 rounded-xl bg-amber-800 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-900"
          >
            Retry Search
          </button>
        </div>
      } @else if (properties().length === 0) {
        <div class="mt-8 rounded-2xl border border-stone-200 bg-white p-8 text-center" data-testid="empty-search-state">
          <p class="font-serif text-xl font-semibold text-stone-900">
            No villas available for these exact dates
          </p>
          <p class="mt-1 text-sm text-stone-600">
            Try shifting your dates or ask our concierge for curated off-market villa options in {{ cityDisplay() }}.
          </p>
          <div class="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              (click)="shiftDates(-2)"
              data-testid="flexible-dates-minus2"
              class="rounded-full border border-stone-300 px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50"
            >
              Flexible Dates (-2 days)
            </button>
            <button
              type="button"
              (click)="shiftDates(2)"
              data-testid="flexible-dates-plus2"
              class="rounded-full border border-stone-300 px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-50"
            >
              Flexible Dates (+2 days)
            </button>
            <a
              [href]="conciergeUrl()"
              target="_blank"
              rel="noopener"
              data-testid="whatsapp-concierge-btn"
              class="rounded-full bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
            >
              Ask WhatsApp Concierge
            </a>
          </div>
        </div>
      } @else {
        <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (prop of properties(); track prop.id) {
            <a
              [routerLink]="['/villa', prop.slug]"
              [queryParams]="detailQueryParams()"
              class="group overflow-hidden rounded-2xl border border-stone-200 bg-white transition hover:shadow-md"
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
                  <span>{{ prop.city }}</span>
                }
              </div>
              <div class="p-5">
                <h2 class="font-serif text-lg font-semibold text-stone-900 group-hover:text-amber-800">{{ prop.name }}</h2>
                <p class="mt-1 text-xs text-stone-500">
                  {{ prop.bedroomCount }} rooms · Up to {{ prop.maxGuests }} guests
                </p>
                <div class="mt-3 flex flex-wrap gap-1.5">
                  @for (tag of prop.amenities.slice(0, 3); track tag) {
                    <span class="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-700">{{ tag }}</span>
                  }
                </div>
                <div class="mt-4 border-t border-stone-100 pt-3 text-sm font-semibold text-stone-900">
                  @if (prop.stayTotal !== null && prop.nights) {
                    {{ prop.stayTotal | inr }} total for {{ prop.nights }} nights
                  } @else if (prop.startingNightlyPrice !== null) {
                    From {{ prop.startingNightlyPrice | inr }} / night
                  }
                </div>
              </div>
            </a>
          }
        </div>
      }
    </div>
  `,
})
export class StaysPageComponent {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoJsonLdService);
  private readonly auth = inject(AuthStateService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly immediateSearch$ = new Subject<void>();
  private readonly debouncedSearch$ = new Subject<void>();

  readonly city = input.required<string>();
  readonly cityDisplay = computed(() => {
    const raw = this.city();
    if (!raw || raw.toLowerCase() === 'all') {
      return 'Uttarakhand & India';
    }
    return raw
      .split('-')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
  });

  checkIn = '';
  checkOut = '';
  adults = 2;
  children = 0;
  pets = 0;
  pool = false;
  petFriendly = false;
  lawn = false;
  wifi = false;
  bedrooms: number | null = null;
  maxPrice: number | null = null;

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly properties = signal<PublicPropertyDto[]>([]);

  constructor() {
    const routeTrigger$ = combineLatest([
      toObservable(this.city),
      this.route.queryParamMap,
    ]).pipe(
      map(([slugCity, q]) => {
        this.checkIn = q.get('checkIn') ?? '';
        this.checkOut = q.get('checkOut') ?? '';
        this.adults = Number(q.get('adults') ?? 2) || 2;
        this.children = Number(q.get('children') ?? 0) || 0;
        this.pets = Number(q.get('pets') ?? 0) || 0;
        this.pool = q.get('pool') === 'true';
        this.petFriendly = q.get('petFriendly') === 'true';
        this.lawn = q.get('lawn') === 'true';
        this.wifi = q.get('wifi') === 'true';
        this.bedrooms = q.get('bedrooms') ? Number(q.get('bedrooms')) : null;
        this.maxPrice = q.get('maxPrice') ? Number(q.get('maxPrice')) : null;

        const cityName = this.cityDisplay();
        this.seo.setLodgingBusinessSchema({
          name: `Private Villas in ${cityName}`,
          description: `Handpicked managed homestays and luxury villas in ${cityName}.`,
          city: cityName,
          state: 'India',
          address: cityName,
          url: `https://havenandhearth.in/stays/${encodeURIComponent(slugCity)}`,
        });
      }),
    );

    merge(
      routeTrigger$,
      this.immediateSearch$,
      this.debouncedSearch$.pipe(debounceTime(250)),
    )
      .pipe(
        switchMap(() => {
          this.loading.set(true);
          this.loadError.set(null);
          return this.fetchPropertiesRequest().pipe(
            catchError((err) => {
              this.loading.set(false);
              this.loadError.set(parseProblemError(err, 'Unable to load villas right now.').message);
              return of<PageResponse<PublicPropertyDto> | null>(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((page) => {
        if (page) {
          this.properties.set(page.content);
          this.loading.set(false);
        }
      });
  }

  scheduleFilterRefresh(): void {
    this.debouncedSearch$.next();
  }

  triggerImmediateFetch(): void {
    this.immediateSearch$.next();
  }

  applyFilters(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        checkIn: this.checkIn || null,
        checkOut: this.checkOut || null,
        adults: this.adults || 1,
        children: this.children || 0,
        pets: this.pets || null,
        pool: this.pool ? 'true' : null,
        petFriendly: this.petFriendly ? 'true' : null,
        lawn: this.lawn ? 'true' : null,
        wifi: this.wifi ? 'true' : null,
        bedrooms: this.bedrooms ?? null,
        maxPrice: this.maxPrice ?? null,
      },
    });
    this.triggerImmediateFetch();
  }

  shiftDates(deltaDays: number): void {
    const today = todayLocalIso();
    const baseIn = this.checkIn || addDaysLocal(today, 7);
    const baseOut = this.checkOut || addDaysLocal(baseIn, 2);
    const nights = Math.max(1, diffDaysLocal(baseIn, baseOut) || 2);
    let nextIn = addDaysLocal(baseIn, deltaDays);
    if (nextIn < today) {
      nextIn = today;
    }
    this.checkIn = nextIn;
    this.checkOut = addDaysLocal(nextIn, nights);
    this.applyFilters();
  }

  conciergeUrl(): string {
    const guests = Math.max(1, this.adults + this.children);
    const dates = this.checkIn && this.checkOut ? ` for ${this.checkIn} to ${this.checkOut}` : '';
    const text = `Hi, I am looking for villas in ${this.cityDisplay()}${dates} for ${guests} guests.`;
    return `https://wa.me/919800000000?text=${encodeURIComponent(text)}`;
  }

  detailQueryParams(): Record<string, string | number> {
    const params: Record<string, string | number> = {
      adults: this.adults,
      children: this.children,
      pets: this.pets,
    };
    if (this.checkIn && this.checkOut) {
      params['checkIn'] = this.checkIn;
      params['checkOut'] = this.checkOut;
    }
    return params;
  }

  private fetchPropertiesRequest() {
    let params = new HttpParams()
      .set('adults', String(this.adults))
      .set('children', String(this.children))
      .set('pets', String(this.pets));
    const slugCity = this.city();
    if (slugCity && slugCity.toLowerCase() !== 'all') {
      params = params.set('city', this.cityDisplay());
    }
    if (this.checkIn && this.checkOut) {
      params = params.set('checkIn', this.checkIn).set('checkOut', this.checkOut);
    }
    if (this.pool) params = params.set('pool', 'true');
    if (this.petFriendly) params = params.set('petFriendly', 'true');
    if (this.lawn) params = params.set('lawn', 'true');
    if (this.wifi) params = params.set('wifi', 'true');
    if (this.bedrooms !== null) params = params.set('bedrooms', String(this.bedrooms));
    if (this.maxPrice !== null) params = params.set('maxPrice', String(this.maxPrice));

    return this.http.get<PageResponse<PublicPropertyDto>>(`${this.auth.apiBaseUrl}/api/v1/properties`, { params });
  }
}
