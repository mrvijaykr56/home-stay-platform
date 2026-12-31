import { NgOptimizedImage } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  TransferState,
  computed,
  effect,
  inject,
  input,
  makeStateKey,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AuthStateService,
  BookingQuoteRequest,
  BookingQuoteResponse,
  InrCurrencyPipe,
  PublicPropertyDetailDto,
  UnitDto,
  addDaysLocal,
  formatInr,
  parseProblemError,
  todayLocalIso,
} from '@homestay/shared-models';
import { Subject, catchError, debounceTime, merge, of, switchMap } from 'rxjs';
import { QuoteSummaryComponent } from './quote-summary.component';
import { SeoJsonLdService } from './seo-jsonld.service';

@Component({
  selector: 'app-villa-detail-page',
  imports: [NgOptimizedImage, FormsModule, InrCurrencyPipe, QuoteSummaryComponent],
  template: `
    <div class="mx-auto max-w-6xl px-4 py-8 pb-28 sm:px-6 lg:pb-12">
      @if (loading()) {
        <div class="space-y-4">
          <div class="h-80 animate-pulse rounded-2xl bg-stone-200"></div>
          <div class="h-40 animate-pulse rounded-2xl bg-stone-200"></div>
        </div>
      } @else if (loadError()) {
        <div
          class="rounded-2xl border border-red-200 bg-red-50 p-8 text-center"
          role="alert"
          data-testid="villa-load-error"
        >
          <p class="font-medium text-red-900">{{ loadError() }}</p>
          <button
            type="button"
            (click)="reloadDetail()"
            class="mt-4 rounded-xl bg-amber-800 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-900"
          >
            Retry
          </button>
        </div>
      } @else if (detail(); as d) {
        <div>
          <p class="text-xs font-semibold uppercase tracking-widest text-amber-800">
            {{ d.property.city }}, {{ d.property.state }}
          </p>
          <div class="mt-1 flex flex-wrap items-center justify-between gap-3">
            <h1 class="font-serif text-3xl font-semibold text-stone-900">{{ d.property.name }}</h1>
            <div class="flex flex-wrap gap-2 text-xs text-stone-600">
              <span class="rounded-full bg-stone-200 px-3 py-1 font-medium">{{ d.property.bedroomCount }} Bedrooms</span>
              <span class="rounded-full bg-stone-200 px-3 py-1 font-medium">Up to {{ d.property.maxGuests }} Guests</span>
            </div>
          </div>
          <p class="mt-1 text-sm text-stone-600">{{ d.property.address }}</p>

          @if (d.media.length > 0) {
            <div
              class="mt-6 grid gap-3"
              [class.sm:grid-cols-4]="d.media.length >= 5"
              [class.sm:grid-rows-2]="d.media.length >= 3"
              [class.sm:grid-cols-3]="d.media.length >= 2 && d.media.length <= 4"
            >
              @for (item of d.media.slice(0, 5); track item.id; let idx = $index) {
                <div
                  class="relative overflow-hidden rounded-2xl bg-stone-100"
                  [class.sm:col-span-2]="idx === 0 && d.media.length >= 2"
                  [class.sm:row-span-2]="idx === 0 && d.media.length >= 3"
                  [class.h-64]="idx === 0 || d.media.length === 2"
                  [class.sm:h-[364px]]="idx === 0 || d.media.length === 2"
                  [class.h-44]="idx > 0 && d.media.length >= 3"
                >
                  <img
                    [ngSrc]="item.cdnUrl"
                    [alt]="item.caption || d.property.name"
                    fill
                    [sizes]="idx === 0 ? '(max-width: 640px) 100vw, 50vw' : '(max-width: 640px) 50vw, 25vw'"
                    [priority]="idx === 0"
                    class="object-cover"
                  />
                </div>
              }
            </div>
          }

          <div class="mt-8 grid gap-8 lg:grid-cols-3">
            <div class="space-y-8 lg:col-span-2">
              <section>
                <h2 class="font-serif text-xl font-semibold text-stone-900">Select Entire Villa or Room</h2>
                <div class="mt-3 space-y-3">
                  @for (unit of d.units; track unit.id) {
                    <button
                      type="button"
                      (click)="selectUnit(unit)"
                      [disabled]="!isUnitAvailable(unit.id) || isUnitOverCapacity(unit)"
                      [attr.data-testid]="unit.unitType === 'ENTIRE_VILLA' ? 'unit-option-entire-villa' : 'unit-option-room-' + unit.id"
                      class="w-full rounded-xl border p-4 text-left transition"
                      [class.border-amber-800]="selectedUnitId() === unit.id"
                      [class.bg-amber-50]="selectedUnitId() === unit.id"
                      [class.border-stone-200]="selectedUnitId() !== unit.id"
                      [class.bg-white]="selectedUnitId() !== unit.id"
                      [class.opacity-50]="!isUnitAvailable(unit.id) || isUnitOverCapacity(unit)"
                    >
                      <div class="flex items-center justify-between gap-4">
                        <div>
                          <p class="font-medium text-stone-900">{{ unit.name }}</p>
                          <p class="text-xs text-stone-500">
                            {{ unit.unitType }} · Base {{ unit.baseGuests }} guests (max {{ unit.maxGuests }})
                            @if (isUnitOverCapacity(unit)) {
                              · <span class="font-semibold text-amber-800">Fits up to {{ unit.maxGuests }} guests</span>
                            } @else if (!isUnitAvailable(unit.id)) {
                              · <span class="font-semibold text-red-700">Unavailable for selected dates</span>
                            }
                          </p>
                        </div>
                        <div class="text-right">
                          <p class="text-sm font-semibold text-stone-900">{{ unit.weekdayPrice | inr }} / night</p>
                          <p class="text-[11px] text-stone-500">Weekend {{ unit.weekendPrice | inr }}</p>
                        </div>
                      </div>
                    </button>
                  }
                </div>
              </section>

              <section>
                <h2 class="font-serif text-xl font-semibold text-stone-900">Amenities</h2>
                <div class="mt-3 flex flex-wrap gap-2">
                  @for (amenity of d.property.amenities; track amenity) {
                    <span class="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700">
                      {{ amenity }}
                    </span>
                  }
                </div>
              </section>

              <section class="rounded-2xl border border-stone-200 bg-white p-5">
                <h2 class="font-serif text-lg font-semibold text-stone-900">House Rules &amp; Cancellation Tiers</h2>
                @if (policyEntries().length > 0) {
                  <div class="mt-3 grid gap-2 border-b border-stone-100 pb-3 text-xs sm:grid-cols-2">
                    @for (p of policyEntries(); track p.label) {
                      <div class="rounded-lg bg-stone-50 px-3 py-2">
                        <span class="font-semibold text-stone-800">{{ p.label }}:</span>
                        <span class="ml-1 text-stone-600">{{ p.value }}</span>
                      </div>
                    }
                  </div>
                }
                <ul class="mt-3 space-y-1.5 text-xs text-stone-600">
                  <li>• 100% refund for cancellations more than 14 days prior to check-in.</li>
                  <li>• 50% refund for cancellations 7–14 days prior to check-in.</li>
                  <li>• Non-refundable within 7 days of check-in.</li>
                  <li>• Government photo ID mandatory for all adult guests prior to check-in.</li>
                </ul>
              </section>
            </div>

            <aside class="h-fit rounded-2xl border border-stone-200 bg-white p-5 lg:sticky lg:top-6">
              <h3 class="font-serif text-lg font-semibold text-stone-900">Your Stay Quote</h3>

              <div class="mt-4 grid grid-cols-2 gap-2.5">
                <div>
                  <label for="pdp-checkin" class="block text-[11px] font-semibold uppercase text-stone-500">Check-in</label>
                  <input
                    id="pdp-checkin"
                    type="date"
                    [(ngModel)]="checkIn"
                    (change)="onStayInputsChanged()"
                    data-testid="pdp-checkin-input"
                    class="mt-1 w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label for="pdp-checkout" class="block text-[11px] font-semibold uppercase text-stone-500">Check-out</label>
                  <input
                    id="pdp-checkout"
                    type="date"
                    [(ngModel)]="checkOut"
                    (change)="onStayInputsChanged()"
                    data-testid="pdp-checkout-input"
                    class="mt-1 w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div class="mt-3 grid grid-cols-3 gap-2">
                <div>
                  <label for="pdp-adults" class="block text-[11px] font-semibold uppercase text-stone-500">Adults</label>
                  <input
                    id="pdp-adults"
                    type="number"
                    min="1"
                    [(ngModel)]="adults"
                    (ngModelChange)="onGuestCountsChanged()"
                    data-testid="pdp-adults-input"
                    class="mt-1 w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label for="pdp-children" class="block text-[11px] font-semibold uppercase text-stone-500">Children</label>
                  <input
                    id="pdp-children"
                    type="number"
                    min="0"
                    [(ngModel)]="children"
                    (ngModelChange)="onGuestCountsChanged()"
                    data-testid="pdp-children-input"
                    class="mt-1 w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label for="pdp-pets" class="block text-[11px] font-semibold uppercase text-stone-500">Pets</label>
                  <input
                    id="pdp-pets"
                    type="number"
                    min="0"
                    [(ngModel)]="pets"
                    data-testid="pdp-pets-input"
                    class="mt-1 w-full rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div class="mt-3">
                <label for="pdp-guest-state" class="block text-[11px] font-semibold uppercase text-stone-500">
                  Billing State (GST)
                </label>
                <select
                  id="pdp-guest-state"
                  [(ngModel)]="guestState"
                  (ngModelChange)="scheduleQuoteRefresh()"
                  data-testid="pdp-guest-state-select"
                  class="mt-1 w-full rounded-lg border border-stone-200 px-2.5 py-2 text-xs"
                >
                  <option [ngValue]="null">Same as Property State (CGST + SGST)</option>
                  @for (st of gstStates; track st) {
                    <option [value]="st">{{ st }}</option>
                  }
                </select>
              </div>

              @if (d.mealPlans.length > 0) {
                <div class="mt-4">
                  <label for="pdp-meal-plan" class="block text-[11px] font-semibold uppercase text-stone-500">Meal Plan</label>
                  <select
                    id="pdp-meal-plan"
                    [(ngModel)]="selectedMealPlanId"
                    (ngModelChange)="onMealPlanChanged()"
                    data-testid="meal-plan-toggle"
                    class="mt-1 w-full rounded-lg border border-stone-200 px-2.5 py-2 text-xs"
                  >
                    <option [ngValue]="null">Room Only (No Meals)</option>
                    @for (plan of d.mealPlans; track plan.id) {
                      <option [ngValue]="plan.id">
                        {{ plan.name }} (Veg {{ plan.vegAdultPrice | inr }} / NV {{ plan.nonVegAdultPrice | inr }} / Jain
                        {{ plan.jainAdultPrice | inr }})
                      </option>
                    }
                  </select>
                </div>

                @if (selectedMealPlanId) {
                  <div class="mt-2.5 grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-2.5 text-[11px]">
                    <div>
                      <label for="pdp-veg" class="block font-semibold text-stone-500">Veg</label>
                      <input
                        id="pdp-veg"
                        type="number"
                        min="0"
                        [(ngModel)]="vegAdults"
                        (ngModelChange)="scheduleQuoteRefresh()"
                        data-testid="pdp-veg-adults"
                        class="mt-1 w-full rounded border border-stone-200 bg-white px-2 py-1 text-xs"
                      />
                    </div>
                    <div>
                      <label for="pdp-nonveg" class="block font-semibold text-stone-500">Non-Veg</label>
                      <input
                        id="pdp-nonveg"
                        type="number"
                        min="0"
                        [(ngModel)]="nonVegAdults"
                        (ngModelChange)="scheduleQuoteRefresh()"
                        data-testid="pdp-nonveg-adults"
                        class="mt-1 w-full rounded border border-stone-200 bg-white px-2 py-1 text-xs"
                      />
                    </div>
                    <div>
                      <label for="pdp-jain" class="block font-semibold text-stone-500">Jain</label>
                      <input
                        id="pdp-jain"
                        type="number"
                        min="0"
                        [(ngModel)]="jainAdults"
                        (ngModelChange)="scheduleQuoteRefresh()"
                        data-testid="pdp-jain-adults"
                        class="mt-1 w-full rounded border border-stone-200 bg-white px-2 py-1 text-xs"
                      />
                    </div>
                  </div>
                }
              }

              <div class="mt-4 flex gap-2">
                <input
                  id="pdp-coupon-code"
                  name="couponCode"
                  aria-label="Promo code"
                  type="text"
                  [(ngModel)]="couponCode"
                  placeholder="Promo code"
                  data-testid="coupon-code-input"
                  class="flex-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs uppercase"
                />
                <button
                  type="button"
                  (click)="refreshQuote()"
                  data-testid="coupon-apply-btn"
                  class="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50"
                >
                  Apply
                </button>
              </div>

              @if (quoteError()) {
                <div class="mt-3 rounded-lg bg-red-50 p-2.5 text-xs text-red-700" data-testid="quote-error-banner">
                  {{ quoteError() }}
                </div>
              }

              @if (quoteLoading()) {
                <div class="mt-4 space-y-2">
                  <div class="h-4 animate-pulse rounded bg-stone-200"></div>
                  <div class="h-4 animate-pulse rounded bg-stone-200"></div>
                  <div class="h-6 animate-pulse rounded bg-stone-200"></div>
                </div>
              } @else if (quote(); as q) {
                <app-quote-summary [quote]="q" testId="quote-breakdown" />
              }

              <button
                type="button"
                (click)="proceedToPay()"
                [disabled]="submitting() || !quote()?.unitAvailable"
                data-testid="proceed-to-pay-btn"
                class="mt-4 w-full rounded-xl bg-amber-800 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-900 disabled:opacity-50"
              >
                {{ submitting() ? 'Preparing Checkout...' : 'Proceed to Pay' }}
              </button>

              <a
                [href]="whatsappConciergeUrl()"
                target="_blank"
                rel="noopener"
                data-testid="whatsapp-concierge-btn"
                class="mt-2.5 block w-full rounded-xl border border-emerald-700 py-2.5 text-center text-sm font-medium text-emerald-800 hover:bg-emerald-50"
              >
                Chat on WhatsApp
              </a>
            </aside>
          </div>
        </div>

        <div class="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between border-t border-stone-200 bg-white px-4 py-3 shadow-lg lg:hidden">
          <div>
            @if (quote(); as q) {
              <p class="text-sm font-semibold text-stone-900">{{ q.totalPayable | inr }}</p>
              <p class="text-[11px] text-stone-500">{{ q.nights }} nights · incl. GST &amp; deposit</p>
            } @else {
              <p class="text-xs font-medium text-stone-700">{{ d.property.name }}</p>
            }
          </div>
          <button
            type="button"
            (click)="proceedToPay()"
            [disabled]="submitting() || !quote()?.unitAvailable"
            data-testid="mobile-reserve-btn"
            class="rounded-xl bg-amber-800 px-5 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            Reserve
          </button>
        </div>
      } @else {
        <div class="rounded-2xl border border-stone-200 bg-white p-8 text-center">
          <p class="font-medium text-stone-800">Villa not found.</p>
        </div>
      }
    </div>
  `,
})
export class VillaDetailPageComponent {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoJsonLdService);
  private readonly auth = inject(AuthStateService);
  private readonly transferState = inject(TransferState);
  private readonly destroyRef = inject(DestroyRef);

  private readonly immediateDetail$ = new Subject<void>();
  private readonly debouncedDetail$ = new Subject<void>();
  private readonly immediateQuote$ = new Subject<void>();
  private readonly debouncedQuote$ = new Subject<void>();
  private lastLoadedSlug: string | null = null;

  readonly gstStates = ['Uttarakhand', 'Maharashtra', 'Delhi', 'Karnataka', 'Uttar Pradesh', 'Haryana', 'Gujarat'];

  readonly slug = input.required<string>();
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly detail = signal<PublicPropertyDetailDto | null>(null);
  readonly selectedUnitId = signal<string | null>(null);
  readonly quote = signal<BookingQuoteResponse | null>(null);
  readonly quoteLoading = signal(false);
  readonly quoteError = signal<string | null>(null);
  readonly submitting = signal(false);

  readonly policyEntries = computed(() => {
    const raw = this.detail()?.property.policies;
    if (!raw || typeof raw !== 'object') {
      return [];
    }
    return Object.entries(raw)
      .filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '')
      .map(([key, value]) => ({
        label: key
          .replace(/([A-Z])/g, ' $1')
          .replace(/_/g, ' ')
          .replace(/^\w/, (c) => c.toUpperCase())
          .trim(),
        value: typeof value === 'boolean' ? (value ? 'Allowed' : 'Not Allowed') : String(value),
      }));
  });

  checkIn = '';
  checkOut = '';
  adults = 2;
  children = 0;
  pets = 0;
  guestState: string | null = null;
  selectedMealPlanId: string | null = null;
  vegAdults = 2;
  nonVegAdults = 0;
  jainAdults = 0;
  couponCode = '';

  readonly whatsappConciergeUrl = computed(() => {
    const d = this.detail();
    const q = this.quote();
    const name = d?.property.name ?? this.slug();
    const guests = Math.max(1, this.adults + this.children);
    const priceNote = q ? ` (Quoted total ${formatInr(q.totalPayable)})` : '';
    const text = `Hi, I'm interested in ${name} from ${this.checkIn} to ${this.checkOut} for ${guests} guests${priceNote}.`;
    return `https://wa.me/919800000000?text=${encodeURIComponent(text)}`;
  });

  constructor() {
    const today = todayLocalIso();
    const q = this.route.snapshot.queryParamMap;
    this.checkIn = q.get('checkIn') || addDaysLocal(today, 7);
    this.checkOut = q.get('checkOut') || addDaysLocal(this.checkIn, 2);
    this.adults = Number(q.get('adults') ?? 2) || 2;
    this.children = Number(q.get('children') ?? 0) || 0;
    this.pets = Number(q.get('pets') ?? 0) || 0;
    this.vegAdults = this.adults;

    merge(
      this.immediateDetail$,
      this.debouncedDetail$.pipe(debounceTime(250)),
    )
      .pipe(
        switchMap(() => {
          const currentSlug = this.slug();
          if (this.lastLoadedSlug !== currentSlug || !this.detail()) {
            this.loading.set(true);
          }
          this.loadError.set(null);
          return this.fetchDetailRequest().pipe(
            catchError((err) => {
              this.loading.set(false);
              const parsed = parseProblemError(err, 'Unable to load villa details');
              if (parsed.status === 404) {
                this.detail.set(null);
              } else {
                this.loadError.set(parsed.message);
              }
              return of<PublicPropertyDetailDto | null>(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((data) => {
        if (data) {
          this.lastLoadedSlug = data.property.slug;
          this.handleDetailLoaded(data);
        }
      });

    merge(
      this.immediateQuote$,
      this.debouncedQuote$.pipe(debounceTime(250)),
    )
      .pipe(
        switchMap(() => {
          const payload = this.buildQuotePayload();
          if (!payload) {
            return of<BookingQuoteResponse | null>(null);
          }
          const cacheKey = makeStateKey<BookingQuoteResponse>(
            `pdp-quote:${payload.unitId}:${payload.checkIn}:${payload.checkOut}:${payload.adults}:${payload.children}:${payload.mealPlanId ?? ''}:${payload.couponCode ?? ''}:${payload.vegAdults ?? 0}:${payload.nonVegAdults ?? 0}:${payload.jainAdults ?? 0}:${payload.guestState ?? ''}`,
          );
          if (this.auth.isBrowser && this.transferState.hasKey(cacheKey)) {
            const cached = this.transferState.get(cacheKey, null as unknown as BookingQuoteResponse);
            this.transferState.remove(cacheKey);
            if (cached) {
              this.quoteLoading.set(false);
              this.quoteError.set(null);
              return of(cached);
            }
          }
          this.quoteLoading.set(true);
          this.quoteError.set(null);
          return this.http
            .post<BookingQuoteResponse>(`${this.auth.apiBaseUrl}/api/v1/bookings/quote`, payload)
            .pipe(
              catchError((err) => {
                this.quote.set(null);
                this.quoteLoading.set(false);
                this.quoteError.set(parseProblemError(err, 'Unable to compute quote for these inputs').message);
                return of<BookingQuoteResponse | null>(null);
              }),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((res) => {
        if (res) {
          if (!this.auth.isBrowser) {
            const key = makeStateKey<BookingQuoteResponse>(
              `pdp-quote:${res.unitId}:${this.checkIn}:${this.checkOut}:${this.adults}:${this.children}:${this.selectedMealPlanId ?? ''}:${this.couponCode.trim() || ''}:${this.selectedMealPlanId ? this.vegAdults : 0}:${this.selectedMealPlanId ? this.nonVegAdults : 0}:${this.selectedMealPlanId ? this.jainAdults : 0}:${this.guestState ?? ''}`,
            );
            this.transferState.set(key, res);
          }
          this.quote.set(res);
          this.quoteLoading.set(false);
        }
      });

    effect(() => {
      this.slug();
      this.immediateDetail$.next();
    });
  }

  reloadDetail(): void {
    this.immediateDetail$.next();
  }

  onStayInputsChanged(): void {
    this.immediateDetail$.next();
  }

  onGuestCountsChanged(): void {
    if (this.selectedMealPlanId) {
      const assigned = (this.vegAdults || 0) + (this.nonVegAdults || 0) + (this.jainAdults || 0);
      if (assigned !== this.adults) {
        this.vegAdults = this.adults;
        this.nonVegAdults = 0;
        this.jainAdults = 0;
      }
    }
    this.debouncedDetail$.next();
  }

  onMealPlanChanged(): void {
    if (this.selectedMealPlanId) {
      this.vegAdults = this.adults;
      this.nonVegAdults = 0;
      this.jainAdults = 0;
    }
    this.refreshQuote();
  }

  isUnitOverCapacity(unit: UnitDto): boolean {
    return (this.adults || 0) + (this.children || 0) > unit.maxGuests;
  }

  isUnitAvailable(unitId: string): boolean {
    const avail = this.detail()?.availableUnitIds;
    return avail === null || avail === undefined || avail.includes(unitId);
  }

  selectUnit(unit: UnitDto): void {
    this.selectedUnitId.set(unit.id);
    this.refreshQuote();
  }

  scheduleQuoteRefresh(): void {
    this.debouncedQuote$.next();
  }

  refreshQuote(): void {
    this.immediateQuote$.next();
  }

  proceedToPay(): void {
    if (this.submitting() || !this.quote()?.unitAvailable) return;
    this.submitting.set(true);
    const unitId = this.selectedUnitId();
    void this.router
      .navigate(['/checkout', 'new'], {
        queryParams: {
          slug: this.slug(),
          unitId,
          checkIn: this.checkIn,
          checkOut: this.checkOut,
          adults: this.adults,
          children: this.children,
          pets: this.pets,
          mealPlanId: this.selectedMealPlanId || null,
          couponCode: this.couponCode.trim() || null,
          vegAdults: this.selectedMealPlanId ? this.vegAdults : null,
          nonVegAdults: this.selectedMealPlanId ? this.nonVegAdults : null,
          jainAdults: this.selectedMealPlanId ? this.jainAdults : null,
          guestState: this.guestState || null,
        },
      })
      .then(
        (ok) => {
          if (!ok) {
            this.submitting.set(false);
          }
        },
        () => this.submitting.set(false),
      );
  }

  private fetchDetailRequest() {
    let params = new HttpParams()
      .set('adults', String(this.adults))
      .set('children', String(this.children));
    if (this.checkIn && this.checkOut) {
      params = params.set('checkIn', this.checkIn).set('checkOut', this.checkOut);
    }
    return this.http.get<PublicPropertyDetailDto>(
      `${this.auth.apiBaseUrl}/api/v1/properties/${encodeURIComponent(this.slug())}`,
      { params },
    );
  }

  private handleDetailLoaded(data: PublicPropertyDetailDto): void {
    this.detail.set(data);
    this.loading.set(false);
    this.seo.setLodgingBusinessSchema({
      name: data.property.name,
      description: `${data.property.name} in ${data.property.city}, ${data.property.state}`,
      city: data.property.city,
      state: data.property.state,
      address: data.property.address,
      url: `https://havenandhearth.in/villa/${encodeURIComponent(data.property.slug)}`,
      images: data.media.map((m) => m.cdnUrl),
    });
    const current = this.selectedUnitId();
    const stillValid =
      current && data.units.some((u) => u.id === current && this.isUnitAvailable(u.id));
    const chosen = stillValid
      ? data.units.find((u) => u.id === current) ?? null
      : data.units.find((u) => this.isUnitAvailable(u.id)) ?? data.units[0] ?? null;
    if (chosen) {
      this.selectedUnitId.set(chosen.id);
      this.refreshQuote();
    } else {
      this.quote.set(null);
    }
  }

  private buildQuotePayload(): BookingQuoteRequest | null {
    const unitId = this.selectedUnitId();
    if (!unitId || !this.checkIn || !this.checkOut) {
      return null;
    }
    return {
      unitId,
      checkIn: this.checkIn,
      checkOut: this.checkOut,
      adults: this.adults,
      children: this.children,
      mealPlanId: this.selectedMealPlanId,
      couponCode: this.couponCode.trim() || null,
      vegAdults: this.selectedMealPlanId ? this.vegAdults : null,
      nonVegAdults: this.selectedMealPlanId ? this.nonVegAdults : null,
      jainAdults: this.selectedMealPlanId ? this.jainAdults : null,
      guestState: this.guestState || null,
    };
  }
}
