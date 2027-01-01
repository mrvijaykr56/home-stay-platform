import { NgOptimizedImage, isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  PLATFORM_ID,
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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AuthStateService,
  AvailabilityDayDto,
  BookingQuoteRequest,
  BookingQuoteResponse,
  InrCurrencyPipe,
  MealPlanDto,
  PropertyReviewsPageDto,
  PublicPropertyDetailDto,
  StorefrontConfigService,
  ToastService,
  UnitDto,
  addDaysLocal,
  diffDaysLocal,
  extractMountainMetadata,
  formatInr,
  formatStayDateLabel,
  normalizeMediaUrl,
  parseProblemError,
  roundInr,
  todayLocalIso,
} from '@homestay/shared-models';
import { Subject, catchError, of, switchMap, timer } from 'rxjs';
import { GuestAvailabilityCalendarComponent } from './components/guest-availability-calendar.component';
import { GuestNumberStepperComponent } from './components/guest-number-stepper.component';
import { LightboxModalComponent } from './components/lightbox-modal.component';
import { PanoramaViewerComponent } from './components/panorama-viewer.component';
import { GuestCatalogStoreService } from './guest-catalog-store.service';
import { GuestShortlistStoreService } from './guest-shortlist-store.service';
import { QuoteSummaryComponent } from './quote-summary.component';
import { SeoJsonLdService } from './seo-jsonld.service';
import { WebVitalsTelemetryService } from './web-vitals-telemetry.service';
import { LuxurySelectComponent, LuxurySelectOption } from '../../shared/ui/luxury-select.component';

@Component({
  selector: 'app-villa-detail-page',
  imports: [
    NgOptimizedImage,
    FormsModule,
    RouterLink,
    InrCurrencyPipe,
    QuoteSummaryComponent,
    LightboxModalComponent,
    PanoramaViewerComponent,
    GuestNumberStepperComponent,
    GuestAvailabilityCalendarComponent,
    LuxurySelectComponent,
    QuoteSummaryComponent,
    RouterLink,
    InrCurrencyPipe,
  ],
  template: `
    <div class="mx-auto max-w-6xl px-4 py-8 pb-32 sm:px-6 lg:pb-16">
      @if (loading()) {
        <div class="space-y-6">
          <div class="h-10 w-2/3 animate-pulse rounded-xl bg-[#F2ECE4]"></div>
          <div class="h-80 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          <div class="grid gap-8 lg:grid-cols-3">
            <div class="h-64 animate-pulse rounded-2xl bg-[#F2ECE4] lg:col-span-2"></div>
            <div class="h-80 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          </div>
        </div>
      } @else if (loadError()) {
        <div
          class="rounded-2xl border border-[#B91C1C]/30 bg-red-50/70 p-8 text-center"
          role="alert"
          data-testid="villa-load-error"
        >
          <p class="font-medium text-[#B91C1C]">{{ loadError() }}</p>
          <button
            type="button"
            (click)="reloadDetail()"
            class="mt-4 rounded-full bg-[#1F3A32] px-5 py-2 text-xs font-semibold text-[#FAF8F5] hover:bg-[#162B25]"
          >
            Retry
          </button>
        </div>
      } @else if (detail(); as d) {
        <div>
          <div class="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div class="flex flex-wrap items-center gap-2 text-[#57534E]">
              <a [routerLink]="['/stays', citySlug(d.property.city)]" class="font-semibold text-[#1F3A32] hover:underline">
                ← All Villas in {{ d.property.city }}
              </a>
              <span>/</span>
              <span class="uppercase tracking-[0.14em] text-[#9A4E2A]">
                {{ d.property.city }}, {{ d.property.state }}
              </span>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                (click)="shareVilla()"
                data-testid="pdp-share-btn"
                class="inline-flex items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:border-[#1F3A32]"
              >
                Share Shortlist
              </button>
              <button
                type="button"
                (click)="createGroupVoteLink()"
                [disabled]="creatingShortlist()"
                data-testid="pdp-create-shortlist-btn"
                class="inline-flex items-center gap-1.5 rounded-full border border-[#1F3A32]/30 bg-[#F2ECE4] px-3.5 py-1.5 text-xs font-semibold text-[#1F3A32] transition hover:bg-[#1F3A32] hover:text-white disabled:opacity-50"
              >
                Group Vote Link
              </button>
              <button
                type="button"
                (click)="toggleWishlist()"
                data-testid="pdp-wishlist-btn"
                class="inline-flex items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:border-[#9A4E2A]"
              >
                <span [class.text-[#9A4E2A]]="isSaved()">{{ isSaved() ? '♥ Saved' : '♡ Save' }}</span>
              </button>
            </div>
          </div>

          <div class="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 class="font-display text-3xl font-semibold tracking-tight text-[#1C1917] sm:text-5xl">
                {{ d.property.name }}
              </h1>
              <p class="mt-1.5 text-sm text-[#57534E]">{{ d.property.address }}</p>
            </div>

            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="rounded-full bg-[#1F3A32] px-3 py-1 font-semibold text-[#FAF8F5]">
                ✓ Managed &amp; Verified
              </span>
              @if (reviewSummary(); as rev) {
                @if (rev.averageRating !== null && rev.reviewCount > 0) {
                  <span
                    class="tabular-nums rounded-full border border-[#1F3A32]/25 bg-white px-3 py-1 font-semibold text-[#1F3A32]"
                    data-testid="pdp-rating-badge"
                  >
                    ★ {{ rev.averageRating.toFixed(1) }} ({{ rev.reviewCount }} verified)
                  </span>
                }
              }
              @if (mountain().altitudeFormatted; as alt) {
                <span
                  class="tabular-nums rounded-full border border-[#9A4E2A]/35 bg-[#F2ECE4] px-3 py-1 font-semibold text-[#1C1917]"
                  data-testid="pdp-altitude-badge"
                >
                  {{ alt }}@if (mountain().regionGroup; as reg) { · {{ reg }} }
                </span>
              }
              <span class="rounded-full border border-[#E7E0D6] bg-white px-3 py-1 font-medium text-[#1C1917]">
                {{ d.property.bedroomCount }} Bedrooms
              </span>
              <span class="rounded-full border border-[#E7E0D6] bg-white px-3 py-1 font-medium text-[#1C1917]">
                Up to {{ d.property.maxGuests }} Guests
              </span>
            </div>
          </div>

          @if (d.media.length > 0) {
            <div
              class="relative mt-6"
              (mouseenter)="showcaseHovered.set(true)"
              (mouseleave)="showcaseHovered.set(false)"
            >
              <div
                class="grid gap-3"
                [class.sm:grid-cols-4]="secondaryBentoImages().length >= 3"
                [class.sm:grid-rows-2]="secondaryBentoImages().length >= 1"
                [class.sm:grid-cols-3]="secondaryBentoImages().length >= 1 && secondaryBentoImages().length <= 2"
              >
                @if (activeShowcaseItem(); as mainItem) {
                  <div
                    class="group relative w-full overflow-hidden rounded-2xl bg-[#1C1917]"
                    [class.sm:col-span-2]="secondaryBentoImages().length >= 1"
                    [class.sm:row-span-2]="secondaryBentoImages().length >= 1"
                    [class.h-64]="true"
                    [class.sm:h-[380px]]="true"
                  >
                    @if (mainItem.mediaType === 'PANORAMA_360') {
                      <app-panorama-viewer
                        [imageUrl]="safeMediaUrl(mainItem.cdnUrl)"
                        [caption]="mainItem.caption || d.property.name"
                        data-testid="pdp-360-stage"
                        class="block h-full w-full"
                      />
                    } @else if (mainItem.mediaType === 'VIDEO' && !catalogStore.isSaveDataPreferred()) {
                      <button
                        type="button"
                        (click)="openLightboxById(mainItem.id)"
                        [attr.aria-label]="'Open video of ' + d.property.name"
                        data-testid="pdp-video-stage"
                        class="relative block h-full w-full text-left focus:outline-none focus:ring-2 focus:ring-[#1F3A32]"
                      >
                        <video
                          [src]="safeMediaUrl(mainItem.cdnUrl)"
                          [poster]="heroPosterUrl() || ''"
                          autoplay
                          muted
                          loop
                          playsinline
                          preload="metadata"
                          class="h-full w-full object-cover"
                        ></video>
                      </button>
                    } @else {
                      <button
                        type="button"
                        (click)="openLightboxById(mainItem.id)"
                        [attr.aria-label]="'Open photo 1 of ' + d.property.name"
                        class="group relative block h-full w-full bg-[#F2ECE4] text-left focus:outline-none focus:ring-2 focus:ring-[#1F3A32]"
                      >
                        <img
                          [ngSrc]="safeMediaUrl(mainItem.cdnUrl)"
                          [alt]="mainItem.caption || d.property.name"
                          width="1200"
                          height="900"
                          [sizes]="secondaryBentoImages().length >= 1 ? '(max-width: 640px) 100vw, 50vw' : '100vw'"
                          priority
                          class="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                        />
                      </button>
                    }

                    @if (showcaseItems().length > 1) {
                      <div
                        class="pointer-events-none absolute bottom-3 left-3 z-10 flex items-center gap-1"
                        aria-hidden="true"
                        data-testid="pdp-mini-dots"
                      >
                        @for (item of showcaseItems().slice(0, 7); track item.id; let idx = $index) {
                          <span
                            class="h-1 rounded-full transition-all duration-300"
                            [class.w-3.5]="activeShowcaseIndex() === idx"
                            [class.bg-white/95]="activeShowcaseIndex() === idx"
                            [class.w-1]="activeShowcaseIndex() !== idx"
                            [class.bg-white/45]="activeShowcaseIndex() !== idx"
                          ></span>
                        }
                      </div>
                    }
                  </div>
                }

                @for (item of secondaryBentoImages(); track item.id; let idx = $index) {
                  <button
                    type="button"
                    (click)="openLightboxById(item.id)"
                    [attr.aria-label]="'Open photo ' + (idx + 2) + ' of ' + d.property.name"
                    class="group relative block h-44 w-full overflow-hidden rounded-2xl bg-[#F2ECE4] text-left focus:outline-none focus:ring-2 focus:ring-[#1F3A32] sm:h-[184px]"
                  >
                    <img
                      [ngSrc]="safeMediaUrl(item.cdnUrl)"
                      [alt]="item.caption || d.property.name"
                      width="1200"
                      height="900"
                      sizes="(max-width: 640px) 50vw, 25vw"
                      class="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                    />
                  </button>
                }
              </div>

              <button
                type="button"
                (click)="openLightbox(0)"
                data-testid="pdp-view-all-photos-btn"
                class="absolute bottom-3 right-3 z-10 rounded-full border border-white/40 bg-[#FAF8F5]/90 px-4 py-1.5 text-xs font-semibold text-[#1C1917] shadow-md backdrop-blur-md transition hover:bg-white"
              >
                View All ({{ d.media.length }})
              </button>
            </div>
          }

          <div class="mt-8 grid gap-8 lg:grid-cols-3">
            <div class="space-y-8 lg:col-span-2">
              <section class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="pdp-transparency-grid">
                @for (fact of transparencyFacts(); track fact.label) {
                  <div class="flex items-start gap-3 rounded-2xl border border-[#E7E0D6] bg-white p-3.5">
                    <svg class="mt-0.5 h-4 w-4 shrink-0 text-[#1F3A32]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" [attr.d]="fact.iconPath" />
                    </svg>
                    <div class="min-w-0">
                      <p class="eyebrow-luxury text-[10px]">{{ fact.label }}</p>
                      <p class="mt-1 text-xs font-semibold leading-snug text-[#1C1917]">{{ fact.value }}</p>
                    </div>
                  </div>
                }
              </section>

              <section>
                <div class="flex items-baseline justify-between gap-2">
                  <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Select Entire Villa or Room</h2>
                  <span class="text-xs text-[#57534E]">Live Leaf-Unit Availability</span>
                </div>
                <div class="mt-3 space-y-3">
                  @for (unit of d.units; track unit.id) {
                    <button
                      type="button"
                      (click)="selectUnit(unit)"
                      [disabled]="!isUnitAvailable(unit.id) || isUnitOverCapacity(unit)"
                      [attr.data-testid]="unit.unitType === 'ENTIRE_VILLA' ? 'unit-option-entire-villa' : 'unit-option-room-' + unit.id"
                      class="w-full rounded-2xl border p-4 text-left transition"
                      [class.border-[#1F3A32]]="selectedUnitId() === unit.id"
                      [class.bg-[#F2ECE4]/75]="selectedUnitId() === unit.id"
                      [class.ring-1]="selectedUnitId() === unit.id"
                      [class.ring-[#1F3A32]]="selectedUnitId() === unit.id"
                      [class.border-[#E7E0D6]]="selectedUnitId() !== unit.id"
                      [class.bg-white]="selectedUnitId() !== unit.id"
                      [class.opacity-50]="!isUnitAvailable(unit.id) || isUnitOverCapacity(unit)"
                    >
                      <div class="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <div class="flex items-center gap-2">
                            <span class="rounded-full bg-[#FAF8F5] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#57534E] border border-[#E7E0D6]">
                              {{ unit.unitType === 'ENTIRE_VILLA' ? 'Entire Estate' : 'Private Suite' }}
                            </span>
                            @if (selectedUnitId() === unit.id) {
                              <span class="text-[11px] font-semibold text-[#1F3A32]">● Selected</span>
                            }
                          </div>
                          <p class="mt-1.5 font-display text-xl font-semibold text-[#1C1917]">{{ unit.name }}</p>
                          <p class="mt-0.5 text-xs text-[#57534E]">
                            Base {{ unit.baseGuests }} guests (max {{ unit.maxGuests }})
                            @if (isUnitOverCapacity(unit)) {
                              · <span class="font-semibold text-[#B45309]">Fits up to {{ unit.maxGuests }} guests</span>
                            } @else if (!isUnitAvailable(unit.id)) {
                              · <span class="font-semibold text-[#B91C1C]">Unavailable for selected dates</span>
                            } @else {
                              · <span class="font-semibold text-[#166534]">Available</span>
                            }
                          </p>
                        </div>
                        <div class="tabular-nums text-right">
                          <p class="text-base font-semibold text-[#1C1917]">{{ unit.weekdayPrice | inr }} <span class="text-xs font-normal text-[#57534E]">/ night</span></p>
                          <p class="text-[11px] text-[#57534E]">Weekend {{ unit.weekendPrice | inr }}</p>
                        </div>
                      </div>
                    </button>
                  }
                </div>
              </section>

              @if (d.mealPlans.length > 0) {
                <section class="rounded-2xl border border-[#E7E0D6] bg-white p-5">
                  <p class="eyebrow-luxury text-[#9A4E2A]">Home-Style Dining</p>
                  <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Culinary &amp; Meal Packages</h2>
                  <p class="mt-1 text-xs text-[#57534E]">
                    Prepared fresh in-villa — Pahadi home-style &amp; multi-cuisine Veg, Non-Veg &amp; Jain packages. Select a meal plan in the booking widget or pick a package below.
                  </p>
                  <div class="mt-4 grid gap-3 sm:grid-cols-2">
                    @for (plan of d.mealPlans; track plan.id) {
                      <button
                        type="button"
                        (click)="chooseMealPlanCard(plan)"
                        class="rounded-xl border p-3.5 text-left transition"
                        [class.border-[#1F3A32]]="selectedMealPlanId === plan.id"
                        [class.bg-[#F2ECE4]/60]="selectedMealPlanId === plan.id"
                        [class.border-[#E7E0D6]]="selectedMealPlanId !== plan.id"
                        [class.bg-[#FAF8F5]]="selectedMealPlanId !== plan.id"
                      >
                        <div class="flex items-center justify-between gap-2">
                          <p class="text-sm font-semibold text-[#1C1917]">{{ plan.name }}</p>
                          <span class="text-[11px] font-semibold text-[#1F3A32]">
                            {{ selectedMealPlanId === plan.id ? 'Selected' : 'Select' }}
                          </span>
                        </div>
                        <p class="tabular-nums mt-1.5 text-xs text-[#57534E]">
                          Veg {{ plan.vegAdultPrice | inr }} · Non-Veg {{ plan.nonVegAdultPrice | inr }} · Jain {{ plan.jainAdultPrice | inr }} · Child {{ plan.childPrice | inr }}
                        </p>
                      </button>
                    }
                  </div>
                </section>
              }

              <section>
                <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Estate Amenities</h2>
                <div class="mt-3 flex flex-wrap gap-2">
                  @for (amenity of d.property.amenities; track amenity) {
                    <span class="rounded-full border border-[#E7E0D6] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1C1917]">
                      {{ amenity }}
                    </span>
                  }
                </div>
              </section>

              <section class="rounded-2xl border border-[#E7E0D6] bg-white p-5">
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p class="eyebrow-luxury text-[#9A4E2A]">Location &amp; Travel Time</p>
                    <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Arrival &amp; Mountain Access</h2>
                    <p class="mt-1 text-xs text-[#57534E]">{{ d.property.address }}</p>
                  </div>
                  @if (d.property.latitude !== null && d.property.longitude !== null) {
                    <a
                      [href]="'https://maps.google.com/?q=' + d.property.latitude + ',' + d.property.longitude"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="rounded-full border border-[#1F3A32] px-4 py-2 text-xs font-semibold text-[#1F3A32] transition hover:bg-[#1F3A32] hover:text-white"
                    >
                      Open in Google Maps ↗
                    </a>
                  }
                </div>
                @if (mountain().nearestHubDrive || mountain().roadAccess) {
                  <div class="mt-4 grid gap-3 border-t border-[#E7E0D6] pt-4 text-xs sm:grid-cols-2" data-testid="pdp-travel-time">
                    @if (mountain().nearestHubDrive; as drive) {
                      <div class="rounded-xl bg-[#FAF8F5] px-3.5 py-2.5">
                        <p class="eyebrow-luxury text-[10px]">Nearest Metro / Rail / Air Drive</p>
                        <p class="mt-1 font-medium text-[#1C1917]">{{ drive }}</p>
                      </div>
                    }
                    @if (mountain().roadAccess; as road) {
                      <div class="rounded-xl bg-[#FAF8F5] px-3.5 py-2.5">
                        <p class="eyebrow-luxury text-[10px]">Road Access &amp; Parking</p>
                        <p class="mt-1 font-medium text-[#1C1917]">{{ road }}</p>
                      </div>
                    }
                  </div>
                }
              </section>

              @if (reviewsPage(); as rp) {
                @if (rp.summary; as rpSummary) {
                  <section class="rounded-2xl border border-[#E7E0D6] bg-white p-5" data-testid="pdp-reviews-section">
                    <div class="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <p class="eyebrow-luxury text-[#9A4E2A]">Verified Guest Feedback</p>
                        <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">
                          @if (rpSummary.averageRating !== null) {
                            ★ {{ rpSummary.averageRating.toFixed(1) }} · {{ rpSummary.reviewCount }} Verified Stay{{ rpSummary.reviewCount === 1 ? '' : 's' }}
                          } @else {
                            Verified Guest Reviews
                          }
                        </h2>
                      </div>
                      <span class="text-[11px] font-medium text-[#57534E]">Confirmed checkouts only</span>
                    </div>

                    @if (rpSummary.reviewCount > 0) {
                      <div class="mt-4 grid gap-3 border-t border-[#E7E0D6] pt-4 text-xs sm:grid-cols-4">
                        @for (cat of reviewCategoryRows(); track cat.label) {
                          <div class="rounded-xl bg-[#FAF8F5] px-3 py-2.5">
                            <div class="flex items-center justify-between font-medium text-[#1C1917]">
                              <span>{{ cat.label }}</span>
                              <span class="tabular-nums font-semibold text-[#1F3A32]">{{ cat.score.toFixed(1) }}</span>
                            </div>
                            <svg viewBox="0 0 100 6" preserveAspectRatio="none" class="mt-1.5 h-1.5 w-full overflow-hidden rounded-full" aria-hidden="true">
                              <rect width="100" height="6" rx="3" fill="#E7E0D6" />
                              <rect [attr.width]="(cat.score / 5) * 100" height="6" rx="3" fill="#1F3A32" />
                            </svg>
                          </div>
                        }
                      </div>
                    }

                    @if ((rp.reviews || []).length > 0) {
                      <div class="mt-4 grid gap-3 sm:grid-cols-2">
                        @for (rev of (rp.reviews || []).slice(0, 4); track rev.id) {
                          <article class="rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-3.5 text-xs" data-testid="pdp-review-card">
                            <div class="flex items-center justify-between gap-2">
                              <span class="font-semibold text-[#1C1917]">{{ rev.guestDisplayName }}</span>
                              <span class="tabular-nums font-semibold text-[#1F3A32]">★ {{ rev.overallRating }}.0</span>
                            </div>
                            @if (rev.stayMonth) {
                              <p class="mt-0.5 text-[10px] uppercase tracking-wider text-[#57534E]">Verified Stay · {{ rev.stayMonth }}</p>
                            }
                            <p class="mt-2 leading-relaxed text-[#1C1917]/90">{{ rev.comment }}</p>
                          </article>
                        }
                      </div>
                    } @else {
                      <p class="mt-3 text-xs text-[#57534E]">Be the first verified guest to review this sanctuary after your stay.</p>
                    }
                  </section>
                }
              }

              <section class="rounded-2xl border border-[#E7E0D6] bg-white p-5" data-testid="pdp-cancellation-timeline">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Cancellation Tiers &amp; House Rules</h2>
                  @if (policyEntries().length > 0) {
                    <button
                      type="button"
                      (click)="rulesExpanded.set(!rulesExpanded())"
                      data-testid="pdp-house-rules-toggle"
                      class="rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-3.5 py-1.5 text-xs font-semibold text-[#1F3A32] transition hover:border-[#1F3A32]"
                    >
                      {{ rulesExpanded() ? 'Hide House Rules' : 'View House Rules (' + policyEntries().length + ')' }}
                    </button>
                  }
                </div>

                <div class="mt-4 grid gap-2 text-xs sm:grid-cols-3">
                  <div class="rounded-xl border border-[#166534]/25 bg-emerald-50/70 p-3">
                    <p class="font-semibold text-[#166534]">&gt; 14 Days Prior</p>
                    <p class="mt-0.5 text-[#1C1917]">100% Refundable</p>
                  </div>
                  <div class="rounded-xl border border-[#B45309]/25 bg-[#FEF3C7]/70 p-3">
                    <p class="font-semibold text-[#B45309]">7–14 Days Prior</p>
                    <p class="mt-0.5 text-[#1C1917]">50% Refundable</p>
                  </div>
                  <div class="rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-3">
                    <p class="font-semibold text-[#57534E]">&lt; 7 Days Prior</p>
                    <p class="mt-0.5 text-[#1C1917]">Non-Refundable</p>
                  </div>
                </div>

                @if (rulesExpanded() && policyEntries().length > 0) {
                  <div class="mt-4 grid gap-2 border-t border-[#E7E0D6] pt-4 text-xs sm:grid-cols-2" data-testid="pdp-house-rules-panel">
                    @for (p of policyEntries(); track p.label) {
                      <div class="rounded-xl bg-[#FAF8F5] px-3 py-2">
                        <span class="font-semibold text-[#1C1917]">{{ p.label }}:</span>
                        <span class="ml-1 text-[#57534E]">{{ p.value }}</span>
                      </div>
                    }
                  </div>
                }
                <p class="mt-3 text-xs text-[#57534E]">
                  Government photo ID (Aadhaar, Passport, Driving License, or Voter ID) is mandatory for all adult guests prior to check-in.
                </p>
              </section>
            </div>

            <aside class="h-fit rounded-2xl border border-[#E7E0D6] bg-white p-5 shadow-luxury lg:sticky lg:top-20">
              <div class="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h3 class="font-display text-2xl font-semibold text-[#1C1917]">Your Stay Quote</h3>
                  @if (quote(); as q) {
                    <p class="tabular-nums text-xs text-[#57534E]">
                      {{ q.nights }} {{ q.nights === 1 ? 'night' : 'nights' }} · {{ q.adults + q.children }} guests
                    </p>
                  }
                </div>
                @if (perPersonTotal(); as split) {
                  <span
                    class="tabular-nums rounded-full bg-[#F2ECE4] px-3 py-1 text-[11px] font-semibold text-[#1F3A32]"
                    data-testid="pdp-per-person-split"
                  >
                    ~{{ split | inr:0 }} / guest
                  </span>
                }
              </div>

              <div class="mt-4">
                <div class="flex items-center justify-between">
                  <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Stay Dates</span>
                  <span class="tabular-nums text-[11px] font-semibold text-[#1F3A32]">
                    {{ stayNightsLabel() }}
                  </span>
                </div>
                <button
                  type="button"
                  (click)="calendarOpen.set(true)"
                  data-testid="pdp-open-calendar-btn"
                  [attr.aria-label]="'Select check-in and check-out dates: ' + formatDateLabel(checkIn) + ' to ' + formatDateLabel(checkOut)"
                  class="mt-1.5 flex w-full scroll-mt-24 items-center justify-between gap-2.5 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2.5 text-left transition hover:border-[#1F3A32]"
                >
                  <div class="grid min-w-0 flex-1 grid-cols-2 gap-2.5">
                    <div class="min-w-0">
                      <span class="block whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                        Check-in
                      </span>
                      <span
                        data-testid="pdp-checkin-display"
                        class="tabular-nums mt-0.5 block truncate text-xs font-semibold text-[#1C1917]"
                      >
                        {{ formatDateLabel(checkIn) }}
                      </span>
                    </div>
                    <div class="min-w-0 border-l border-[#E7E0D6] pl-2.5">
                      <span class="block whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                        Check-out
                      </span>
                      <span
                        data-testid="pdp-checkout-display"
                        class="tabular-nums mt-0.5 block truncate text-xs font-semibold text-[#1C1917]"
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

              <div class="mt-3 grid grid-cols-3 gap-1.5">
                <app-guest-number-stepper
                  [value]="adults"
                  (valueChange)="adults = $event; onGuestCountsChanged()"
                  [min]="1"
                  [max]="20"
                  label="Adults"
                  ariaLabel="Adults"
                  inputId="pdp-adults"
                  name="adults"
                  inputTestId="pdp-adults-input"
                />
                <app-guest-number-stepper
                  [value]="children"
                  (valueChange)="children = $event; onGuestCountsChanged()"
                  [min]="0"
                  [max]="12"
                  label="Children"
                  ariaLabel="Children"
                  inputId="pdp-children"
                  name="children"
                  inputTestId="pdp-children-input"
                />
                <app-guest-number-stepper
                  [value]="pets"
                  (valueChange)="pets = $event"
                  [min]="0"
                  [max]="10"
                  label="Pets"
                  ariaLabel="Pets"
                  inputId="pdp-pets"
                  name="pets"
                  inputTestId="pdp-pets-input"
                />
              </div>

              <div class="mt-3">
                <label for="pdp-guest-state" class="block text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                  Billing State (GST)
                </label>
                <div class="mt-1">
                  <app-luxury-select
                    [value]="guestState"
                    (valueChange)="guestState = $event; scheduleQuoteRefresh()"
                    [options]="guestStateOptions"
                    ariaLabel="Billing state for GST"
                    inputId="pdp-guest-state"
                    triggerTestId="pdp-guest-state-select"
                    size="sm"
                  />
                </div>
              </div>

              @if (d.mealPlans.length > 0) {
                <div class="mt-4">
                  <label for="pdp-meal-plan" class="block text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">Meal Plan</label>
                  <div class="mt-1">
                    <app-luxury-select
                      [value]="selectedMealPlanId"
                      (valueChange)="selectedMealPlanId = $event; onMealPlanChanged()"
                      [options]="mealPlanOptions()"
                      ariaLabel="Select meal plan"
                      inputId="pdp-meal-plan"
                      triggerTestId="meal-plan-toggle"
                      size="sm"
                    />
                  </div>
                </div>

                @if (selectedMealPlanId) {
                  <div class="mt-2.5 grid grid-cols-3 gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-2.5 text-[11px]">
                    <app-guest-number-stepper
                      [value]="vegAdults"
                      (valueChange)="vegAdults = $event; scheduleQuoteRefresh()"
                      [min]="0"
                      [max]="20"
                      label="Veg"
                      ariaLabel="Vegetarian adults"
                      inputId="pdp-veg"
                      name="vegAdults"
                      inputTestId="pdp-veg-adults"
                    />
                    <app-guest-number-stepper
                      [value]="nonVegAdults"
                      (valueChange)="nonVegAdults = $event; scheduleQuoteRefresh()"
                      [min]="0"
                      [max]="20"
                      label="Non-Veg"
                      ariaLabel="Non-vegetarian adults"
                      inputId="pdp-nonveg"
                      name="nonVegAdults"
                      inputTestId="pdp-nonveg-adults"
                    />
                    <app-guest-number-stepper
                      [value]="jainAdults"
                      (valueChange)="jainAdults = $event; scheduleQuoteRefresh()"
                      [min]="0"
                      [max]="20"
                      label="Jain"
                      ariaLabel="Jain adults"
                      inputId="pdp-jain"
                      name="jainAdults"
                      inputTestId="pdp-jain-adults"
                    />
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
                  class="flex-1 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2 text-xs uppercase"
                />
                <button
                  type="button"
                  (click)="refreshQuote()"
                  data-testid="coupon-apply-btn"
                  class="rounded-xl border border-[#E7E0D6] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] transition hover:border-[#1F3A32]"
                >
                  Apply
                </button>
              </div>

              @if (quoteError()) {
                <div class="mt-3 rounded-xl bg-red-50 p-2.5 text-xs text-[#B91C1C]" data-testid="quote-error-banner">
                  {{ quoteError() }}
                </div>
              }

              @if (quoteLoading()) {
                <div class="mt-4 space-y-2.5 border-t border-[#E7E0D6] pt-4">
                  <div class="h-4 animate-pulse rounded bg-[#F2ECE4]"></div>
                  <div class="h-4 animate-pulse rounded bg-[#F2ECE4]"></div>
                  <div class="h-6 animate-pulse rounded bg-[#F2ECE4]"></div>
                </div>
              } @else if (quote(); as q) {
                <app-quote-summary [quote]="q" testId="quote-breakdown" />
              }

              @if (storefrontConfig.onlinePaymentsEnabled()) {
                <button
                  type="button"
                  (click)="proceedToPay()"
                  [disabled]="submitting() || !quote()?.unitAvailable"
                  data-testid="proceed-to-pay-btn"
                  class="mt-5 w-full rounded-full bg-[#1F3A32] py-3 text-sm font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] disabled:opacity-50"
                >
                  {{ submitting() ? 'Preparing Checkout...' : 'Proceed to Pay' }}
                </button>

                <a
                  [href]="whatsappConciergeUrl()"
                  target="_blank"
                  rel="noopener"
                  data-testid="whatsapp-concierge-btn"
                  class="mt-2.5 block w-full rounded-full border border-[#0D6B61] py-2.5 text-center text-xs font-semibold text-[#0D6B61] transition hover:bg-[#0D6B61]/10"
                >
                  Chat with Villa Concierge
                </a>
              } @else {
                <a
                  [href]="whatsappConciergeUrl()"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="whatsapp-concierge-btn"
                  class="mt-5 block w-full rounded-full bg-[#1F3A32] py-3 text-center text-sm font-semibold text-[#FAF8F5] transition hover:bg-[#162B25]"
                >
                  Book via WhatsApp Concierge
                </a>
                <p class="mt-2 text-center text-[11px] leading-relaxed text-[#57534E]" data-testid="pdp-whatsapp-only-note">
                  @if (quote()?.unitAvailable === false) {
                    Selected unit is unavailable for these dates — message Concierge for alternate rooms or dates.
                  } @else {
                    No card required online · Confirm directly with our Concierge via WhatsApp &amp; UPI / Bank Transfer.
                  }
                </p>
              }
            </aside>
          </div>
        </div>

        <app-lightbox-modal
          [(open)]="lightboxOpen"
          [(activeIndex)]="lightboxIndex"
          [media]="d.media"
          [propertyName]="d.property.name"
        />

        @defer (when calendarOpen(); prefetch on idle) {
          <app-guest-availability-calendar
            [(open)]="calendarOpen"
            [checkIn]="checkIn"
            [checkOut]="checkOut"
            [availabilityDays]="calendarDays()"
            (dateRangeSelected)="onCalendarRangeSelected($event)"
          />
        }

        <div class="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-[#E7E0D6] bg-[#FAF8F5]/95 px-4 py-3 shadow-lg backdrop-blur-md lg:hidden">
          <div class="min-w-0">
            @if (quote(); as q) {
              <p class="tabular-nums truncate text-sm font-semibold text-[#1C1917]">{{ q.totalPayable | inr }}</p>
              <p class="tabular-nums truncate text-[11px] text-[#57534E]">
                {{ q.nights }} nights
                @if (perPersonTotal(); as split) {
                  · ~{{ split | inr:0 }}/guest
                }
              </p>
            } @else {
              <p class="truncate text-xs font-semibold text-[#1C1917]">{{ d.property.name }}</p>
            }
          </div>
          <div class="flex shrink-0 items-center gap-2">
            @if (storefrontConfig.onlinePaymentsEnabled()) {
              <a
                [href]="whatsappConciergeUrl()"
                target="_blank"
                rel="noopener"
                aria-label="WhatsApp Concierge"
                class="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#0D6B61] bg-white text-xs font-bold text-[#0D6B61]"
              >
                WA
              </a>
              <button
                type="button"
                (click)="proceedToPay()"
                [disabled]="submitting() || !quote()?.unitAvailable"
                data-testid="mobile-reserve-btn"
                class="rounded-full bg-[#1F3A32] px-5 py-2.5 text-xs font-semibold text-[#FAF8F5] disabled:opacity-50"
              >
                Reserve
              </button>
            } @else {
              <a
                [href]="whatsappConciergeUrl()"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="mobile-whatsapp-reserve-btn"
                class="rounded-full bg-[#1F3A32] px-5 py-2.5 text-xs font-semibold text-[#FAF8F5]"
              >
                Book on WhatsApp
              </a>
            }
          </div>
        </div>
      } @else {
        <div class="rounded-2xl border border-[#E7E0D6] bg-white p-10 text-center">
          <p class="font-display text-2xl font-semibold text-[#1C1917]">Villa not found.</p>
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
  private readonly platformId = inject(PLATFORM_ID);
  private readonly toast = inject(ToastService);
  private readonly transferState = inject(TransferState);
  private readonly destroyRef = inject(DestroyRef);
  readonly catalogStore = inject(GuestCatalogStoreService);
  private readonly shortlistStore = inject(GuestShortlistStoreService);
  readonly storefrontConfig = inject(StorefrontConfigService);
  private readonly telemetry = inject(WebVitalsTelemetryService);

  private readonly detailTrigger$ = new Subject<boolean>();
  private readonly quoteTrigger$ = new Subject<boolean>();
  private lastLoadedSlug: string | null = null;

  readonly gstStates = ['Uttarakhand', 'Maharashtra', 'Delhi', 'Karnataka', 'Uttar Pradesh', 'Haryana', 'Gujarat'];
  readonly guestStateOptions: LuxurySelectOption<string | null>[] = [
    { value: null, label: 'Same as Property State (CGST + SGST)' },
    ...this.gstStates.map((st) => ({ value: st, label: st })),
  ];
  readonly mealPlanOptions = computed<LuxurySelectOption<string | null>[]>(() => [
    { value: null, label: 'Room Only (No Meals)' },
    ...(this.detail()?.mealPlans ?? []).map((plan) => ({
      value: plan.id,
      label: plan.name,
      hint: `Veg ${formatInr(plan.vegAdultPrice)}`,
    })),
  ]);

  readonly slug = input.required<string>();
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly detail = signal<PublicPropertyDetailDto | null>(null);
  readonly reviewsPage = signal<PropertyReviewsPageDto | null>(null);
  readonly calendarDays = signal<AvailabilityDayDto[]>([]);
  readonly calendarOpen = signal(false);
  readonly creatingShortlist = signal(false);
  readonly selectedUnitId = signal<string | null>(null);
  readonly quote = signal<BookingQuoteResponse | null>(null);
  readonly quoteLoading = signal(false);
  readonly quoteError = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly lightboxOpen = signal(false);
  readonly lightboxIndex = signal(0);
  readonly showcaseIndex = signal(0);
  readonly showcaseAutoPaused = signal(false);
  readonly showcaseHovered = signal(false);
  private requestedMediaType: string | null = null;
  readonly rulesExpanded = signal(false);

  readonly reviewSummary = computed(() => this.reviewsPage()?.summary ?? null);
  readonly reviewCategoryRows = computed(() => {
    const s = this.reviewSummary();
    if (!s || s.reviewCount === 0) return [];
    return [
      { label: 'Caretaker', score: s.caretakerAvg ?? 5 },
      { label: 'Cleanliness', score: s.cleanlinessAvg ?? 5 },
      { label: 'Wi-Fi', score: s.connectivityAvg ?? 4.5 },
      { label: 'Warmth', score: s.warmthAvg ?? 5 },
    ];
  });

  readonly showcaseItems = computed(() => this.detail()?.media ?? []);
  readonly bentoImages = computed(() => {
    const all = this.detail()?.media ?? [];
    const photos = all.filter((m) => (m.mediaType ?? 'IMAGE') === 'IMAGE');
    return photos.length > 0 ? photos : all.filter((m) => m.mediaType !== 'VIDEO');
  });
  readonly secondaryBentoImages = computed(() => this.bentoImages().slice(1, 5));
  readonly activeShowcaseIndex = computed(() => {
    const len = this.showcaseItems().length;
    if (len === 0) return 0;
    return ((this.showcaseIndex() % len) + len) % len;
  });
  readonly activeShowcaseItem = computed(() => {
    const items = this.showcaseItems();
    if (items.length === 0) return null;
    return items[this.activeShowcaseIndex()];
  });
  readonly heroPosterUrl = computed(() => {
    const first = this.bentoImages()[0];
    return first ? normalizeMediaUrl(first.cdnUrl) : null;
  });

  readonly mountain = computed(() => extractMountainMetadata(this.detail()?.property));

  readonly isSaved = computed(() => {
    const id = this.detail()?.property.id;
    return id ? this.shortlistStore.isSaved(id) : false;
  });

  readonly perPersonTotal = computed(() => {
    const q = this.quote();
    if (!q || q.totalPayable <= 0) return null;
    const guests = Math.max(1, (this.adults || 1) + (this.children || 0));
    return roundInr(Math.round(q.totalPayable / guests));
  });

  readonly policyEntries = computed(() => {
    const raw = this.detail()?.property.policies;
    if (!raw || typeof raw !== 'object') {
      return [];
    }
    const skip = new Set([
      'altitudeFt',
      'nearestHubDrive',
      'roadAccess',
      'heatingType',
      'powerBackup',
      'networkStrength',
      'regionGroup',
    ]);
    return Object.entries(raw)
      .filter(([key, value]) => !skip.has(key) && value !== null && value !== undefined && String(value).trim() !== '')
      .map(([key, value]) => ({
        label: key
          .replace(/([A-Z])/g, ' $1')
          .replace(/_/g, ' ')
          .replace(/^\w/, (c) => c.toUpperCase())
          .trim(),
        value: typeof value === 'boolean' ? (value ? 'Allowed' : 'Not Allowed') : String(value),
      }));
  });

  readonly transparencyFacts = computed(() => {
    const d = this.detail();
    if (!d) return [];
    const prop = d.property;
    const amenities = prop.amenities ?? [];
    const policies = (prop.policies ?? {}) as Record<string, unknown>;
    const meta = this.mountain();
    const connectivity = [meta.networkStrength, meta.powerBackup].filter(Boolean).join(' · ') || 'High-Speed Wi-Fi & Power Backup';
    const petPolicy =
      policies['petsPolicy']
        ? String(policies['petsPolicy'])
        : amenities.some((a) => /pet/i.test(a))
          ? 'Pet-Friendly Estate'
          : 'No Pets Permitted';
    const altitudeOrCheckin =
      [meta.altitudeFormatted, meta.nearestHubDrive].filter(Boolean).join(' · ') ||
      `${policies['checkInTime'] ?? '14:00 IST'} Check-in`;

    return [
      {
        label: 'Heating / Fireplace',
        value: meta.heatingType ?? 'Seasonal climate & heating',
        iconPath: 'M12 3c2 2.8 4 5.2 4 8a4 4 0 1 1-8 0c0-2 1.2-4 2.5-5.5.4 1.6 1.5 2.5 1.5 2.5S11 5.5 12 3Z',
      },
      {
        label: 'Road Access & Parking',
        value: meta.roadAccess ?? 'Private estate parking',
        iconPath: 'M3 17h18M5 17l2-7h10l2 7M7.5 17v2m9-2v2',
      },
      {
        label: 'Wi-Fi & Power Backup',
        value: connectivity,
        iconPath: 'M8.3 15a5.3 5.3 0 0 1 7.4 0M5.1 11.9a9.8 9.8 0 0 1 13.8 0M12 18.2h.01',
      },
      {
        label: 'Chef & Caretaker',
        value: 'Dedicated On-Site Caretaker & Home Cook',
        iconPath: 'M4 15h16a6 6 0 0 1-6 5h-4a6 6 0 0 1-6-5Zm8-9v4m-4-3v3m8-3v3',
      },
      {
        label: 'Pet Policy',
        value: petPolicy,
        iconPath: 'M12 13c-2.5 0-4.5 1.8-4.5 3.8 0 1.2 1 2 2.2 2h4.6c1.2 0 2.2-.8 2.2-2 0-2-2-3.8-4.5-3.8Z',
      },
      {
        label: 'Altitude & Access',
        value: altitudeOrCheckin,
        iconPath: 'm3 18 6-10 4 6 3-4 5 8H3Z',
      },
    ];
  });

  checkIn = '';
  checkOut = '';
  readonly safeMediaUrl = normalizeMediaUrl;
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
    const unitLabel = d?.units.find((u) => u.id === this.selectedUnitId())?.name;
    const unitNote = unitLabel ? ` (${unitLabel})` : '';
    const mealName = d?.mealPlans.find((m) => m.id === this.selectedMealPlanId)?.name;
    const mealNote = mealName ? ` with ${mealName}` : '';
    const couponNote = this.couponCode.trim() ? `, coupon ${this.couponCode.trim().toUpperCase()}` : '';
    const guests = Math.max(1, this.adults + this.children);
    const priceNote = q ? ` (Quoted total ${formatInr(q.totalPayable)})` : '';
    const text = `Hi, I'm interested in ${name}${unitNote} from ${this.checkIn} to ${this.checkOut} for ${guests} guests${mealNote}${couponNote}${priceNote}.`;
    return this.storefrontConfig.buildWhatsappUrl(text);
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
    this.requestedMediaType = q.get('media');
    if (isPlatformBrowser(this.platformId)) {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        this.showcaseAutoPaused.set(true);
      }
      const showcaseInterval = setInterval(() => {
        if (
          !this.showcaseAutoPaused() &&
          !this.showcaseHovered() &&
          !this.lightboxOpen() &&
          this.showcaseItems().length > 1
        ) {
          this.showcaseIndex.update((i) => (i + 1) % this.showcaseItems().length);
        }
      }, 5500);
      this.destroyRef.onDestroy(() => clearInterval(showcaseInterval));
    }

    this.detailTrigger$
      .pipe(
        switchMap((immediate) => (immediate ? of(0) : timer(250))),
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

    this.quoteTrigger$
      .pipe(
        switchMap((immediate) => (immediate ? of(0) : timer(250))),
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
      this.detailTrigger$.next(true);
    });
  }

  citySlug(city: string): string {
    return (city || 'all').trim().toLowerCase().replace(/\s+/g, '-');
  }

  openLightbox(index: number): void {
    this.lightboxIndex.set(index);
    this.lightboxOpen.set(true);
  }

  openLightboxById(mediaId: string): void {
    const all = this.detail()?.media ?? [];
    const idx = all.findIndex((m) => m.id === mediaId);
    this.openLightbox(idx >= 0 ? idx : 0);
  }

  shareVilla(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const url = window.location.href;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).then(
        () => this.toast.success('Shortlist link copied for your group.'),
        () => this.toast.info(`Share link: ${url}`),
      );
    } else {
      this.toast.info(`Share link: ${url}`);
    }
  }

  toggleWishlist(): void {
    const prop = this.detail()?.property;
    if (!prop) return;
    const added = this.shortlistStore.toggle(prop.id);
    if (added) {
      this.toast.success(`Saved ${prop.name} to your shortlist.`);
    } else {
      this.toast.info(`Removed ${prop.name} from saved stays.`);
    }
  }

  createGroupVoteLink(): void {
    const prop = this.detail()?.property;
    if (!prop || this.creatingShortlist()) return;
    const saved = this.shortlistStore.savedIds();
    const ids = saved.includes(prop.id) ? saved : [prop.id, ...saved];
    this.creatingShortlist.set(true);
    this.shortlistStore
      .createShortlist({
        title: `${prop.city} Family & Group Shortlist`,
        checkIn: this.checkIn || null,
        checkOut: this.checkOut || null,
        adults: this.adults || 2,
        children: this.children || 0,
        propertyIds: ids,
      })
      .subscribe({
        next: (list) => {
          this.creatingShortlist.set(false);
          this.toast.success('Group shortlist created — ready to share & vote!');
          void this.router.navigate(['/shortlist', list.shareToken]);
        },
        error: (err) => {
          this.creatingShortlist.set(false);
          this.toast.error(parseProblemError(err, 'Unable to create group vote link right now.').message);
        },
      });
  }

  onCalendarRangeSelected(range: { checkIn: string; checkOut: string }): void {
    if (!range.checkIn || !range.checkOut) {
      return;
    }
    this.checkIn = range.checkIn;
    this.checkOut = range.checkOut;
    this.onStayInputsChanged();
  }

  formatDateLabel(iso: string): string {
    return formatStayDateLabel(iso, 'Add date');
  }

  stayNightsLabel(): string {
    if (!this.checkIn || !this.checkOut || this.checkOut <= this.checkIn) {
      return 'Select dates';
    }
    const nights = diffDaysLocal(this.checkIn, this.checkOut);
    return `${nights} night${nights === 1 ? '' : 's'}`;
  }

  chooseMealPlanCard(plan: MealPlanDto): void {
    this.selectedMealPlanId = this.selectedMealPlanId === plan.id ? null : plan.id;
    this.onMealPlanChanged();
  }

  reloadDetail(): void {
    this.detailTrigger$.next(true);
  }

  onStayInputsChanged(): void {
    this.detailTrigger$.next(true);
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
    this.detailTrigger$.next(false);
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
    this.loadAvailabilityCalendar(unit.id);
    this.refreshQuote();
  }

  scheduleQuoteRefresh(): void {
    this.quoteTrigger$.next(false);
  }

  refreshQuote(): void {
    this.quoteTrigger$.next(true);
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
    return this.catalogStore.getPropertyDetailCached(this.slug(), params);
  }

  private handleDetailLoaded(data: PublicPropertyDetailDto): void {
    this.detail.set(data);
    this.loading.set(false);
    this.telemetry.trackFunnel('FUNNEL_PDP');
    if (this.requestedMediaType === '360') {
      const idx = data.media.findIndex((m) => m.mediaType === 'PANORAMA_360');
      this.showcaseIndex.set(idx >= 0 ? idx : 0);
      if (idx >= 0) this.showcaseAutoPaused.set(true);
      this.requestedMediaType = null;
    } else if (this.requestedMediaType === 'video') {
      const idx = data.media.findIndex((m) => m.mediaType === 'VIDEO');
      this.showcaseIndex.set(idx >= 0 ? idx : 0);
      this.requestedMediaType = null;
    } else {
      this.showcaseIndex.set(0);
    }
    this.seo.setLodgingBusinessSchema({
      name: data.property.name,
      description: `${data.property.name} in ${data.property.city}, ${data.property.state}`,
      city: data.property.city,
      state: data.property.state,
        address: data.property.address,
        url: `https://havenandhearth.in/villa/${encodeURIComponent(data.property.slug)}`,
        images: data.media
          .filter((m) => m.mediaType !== 'VIDEO')
          .map((m) => normalizeMediaUrl(m.cdnUrl))
          .filter((u) => u.length > 0),
      });
    const current = this.selectedUnitId();
    const stillValid =
      current && data.units.some((u) => u.id === current && this.isUnitAvailable(u.id));
    const chosen = stillValid
      ? data.units.find((u) => u.id === current) ?? null
      : data.units.find((u) => this.isUnitAvailable(u.id)) ?? data.units[0] ?? null;
    if (chosen) {
      this.selectedUnitId.set(chosen.id);
      this.loadAvailabilityCalendar(chosen.id);
      this.refreshQuote();
    } else {
      this.quote.set(null);
    }
    if (isPlatformBrowser(this.platformId)) {
      this.catalogStore
        .getPropertyReviews(data.property.slug)
        .pipe(catchError(() => of(null)))
        .subscribe((rev) => {
          if (rev) {
            this.reviewsPage.set(rev);
          }
        });
    }
  }

  private loadAvailabilityCalendar(unitId: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.catalogStore
      .getAvailabilityCalendar(this.slug(), unitId)
      .pipe(catchError(() => of(null)))
      .subscribe((cal) => {
        if (cal) {
          this.calendarDays.set(cal.days);
        }
      });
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
