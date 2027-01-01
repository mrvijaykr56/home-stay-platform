import { HttpParams } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  PageResponse,
  PublicPropertyDto,
  StorefrontConfigService,
  addDaysLocal,
  diffDaysLocal,
  formatStayDateLabel,
  parseProblemError,
  todayLocalIso,
} from '@homestay/shared-models';
import { Subject, catchError, combineLatest, debounceTime, map, merge, of, switchMap } from 'rxjs';
import { GuestAvailabilityCalendarComponent } from './components/guest-availability-calendar.component';
import { GuestNumberStepperComponent } from './components/guest-number-stepper.component';
import { GeoBoundsSelection, StaysMapComponent } from './components/stays-map.component';
import { VillaCardComponent } from './components/villa-card.component';
import { GuestCatalogStoreService } from './guest-catalog-store.service';
import { SeoJsonLdService } from './seo-jsonld.service';
import { WebVitalsTelemetryService } from './web-vitals-telemetry.service';
import { LuxurySelectComponent, LuxurySelectOption } from '../../shared/ui/luxury-select.component';

type SortOption = 'recommended' | 'priceAsc' | 'priceDesc' | 'ratingDesc' | 'capacity';

@Component({
  selector: 'app-stays-page',
  imports: [
    FormsModule,
    VillaCardComponent,
    GuestNumberStepperComponent,
    GuestAvailabilityCalendarComponent,
    LuxurySelectComponent,
    StaysMapComponent,
  ],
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
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-8">
              <div class="sm:col-span-2">
                <span class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57534E]">
                  Stay Dates
                </span>
                <button
                  type="button"
                  (click)="calendarOpen.set(true)"
                  data-testid="stays-open-calendar-btn"
                  [attr.aria-label]="'Select stay dates: ' + formatDateLabel(checkIn) + ' to ' + formatDateLabel(checkOut)"
                  class="mt-1 flex w-full scroll-mt-28 items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2 text-left transition hover:border-[#1F3A32]"
                >
                  <div class="grid min-w-0 flex-1 grid-cols-2 gap-2">
                    <div class="min-w-0">
                      <span class="block whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">
                        Check-in
                      </span>
                      <span
                        data-testid="stays-checkin-display"
                        class="tabular-nums block truncate text-xs font-medium text-[#1C1917]"
                      >
                        {{ formatDateLabel(checkIn) }}
                      </span>
                    </div>
                    <div class="min-w-0 border-l border-[#E7E0D6] pl-2">
                      <span class="block whitespace-nowrap text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">
                        Check-out
                      </span>
                      <span
                        data-testid="stays-checkout-display"
                        class="tabular-nums block truncate text-xs font-medium text-[#1C1917]"
                      >
                        {{ formatDateLabel(checkOut) }}
                      </span>
                    </div>
                  </div>
                  <svg class="h-4 w-4 shrink-0 text-[#1F3A32]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                  </svg>
                </button>
              </div>
              <div class="grid grid-cols-3 gap-1.5 sm:col-span-2 lg:col-span-2">
                <app-guest-number-stepper
                  [value]="adults"
                  (valueChange)="adults = $event; scheduleFilterRefresh()"
                  [min]="1"
                  [max]="20"
                  label="Adults"
                  ariaLabel="Adults"
                  inputId="filter-adults"
                  name="adults"
                  inputTestId="filter-adults-input"
                />
                <app-guest-number-stepper
                  [value]="children"
                  (valueChange)="children = $event; scheduleFilterRefresh()"
                  [min]="0"
                  [max]="12"
                  label="Children"
                  ariaLabel="Children"
                  inputId="filter-children"
                  name="children"
                  inputTestId="filter-children-input"
                />
                <app-guest-number-stepper
                  [value]="pets"
                  (valueChange)="pets = $event; scheduleFilterRefresh()"
                  [min]="0"
                  [max]="10"
                  label="Pets"
                  ariaLabel="Pets"
                  inputId="filter-pets"
                  name="pets"
                  inputTestId="filter-pets-input"
                />
              </div>
              <div>
                <label for="filter-bedrooms" class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#57534E]">
                  Min Bedrooms
                </label>
                <div class="mt-1">
                  <app-luxury-select
                    [value]="bedrooms"
                    (valueChange)="bedrooms = $event; scheduleFilterRefresh()"
                    [options]="bedroomOptions"
                    ariaLabel="Minimum bedrooms"
                    inputId="filter-bedrooms"
                    triggerTestId="filter-bedrooms-select"
                    size="sm"
                  />
                </div>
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
                  class="tabular-nums mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-1.5 text-xs"
                />
              </div>

              <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#1C1917] lg:col-span-2">
                <label class="relative inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    [(ngModel)]="pool"
                    (ngModelChange)="scheduleFilterRefresh()"
                    name="pool"
                    data-testid="filter-pool-checkbox"
                    class="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                  />
                  <span class="pointer-events-none inline-flex items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-1.5 transition peer-hover:border-[#1F3A32] peer-focus-visible:ring-2 peer-focus-visible:ring-[#1F3A32] peer-checked:border-[#1F3A32] peer-checked:bg-[#1F3A32] peer-checked:text-[#FAF8F5]">
                    Pool
                  </span>
                </label>
                <label class="relative inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    [(ngModel)]="petFriendly"
                    (ngModelChange)="scheduleFilterRefresh()"
                    name="petFriendly"
                    data-testid="filter-pet-checkbox"
                    class="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                  />
                  <span class="pointer-events-none inline-flex items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-1.5 transition peer-hover:border-[#1F3A32] peer-focus-visible:ring-2 peer-focus-visible:ring-[#1F3A32] peer-checked:border-[#1F3A32] peer-checked:bg-[#1F3A32] peer-checked:text-[#FAF8F5]">
                    Pets
                  </span>
                </label>
                <label class="relative inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    [(ngModel)]="lawn"
                    (ngModelChange)="scheduleFilterRefresh()"
                    name="lawn"
                    data-testid="filter-lawn-checkbox"
                    class="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                  />
                  <span class="pointer-events-none inline-flex items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-1.5 transition peer-hover:border-[#1F3A32] peer-focus-visible:ring-2 peer-focus-visible:ring-[#1F3A32] peer-checked:border-[#1F3A32] peer-checked:bg-[#1F3A32] peer-checked:text-[#FAF8F5]">
                    Lawn
                  </span>
                </label>
                <label class="relative inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    [(ngModel)]="wifi"
                    (ngModelChange)="scheduleFilterRefresh()"
                    name="wifi"
                    data-testid="filter-wifi-checkbox"
                    class="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                  />
                  <span class="pointer-events-none inline-flex items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-1.5 transition peer-hover:border-[#1F3A32] peer-focus-visible:ring-2 peer-focus-visible:ring-[#1F3A32] peer-checked:border-[#1F3A32] peer-checked:bg-[#1F3A32] peer-checked:text-[#FAF8F5]">
                    Wi-Fi
                  </span>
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
          <span class="font-medium text-[#57534E]">Sort by</span>
          <div class="w-48">
            <app-luxury-select
              [value]="sortBy()"
              (valueChange)="onSortChanged($event)"
              [options]="sortOptions"
              ariaLabel="Sort stays"
              inputId="stays-sort"
              triggerTestId="stays-sort-select"
              size="sm"
              variant="white"
              [pill]="true"
            />
          </div>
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
              <div
                class="rounded-2xl transition"
                [class.ring-2]="hoveredPropertyId() === prop.id"
                [class.ring-[#1F3A32]/50]="hoveredPropertyId() === prop.id"
              >
                <app-villa-card
                  [property]="prop"
                  [images]="prop.previewMediaUrls ?? []"
                  [queryParams]="detailQueryParams()"
                  [guestCount]="adults + children"
                  (hoveredChange)="hoveredPropertyId.set($event)"
                />
              </div>
            }
          </div>

          @if (showMap()) {
            <app-stays-map
              [properties]="sortedProperties()"
              [detailQueryParams]="detailQueryParams()"
              [boundsActive]="hasGeoBounds()"
              [(hoveredPropertyId)]="hoveredPropertyId"
              (boundsSearched)="onMapBoundsSearched($event)"
              (boundsCleared)="onMapBoundsCleared()"
            />
          }
        </div>
      }
    </div>

    @defer (when calendarOpen(); prefetch on idle) {
      <app-guest-availability-calendar
        [(open)]="calendarOpen"
        [checkIn]="checkIn"
        [checkOut]="checkOut"
        (dateRangeSelected)="onCalendarRangeSelected($event)"
      />
    }
  `,
})
export class StaysPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoJsonLdService);
  private readonly catalogStore = inject(GuestCatalogStoreService);
  private readonly storefrontConfig = inject(StorefrontConfigService);
  private readonly telemetry = inject(WebVitalsTelemetryService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly immediateSearch$ = new Subject<void>();
  private readonly debouncedSearch$ = new Subject<void>();

  readonly city = input.required<string>();
  readonly sortBy = signal<SortOption>('recommended');
  readonly bedroomOptions: LuxurySelectOption<number | null>[] = [
    { value: null, label: 'Any' },
    { value: 2, label: '2+ Rooms' },
    { value: 3, label: '3+ Rooms' },
    { value: 4, label: '4+ Rooms' },
  ];
  readonly sortOptions: LuxurySelectOption<SortOption>[] = [
    { value: 'recommended', label: 'Recommended' },
    { value: 'priceAsc', label: 'Price: Low to High' },
    { value: 'priceDesc', label: 'Price: High to Low' },
    { value: 'ratingDesc', label: 'Guest Rating: High to Low' },
    { value: 'capacity', label: 'Group Capacity' },
  ];
  readonly showMap = signal(false);
  readonly moreFiltersOpen = signal(true);
  readonly calendarOpen = signal(false);
  readonly hoveredPropertyId = signal<string | null>(null);
  readonly geoBounds = signal<GeoBoundsSelection | null>(null);
  readonly hasGeoBounds = computed(() => this.geoBounds() !== null);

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
          this.telemetry.trackFunnel('FUNNEL_SEARCH');
        }
      });
  }

  onCalendarRangeSelected(range: { checkIn: string; checkOut: string }): void {
    this.checkIn = range.checkIn;
    this.checkOut = range.checkOut;
    this.applyFilters();
  }

  formatDateLabel(iso: string): string {
    return formatStayDateLabel(iso, 'Add date');
  }

  onMapBoundsSearched(bounds: GeoBoundsSelection): void {
    this.geoBounds.set(bounds);
    this.triggerImmediateFetch();
  }

  onMapBoundsCleared(): void {
    this.geoBounds.set(null);
    this.triggerImmediateFetch();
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
    return this.storefrontConfig.buildWhatsappUrl(text);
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
    const bounds = this.geoBounds();
    if (slugCity && slugCity.toLowerCase() !== 'all' && !bounds) {
      params = params.set('city', this.cityDisplay());
    }
    if (bounds) {
      params = params
        .set('minLat', String(bounds.minLat))
        .set('maxLat', String(bounds.maxLat))
        .set('minLng', String(bounds.minLng))
        .set('maxLng', String(bounds.maxLng));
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
    return this.catalogStore.getPropertiesCached(params);
  }
}
