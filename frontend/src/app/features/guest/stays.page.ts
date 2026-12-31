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
  extractMountainMetadata,
  parseProblemError,
  todayLocalIso,
} from '@homestay/shared-models';
import { Subject, catchError, combineLatest, debounceTime, map, merge, of, switchMap } from 'rxjs';
import { VillaCardComponent } from './components/villa-card.component';
import { SeoJsonLdService } from './seo-jsonld.service';

type SortOption = 'recommended' | 'priceAsc' | 'priceDesc' | 'capacity';

@Component({
  selector: 'app-stays-page',
  imports: [FormsModule, RouterLink, VillaCardComponent, InrCurrencyPipe],
  template: `
    <section class="border-b border-[#E7E0D6] bg-[#F2ECE4]/55 py-8">
      <div class="mx-auto max-w-6xl px-4 sm:px-6">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p class="eyebrow-luxury text-[#9A4E2A]">Uttarakhand Destination Guide</p>
            <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917] sm:text-4xl">
              Private Villas in {{ cityDisplay() }}
            </h1>
            <p class="mt-1 text-sm text-[#57534E]">
              Vetted mountain stays with transparent road access, power backup, and full-villa or suite options.
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2.5">
            @if (!loading() && sortedProperties().length > 0) {
              <button
                type="button"
                (click)="showMap.set(!showMap())"
                data-testid="stays-map-toggle"
                class="inline-flex items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-white px-4 py-2 text-xs font-semibold text-[#1C1917] transition hover:border-[#1F3A32]"
              >
                {{ showMap() ? 'Hide Map' : 'Show Map' }}
              </button>
            }
            <a
              [href]="conciergeUrl()"
              target="_blank"
              rel="noopener"
              class="rounded-full border border-[#0D6B61] bg-white px-4 py-2 text-xs font-semibold text-[#0D6B61] transition hover:bg-[#0D6B61]/10"
            >
              Ask WhatsApp Concierge
            </a>
          </div>
        </div>
      </div>
    </section>

    <div class="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div class="sticky top-16 z-20 rounded-2xl border border-[#E7E0D6] bg-white/95 p-3 shadow-luxury backdrop-blur-md">
        <div class="no-scrollbar flex flex-wrap items-center gap-2">
          <button
            type="button"
            (click)="toggleQuickChip('snow')"
            data-testid="chip-snow"
            class="rounded-full border px-3 py-1.5 text-xs font-semibold transition"
            [class.border-[#1F3A32]]="chipSnow()"
            [class.bg-[#1F3A32]]="chipSnow()"
            [class.text-[#FAF8F5]]="chipSnow()"
            [class.border-[#E7E0D6]]="!chipSnow()"
            [class.bg-[#FAF8F5]]="!chipSnow()"
          >
            Snow Views
          </button>
          <button
            type="button"
            (click)="toggleQuickChip('fireplace')"
            data-testid="chip-fireplace"
            class="rounded-full border px-3 py-1.5 text-xs font-semibold transition"
            [class.border-[#1F3A32]]="chipFireplace()"
            [class.bg-[#1F3A32]]="chipFireplace()"
            [class.text-[#FAF8F5]]="chipFireplace()"
            [class.border-[#E7E0D6]]="!chipFireplace()"
            [class.bg-[#FAF8F5]]="!chipFireplace()"
          >
            Fireplace
          </button>
          <button
            type="button"
            (click)="togglePetChip()"
            class="rounded-full border px-3 py-1.5 text-xs font-semibold transition"
            [class.border-[#1F3A32]]="petFriendly"
            [class.bg-[#1F3A32]]="petFriendly"
            [class.text-[#FAF8F5]]="petFriendly"
            [class.border-[#E7E0D6]]="!petFriendly"
            [class.bg-[#FAF8F5]]="!petFriendly"
          >
            Pet-Friendly
          </button>
          <button
            type="button"
            (click)="toggleQuickChip('chef')"
            data-testid="chip-chef"
            class="rounded-full border px-3 py-1.5 text-xs font-semibold transition"
            [class.border-[#1F3A32]]="chipChef()"
            [class.bg-[#1F3A32]]="chipChef()"
            [class.text-[#FAF8F5]]="chipChef()"
            [class.border-[#E7E0D6]]="!chipChef()"
            [class.bg-[#FAF8F5]]="!chipChef()"
          >
            Chef On-Call
          </button>
          <button
            type="button"
            (click)="toggleQuickChip('entireVilla')"
            data-testid="chip-entire-villa"
            class="rounded-full border px-3 py-1.5 text-xs font-semibold transition"
            [class.border-[#1F3A32]]="chipEntireVilla()"
            [class.bg-[#1F3A32]]="chipEntireVilla()"
            [class.text-[#FAF8F5]]="chipEntireVilla()"
            [class.border-[#E7E0D6]]="!chipEntireVilla()"
            [class.bg-[#FAF8F5]]="!chipEntireVilla()"
          >
            Entire Villa
          </button>
          <button
            type="button"
            (click)="moreFiltersOpen.set(!moreFiltersOpen())"
            data-testid="stays-more-filters-btn"
            class="ml-auto rounded-full border border-[#E7E0D6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:border-[#1F3A32]"
          >
            {{ moreFiltersOpen() ? 'Hide Filters' : 'More Filters' }}
          </button>
        </div>

        @if (moreFiltersOpen()) {
          <form (ngSubmit)="applyFilters()" class="mt-3 border-t border-[#E7E0D6] pt-3">
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
              <div>
                <label for="filter-checkin" class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57534E]">
                  Check-in
                </label>
                <input
                  id="filter-checkin"
                  type="date"
                  [(ngModel)]="checkIn"
                  (ngModelChange)="scheduleFilterRefresh()"
                  name="checkIn"
                  data-testid="filter-checkin-input"
                  class="tabular-nums mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label for="filter-checkout" class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57534E]">
                  Check-out
                </label>
                <input
                  id="filter-checkout"
                  type="date"
                  [(ngModel)]="checkOut"
                  (ngModelChange)="scheduleFilterRefresh()"
                  name="checkOut"
                  data-testid="filter-checkout-input"
                  class="tabular-nums mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label for="filter-adults" class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57534E]">
                  Guests &amp; Pets
                </label>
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
                    class="tabular-nums w-1/3 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-2 py-2 text-xs"
                  />
                  <input
                    id="filter-children"
                    type="number"
                    min="0"
                    [(ngModel)]="children"
                    (ngModelChange)="scheduleFilterRefresh()"
                    name="children"
                    aria-label="Children"
                    data-testid="filter-children-input"
                    class="tabular-nums w-1/3 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-2 py-2 text-xs"
                  />
                  <input
                    id="filter-pets"
                    type="number"
                    min="0"
                    [(ngModel)]="pets"
                    (ngModelChange)="scheduleFilterRefresh()"
                    name="pets"
                    aria-label="Pets"
                    title="Pets"
                    data-testid="filter-pets-input"
                    class="tabular-nums w-1/3 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-2 py-2 text-xs"
                  />
                </div>
              </div>
              <div>
                <label for="filter-bedrooms" class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57534E]">
                  Min Bedrooms
                </label>
                <select
                  id="filter-bedrooms"
                  [(ngModel)]="bedrooms"
                  (ngModelChange)="scheduleFilterRefresh()"
                  name="bedrooms"
                  data-testid="filter-bedrooms-select"
                  class="mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-2 text-xs"
                >
                  <option [ngValue]="null">Any</option>
                  <option [ngValue]="2">2+ Rooms</option>
                  <option [ngValue]="3">3+ Rooms</option>
                  <option [ngValue]="4">4+ Rooms</option>
                </select>
              </div>
              <div>
                <label for="filter-maxprice" class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57534E]">
                  Max Budget (₹)
                </label>
                <input
                  id="filter-maxprice"
                  type="number"
                  min="0"
                  [(ngModel)]="maxPrice"
                  (ngModelChange)="scheduleFilterRefresh()"
                  name="maxPrice"
                  placeholder="Any"
                  data-testid="filter-maxprice-input"
                  class="tabular-nums mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-2 text-xs"
                />
              </div>

              <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#1C1917] lg:col-span-2">
                <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-1.5 hover:border-[#1F3A32]">
                  <input
                    type="checkbox"
                    [(ngModel)]="pool"
                    (ngModelChange)="scheduleFilterRefresh()"
                    name="pool"
                    data-testid="filter-pool-checkbox"
                    class="h-3.5 w-3.5 accent-[#1F3A32]"
                  />
                  Pool
                </label>
                <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-1.5 hover:border-[#1F3A32]">
                  <input
                    type="checkbox"
                    [(ngModel)]="petFriendly"
                    (ngModelChange)="scheduleFilterRefresh()"
                    name="petFriendly"
                    data-testid="filter-pet-checkbox"
                    class="h-3.5 w-3.5 accent-[#1F3A32]"
                  />
                  Pets
                </label>
                <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-1.5 hover:border-[#1F3A32]">
                  <input
                    type="checkbox"
                    [(ngModel)]="lawn"
                    (ngModelChange)="scheduleFilterRefresh()"
                    name="lawn"
                    data-testid="filter-lawn-checkbox"
                    class="h-3.5 w-3.5 accent-[#1F3A32]"
                  />
                  Lawn
                </label>
                <label class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-1.5 hover:border-[#1F3A32]">
                  <input
                    type="checkbox"
                    [(ngModel)]="wifi"
                    (ngModelChange)="scheduleFilterRefresh()"
                    name="wifi"
                    data-testid="filter-wifi-checkbox"
                    class="h-3.5 w-3.5 accent-[#1F3A32]"
                  />
                  Wi-Fi
                </label>
                <button
                  type="submit"
                  data-testid="filter-apply-btn"
                  class="ml-auto rounded-full bg-[#1F3A32] px-4 py-2 text-xs font-semibold text-[#FAF8F5] transition hover:bg-[#162B25]"
                >
                  Update Search
                </button>
              </div>
            </div>
          </form>
        }
      </div>

      <div class="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p class="text-xs font-medium text-[#57534E]">
          @if (!loading()) {
            <span class="tabular-nums font-semibold text-[#1C1917]">{{ sortedProperties().length }}</span>
            estate{{ sortedProperties().length === 1 ? '' : 's' }} matched
          }
        </p>
        <div class="flex items-center gap-2 text-xs">
          <label for="stays-sort" class="font-medium text-[#57534E]">Sort by</label>
          <select
            id="stays-sort"
            [ngModel]="sortBy()"
            (ngModelChange)="onSortChanged($event)"
            data-testid="stays-sort-select"
            class="rounded-full border border-[#E7E0D6] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917]"
          >
            <option value="recommended">Recommended</option>
            <option value="priceAsc">Price: Low to High</option>
            <option value="priceDesc">Price: High to Low</option>
            <option value="capacity">Group Capacity</option>
          </select>
        </div>
      </div>

      @if (loading()) {
        <div class="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (item of [1, 2, 3]; track item) {
            <div class="overflow-hidden rounded-2xl border border-[#E7E0D6] bg-white">
              <div class="aspect-[4/3] animate-pulse bg-[#F2ECE4]"></div>
              <div class="space-y-3 p-5">
                <div class="h-3 w-24 animate-pulse rounded bg-[#F2ECE4]"></div>
                <div class="h-6 w-3/4 animate-pulse rounded bg-[#F2ECE4]"></div>
                <div class="h-4 w-1/2 animate-pulse rounded bg-[#F2ECE4]"></div>
              </div>
            </div>
          }
        </div>
      } @else if (loadError()) {
        <div
          class="mt-8 rounded-2xl border border-[#B91C1C]/30 bg-red-50/70 p-8 text-center"
          role="alert"
          data-testid="stays-error-banner"
        >
          <p class="font-display text-xl font-semibold text-[#B91C1C]">{{ loadError() }}</p>
          <button
            type="button"
            (click)="triggerImmediateFetch()"
            class="mt-4 rounded-full bg-[#1F3A32] px-5 py-2 text-xs font-semibold text-[#FAF8F5] hover:bg-[#162B25]"
          >
            Retry Search
          </button>
        </div>
      } @else if (sortedProperties().length === 0) {
        <div class="mt-8 rounded-2xl border border-[#E7E0D6] bg-white p-10 text-center shadow-luxury" data-testid="empty-search-state">
          <p class="font-display text-2xl font-semibold text-[#1C1917]">
            No villas available for these exact dates
          </p>
          <p class="mt-1 text-sm text-[#57534E]">
            Try shifting your dates or ask our concierge for curated off-market villa options in {{ cityDisplay() }}.
          </p>
          <div class="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              (click)="shiftDates(-2)"
              data-testid="flexible-dates-minus2"
              class="rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-4 py-2 text-xs font-semibold text-[#1C1917] transition hover:border-[#1F3A32]"
            >
              Flexible Dates (-2 days)
            </button>
            <button
              type="button"
              (click)="shiftDates(2)"
              data-testid="flexible-dates-plus2"
              class="rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-4 py-2 text-xs font-semibold text-[#1C1917] transition hover:border-[#1F3A32]"
            >
              Flexible Dates (+2 days)
            </button>
            <a
              [href]="conciergeUrl()"
              target="_blank"
              rel="noopener"
              data-testid="whatsapp-concierge-btn"
              class="rounded-full bg-[#0D6B61] px-5 py-2 text-xs font-semibold text-white transition hover:opacity-90"
            >
              Ask WhatsApp Concierge
            </a>
          </div>
        </div>
      } @else {
        <div class="mt-6 grid gap-6" [class.lg:grid-cols-3]="showMap()">
          <div
            class="grid gap-6 sm:grid-cols-2"
            [class.lg:grid-cols-3]="!showMap()"
            [class.lg:col-span-2]="showMap()"
          >
            @for (prop of sortedProperties(); track prop.id) {
              <app-villa-card
                [property]="prop"
                [images]="prop.previewMediaUrls ?? []"
                [queryParams]="detailQueryParams()"
                [guestCount]="adults + children"
              />
            }
          </div>

          @if (showMap()) {
            <aside class="h-fit rounded-2xl border border-[#E7E0D6] bg-white p-5 shadow-luxury lg:sticky lg:top-36" data-testid="stays-map-panel">
              <p class="eyebrow-luxury text-[#9A4E2A]">Mountain Coordinates &amp; Access</p>
              <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Map Locations</h2>
              <div class="mt-4 space-y-3">
                @for (prop of sortedProperties(); track prop.id) {
                  @let meta = mountainMeta(prop);
                  <div class="rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-3 text-xs">
                    <div class="flex items-start justify-between gap-2">
                      <div>
                        <p class="font-semibold text-[#1C1917]">{{ prop.name }}</p>
                        <p class="text-[11px] text-[#57534E]">
                          {{ prop.city }}
                          @if (meta.altitudeFormatted; as alt) {
                            · {{ alt }}
                          }
                        </p>
                        @if (meta.nearestHubDrive; as drive) {
                          <p class="mt-1 text-[11px] text-[#57534E]">{{ drive }}</p>
                        }
                      </div>
                      @if (prop.startingNightlyPrice) {
                        <span class="tabular-nums shrink-0 font-semibold text-[#1F3A32]">
                          {{ prop.startingNightlyPrice | inr:0 }}
                        </span>
                      }
                    </div>
                    <div class="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E0D6] pt-2">
                      @if (prop.latitude !== null && prop.longitude !== null) {
                        <a
                          [href]="'https://maps.google.com/?q=' + prop.latitude + ',' + prop.longitude"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="font-semibold text-[#1F3A32] hover:underline"
                        >
                          Google Maps Pin ({{ prop.latitude.toFixed(3) }}, {{ prop.longitude.toFixed(3) }}) ↗
                        </a>
                      } @else {
                        <span class="text-[#57534E]">{{ prop.city }}, {{ prop.state }}</span>
                      }
                      <a [routerLink]="['/villa', prop.slug]" [queryParams]="detailQueryParams()" class="font-semibold text-[#9A4E2A] hover:underline">
                        View →
                      </a>
                    </div>
                  </div>
                }
              </div>
            </aside>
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
  readonly sortBy = signal<SortOption>('recommended');
  readonly showMap = signal(false);
  readonly moreFiltersOpen = signal(true);

  readonly activeTag = signal<string | null>(null);
  readonly chipSnow = computed(() => this.activeTag() === 'snow');
  readonly chipFireplace = computed(() => this.activeTag() === 'fireplace');
  readonly chipChef = computed(() => this.activeTag() === 'chef');
  readonly chipEntireVilla = computed(() => this.activeTag() === 'entireVilla');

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

  readonly sortedProperties = computed(() => this.properties());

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
        const exp = q.get('tag') ?? q.get('exp');
        this.activeTag.set(exp ? exp : null);
        this.sortBy.set((q.get('sort') as SortOption) || 'recommended');

        const cityName = this.cityDisplay();
        this.seo.setLodgingBusinessSchema({
          name: `Private Villas in ${cityName}`,
          description: `Handpicked managed homestays and luxury mountain villas in ${cityName}.`,
          city: cityName,
          state: 'Uttarakhand',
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

  mountainMeta(prop: PublicPropertyDto) {
    return extractMountainMetadata(prop);
  }

  toggleQuickChip(chip: 'snow' | 'fireplace' | 'chef' | 'entireVilla'): void {
    this.activeTag.set(this.activeTag() === chip ? null : chip);
    this.scheduleFilterRefresh();
  }

  onSortChanged(sort: SortOption): void {
    this.sortBy.set(sort);
    this.scheduleFilterRefresh();
  }

  togglePetChip(): void {
    this.petFriendly = !this.petFriendly;
    this.scheduleFilterRefresh();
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
        tag: this.activeTag() ?? null,
        sort: this.sortBy() !== 'recommended' ? this.sortBy() : null,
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
    const tag = this.activeTag();
    if (tag) params = params.set('tag', tag);
    if (this.sortBy() !== 'recommended') params = params.set('sort', this.sortBy());
    if (this.bedrooms !== null) params = params.set('bedrooms', String(this.bedrooms));
    if (this.maxPrice !== null) params = params.set('maxPrice', String(this.maxPrice));
    return this.http.get<PageResponse<PublicPropertyDto>>(`${this.auth.apiBaseUrl}/api/v1/properties`, { params });
  }
}
