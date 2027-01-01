import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatTabsModule } from '@angular/material/tabs';
import {
  CouponDto,
  DiscountType,
  InrCurrencyPipe,
  MealPlanDto,
  PropertyDto,
  PropertyMediaDto,
  PropertyMediaType,
  ToastService,
  UnitDto,
  UnitType,
  addDaysLocal,
  formatStayDateLabel,
  normalizeMediaUrl,
  parseProblemError,
  todayLocalIso,
} from '@homestay/shared-models';
import { Observable } from 'rxjs';
import { AdminApiService } from './admin-api.service';
import { GuestAvailabilityCalendarComponent } from '../guest/components/guest-availability-calendar.component';
import { GuestNumberStepperComponent } from '../guest/components/guest-number-stepper.component';
import { LuxuryFileDropzoneComponent } from '../../shared/ui/luxury-file-dropzone.component';
import { LuxurySelectComponent, LuxurySelectOption } from '../../shared/ui/luxury-select.component';

@Component({
  selector: 'app-admin-properties',
  imports: [
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    MatTabsModule,
    InrCurrencyPipe,
    LuxurySelectComponent,
    LuxuryFileDropzoneComponent,
    GuestAvailabilityCalendarComponent,
    GuestNumberStepperComponent,
  ],
  template: `
    <div class="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:py-8">
      <div class="border-b border-[#E7E0D6] pb-5">
        <p class="eyebrow-luxury text-[#9A4E2A]">Hospitality Portfolio Management</p>
        <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917] sm:text-4xl">Property Onboarding &amp; Catalog</h1>
        <p class="mt-1 text-sm text-[#57534E]">
          Configure villas, parent/child units, meal plans, R2 public media, and promotional coupons.
        </p>
      </div>

      @if (statusMessage()) {
        <div class="rounded-2xl border border-[#166534]/25 bg-emerald-50/80 px-4 py-3 text-sm text-[#166534]">
          {{ statusMessage() }}
        </div>
      }
      @if (errorMessage()) {
        <div class="rounded-2xl border border-[#B91C1C]/30 bg-red-50/80 px-4 py-3 text-sm text-[#B91C1C]" role="alert">
          {{ errorMessage() }}
        </div>
      }

      @if (loadingProperties()) {
        <div class="space-y-4">
          <div class="h-12 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          <div class="h-64 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
        </div>
      } @else {
        <mat-tab-group [selectedIndex]="activeTabIndex()" (selectedIndexChange)="activeTabIndex.set($event)">
          <mat-tab label="Properties">
            <div class="mt-5 grid gap-6 lg:grid-cols-2">
              <mat-card class="luxury-card min-w-0 p-5 sm:p-6">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="font-display text-2xl font-semibold text-[#1C1917]">{{ editingPropertyId() ? 'Edit Property' : 'Create Property' }}</h2>
                  @if (editingPropertyId()) {
                    <button mat-stroked-button type="button" (click)="cancelEditProperty()" class="!rounded-full">New Property</button>
                  }
                </div>
                <form (ngSubmit)="saveProperty()" class="mt-4 grid gap-3.5">
                  <div>
                    <label for="prop-owner-id" class="luxury-label">Owner UUID</label>
                    <input id="prop-owner-id" name="ownerId" [(ngModel)]="propForm.ownerId" required data-testid="prop-owner-id" class="luxury-input font-mono mt-1 w-full px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label for="prop-name" class="luxury-label">Property Name</label>
                    <input id="prop-name" name="propName" [(ngModel)]="propForm.name" required data-testid="prop-name" class="luxury-input mt-1 w-full px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label for="prop-slug" class="luxury-label">SEO Slug</label>
                    <input id="prop-slug" name="propSlug" [(ngModel)]="propForm.slug" required data-testid="prop-slug" class="luxury-input font-mono mt-1 w-full px-3 py-2 text-sm" />
                  </div>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label for="prop-city" class="luxury-label">City</label>
                      <input id="prop-city" name="propCity" [(ngModel)]="propForm.city" required class="luxury-input mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label for="prop-state" class="luxury-label">State</label>
                      <input id="prop-state" name="propState" [(ngModel)]="propForm.state" required class="luxury-input mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                  </div>
                  <div>
                    <label for="prop-address" class="luxury-label">Address</label>
                    <input id="prop-address" name="propAddress" [(ngModel)]="propForm.address" required class="luxury-input mt-1 w-full px-3 py-2 text-sm" />
                  </div>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label for="prop-commission" class="luxury-label">Commission %</label>
                      <input id="prop-commission" type="number" name="commissionPct" [(ngModel)]="propForm.commissionPct" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label for="prop-deposit" class="luxury-label">Security Deposit (₹)</label>
                      <input id="prop-deposit" type="number" name="deposit" [(ngModel)]="propForm.securityDepositDefault" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                  </div>
                  <div class="rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2">
                    <mat-checkbox name="gstRegistered" [(ngModel)]="propForm.gstRegistered">
                      Owner GST Registered (Section 52)
                    </mat-checkbox>
                  </div>
                  @if (propForm.gstRegistered) {
                    <div>
                      <label for="prop-gstin" class="luxury-label">GSTIN</label>
                      <input id="prop-gstin" name="gstin" [(ngModel)]="propForm.gstin" class="luxury-input font-mono mt-1 w-full px-3 py-2 text-sm uppercase" />
                    </div>
                  }
                  <button
                    mat-flat-button
                    color="primary"
                    type="submit"
                    [disabled]="saving()"
                    data-testid="prop-submit-btn"
                    class="!rounded-full"
                  >
                    {{ editingPropertyId() ? 'Update Property' : 'Save Property' }}
                  </button>
                </form>
              </mat-card>

              <mat-card class="luxury-card min-w-0 p-5 sm:p-6">
                <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Onboarded Properties ({{ properties().length }})</h2>
                <div class="mt-4 space-y-3">
                  @for (p of properties(); track p.id) {
                    <div
                      class="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5 transition"
                      [class.border-[#1F3A32]]="selectedPropertyId() === p.id"
                      [class.bg-[#F2ECE4]/55]="selectedPropertyId() === p.id"
                      [class.border-[#E7E0D6]]="selectedPropertyId() !== p.id"
                      [class.bg-[#FAF8F5]]="selectedPropertyId() !== p.id"
                    >
                      <div class="min-w-0">
                        <p class="font-semibold text-[#1C1917]">{{ p.name }}</p>
                        <p class="text-xs text-[#57534E]">
                          {{ p.city }}, {{ p.state }} · /villa/{{ p.slug }} ·
                          <span class="font-semibold" [class.text-[#166534]]="p.published" [class.text-[#B45309]]="!p.published">
                            {{ p.published ? 'LIVE' : 'DRAFT' }}
                          </span>
                        </p>
                      </div>
                      <div class="flex flex-wrap items-center gap-2">
                        <button mat-stroked-button type="button" (click)="selectProperty(p.id)" class="!rounded-full">Select</button>
                        <button mat-stroked-button type="button" (click)="editProperty(p)" class="!rounded-full">Edit</button>
                        <button mat-flat-button color="primary" type="button" (click)="togglePublish(p)" class="!rounded-full">
                          {{ p.published ? 'Unpublish' : 'Publish' }}
                        </button>
                      </div>
                    </div>
                  } @empty {
                    <p class="text-xs text-[#57534E]">No properties created yet.</p>
                  }
                </div>
              </mat-card>
            </div>
          </mat-tab>

          <mat-tab label="Units, Meals &amp; Media">
            <div class="mt-5 grid gap-6 lg:grid-cols-2">
              <mat-card class="luxury-card min-w-0 p-5 sm:p-6">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="font-display text-2xl font-semibold text-[#1C1917]">{{ editingUnitId() ? 'Edit Unit' : 'Add Unit' }}</h2>
                  @if (editingUnitId()) {
                    <button mat-stroked-button type="button" (click)="cancelEditUnit()" class="!rounded-full">New Unit</button>
                  }
                </div>
                <p class="mt-1 text-xs text-[#57534E]">Selected Property: <strong class="text-[#1C1917]">{{ selectedPropertyName() || 'None' }}</strong></p>
                <form (ngSubmit)="saveUnit()" class="mt-4 grid gap-3">
                  <div>
                    <label for="unit-type-select" class="luxury-label">Unit Type</label>
                    <div class="mt-1">
                      <app-luxury-select
                        [(value)]="unitForm.unitType"
                        [options]="unitTypeOptions"
                        ariaLabel="Unit Type"
                        inputId="unit-type-select"
                        triggerTestId="unit-type-select"
                        variant="white"
                      />
                    </div>
                  </div>
                  @if (unitForm.unitType === 'ROOM') {
                    <div>
                      <label for="unit-parent-select" class="luxury-label">Parent Entire Villa</label>
                      <div class="mt-1">
                        <app-luxury-select
                          [(value)]="unitForm.parentUnitId"
                          [options]="parentUnitOptions()"
                          ariaLabel="Parent Entire Villa"
                          inputId="unit-parent-select"
                          triggerTestId="unit-parent-select"
                          variant="white"
                        />
                      </div>
                    </div>
                  }
                  <div>
                    <label for="unit-name-input" class="luxury-label">Unit Name</label>
                    <input id="unit-name-input" name="unitName" [(ngModel)]="unitForm.name" required class="luxury-input mt-1 w-full px-3 py-2 text-sm" />
                  </div>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <app-guest-number-stepper
                      [(value)]="unitForm.baseGuests"
                      [min]="1"
                      [max]="24"
                      label="Base Guests"
                      ariaLabel="Base Guests"
                      inputId="unit-base-guests"
                      name="baseGuests"
                    />
                    <app-guest-number-stepper
                      [(value)]="unitForm.maxGuests"
                      [min]="1"
                      [max]="30"
                      label="Max Guests"
                      ariaLabel="Max Guests"
                      inputId="unit-max-guests"
                      name="maxGuests"
                    />
                  </div>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label for="unit-weekday-price" class="luxury-label">Weekday (₹)</label>
                      <input id="unit-weekday-price" type="number" name="weekdayPrice" [(ngModel)]="unitForm.weekdayPrice" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label for="unit-weekend-price" class="luxury-label">Weekend (₹)</label>
                      <input id="unit-weekend-price" type="number" name="weekendPrice" [(ngModel)]="unitForm.weekendPrice" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label for="unit-extra-price" class="luxury-label">Extra Guest (₹)</label>
                      <input id="unit-extra-price" type="number" name="extraGuestPrice" [(ngModel)]="unitForm.extraGuestPrice" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                  </div>
                  <button mat-flat-button color="primary" type="submit" [disabled]="!selectedPropertyId() || saving()" class="!rounded-full">
                    {{ editingUnitId() ? 'Update Unit' : 'Add Unit' }}
                  </button>
                </form>

                <div class="mt-4 space-y-2">
                  @for (u of units(); track u.id) {
                    <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2.5 text-xs">
                      <div class="tabular-nums">
                        <strong class="text-[#1C1917]">{{ u.name }}</strong> ({{ u.unitType }}) · {{ u.weekdayPrice | inr }} / {{ u.weekendPrice | inr }}
                        <span class="ml-1.5 text-[10px] font-semibold" [class.text-[#166534]]="u.active" [class.text-[#57534E]]="!u.active">
                          {{ u.active ? 'ACTIVE' : 'INACTIVE' }}
                        </span>
                      </div>
                      <div class="flex gap-1.5">
                        <button mat-stroked-button type="button" (click)="editUnit(u)" [disabled]="saving()" class="!rounded-full">Edit</button>
                        <button mat-stroked-button type="button" (click)="toggleUnitActive(u)" [disabled]="saving()" class="!rounded-full">
                          {{ u.active ? 'Disable' : 'Enable' }}
                        </button>
                      </div>
                    </div>
                  }
                </div>
              </mat-card>

              <mat-card class="luxury-card min-w-0 p-5 sm:p-6">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="font-display text-2xl font-semibold text-[#1C1917]">{{ editingMealPlanId() ? 'Edit Meal Plan' : 'Meal Plans &amp; R2 Public Media' }}</h2>
                  @if (editingMealPlanId()) {
                    <button mat-stroked-button type="button" (click)="cancelEditMealPlan()" class="!rounded-full">New Plan</button>
                  }
                </div>
                <form (ngSubmit)="saveMealPlan()" class="mt-4 grid gap-3.5">
                  <div>
                    <label for="meal-name-input" class="luxury-label">Meal Plan Name</label>
                    <input id="meal-name-input" name="mealName" [(ngModel)]="mealForm.name" class="luxury-input mt-1 w-full px-3 py-2 text-sm" />
                  </div>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label for="meal-veg-adult" class="luxury-label">Veg Adult (₹)</label>
                      <input id="meal-veg-adult" type="number" name="vegAdult" [(ngModel)]="mealForm.vegAdultPrice" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label for="meal-nv-adult" class="luxury-label">Non-Veg Adult (₹)</label>
                      <input id="meal-nv-adult" type="number" name="nonVegAdult" [(ngModel)]="mealForm.nonVegAdultPrice" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label for="meal-jain-adult" class="luxury-label">Jain Adult (₹)</label>
                      <input id="meal-jain-adult" type="number" name="jainAdult" [(ngModel)]="mealForm.jainAdultPrice" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label for="meal-child" class="luxury-label">Child (₹)</label>
                      <input id="meal-child" type="number" name="childPrice" [(ngModel)]="mealForm.childPrice" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                  </div>
                  <button mat-flat-button color="primary" type="submit" [disabled]="!selectedPropertyId() || saving()" class="!rounded-full">
                    {{ editingMealPlanId() ? 'Update Meal Plan' : 'Add Meal Plan' }}
                  </button>
                </form>

                <div class="mt-4 space-y-2 text-xs">
                  @for (mp of mealPlans(); track mp.id) {
                    <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2.5">
                      <span class="tabular-nums">
                        <strong>{{ mp.name }}</strong> · Veg {{ mp.vegAdultPrice | inr }} · NV {{ mp.nonVegAdultPrice | inr }} · Jain {{ mp.jainAdultPrice | inr }} · Child {{ mp.childPrice | inr }}
                      </span>
                      <div class="flex gap-1.5">
                        <button mat-stroked-button type="button" (click)="editMealPlan(mp)" [disabled]="saving()" class="!rounded-full">Edit</button>
                        <button mat-stroked-button type="button" (click)="toggleMealPlanActive(mp)" [disabled]="saving()" class="!rounded-full">
                          {{ mp.active ? 'Disable' : 'Enable' }}
                        </button>
                      </div>
                    </div>
                  }
                </div>

                <div class="mt-6 border-t border-[#E7E0D6] pt-5">
                  <div class="space-y-3">
                    <app-luxury-file-dropzone
                      inputId="media-file-input"
                      label="Upload Public R2 Media (Photo, 360°, Video)"
                      accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm"
                      hint="Drag & drop image, 360° equirectangular panorama, or MP4/WebM tour."
                      browseLabel="Choose Media"
                      inputTestId="media-file-input"
                      [selectedFile]="selectedFile()"
                      (fileSelected)="selectedFile.set($event)"
                    />
                    <div class="flex flex-wrap items-center gap-2">
                      <div class="w-44">
                        <app-luxury-select
                          [value]="mediaType"
                          (valueChange)="mediaType = $event; onMediaTypeChange($event)"
                          [options]="mediaTypeOptions"
                          ariaLabel="Media type"
                          triggerTestId="media-type-select"
                          size="sm"
                          variant="white"
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Caption"
                        [(ngModel)]="mediaCaption"
                        name="mediaCaption"
                        class="luxury-input flex-1 bg-white px-3 py-1.5 text-sm"
                      />
                      <label class="relative inline-flex cursor-pointer items-center gap-2 text-xs text-[#1C1917]">
                        <input
                          type="checkbox"
                          [(ngModel)]="mediaHero"
                          name="mediaHero"
                          [disabled]="mediaType !== 'IMAGE'"
                          class="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                        />
                        <span class="pointer-events-none flex h-4 w-4 shrink-0 items-center justify-center rounded border border-[#D6CDC0] bg-white transition peer-focus-visible:ring-2 peer-focus-visible:ring-[#1F3A32] peer-checked:border-[#1F3A32] peer-checked:bg-[#1F3A32] peer-disabled:opacity-45 peer-checked:[&_svg]:opacity-100">
                          <svg class="h-3 w-3 text-[#FAF8F5] opacity-0 transition-opacity" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
                            <path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                          </svg>
                        </span>
                        <span class="pointer-events-none">Hero</span>
                      </label>
                      <button
                        mat-stroked-button
                        type="button"
                        (click)="uploadMedia()"
                        [disabled]="!selectedPropertyId() || !selectedFile() || saving()"
                        class="!rounded-full"
                      >
                        Upload
                      </button>
                    </div>
                  </div>
                  <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    @for (m of media(); track m.id) {
                      <div class="rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-2.5 text-xs">
                        @if (m.mediaType === 'VIDEO') {
                          <video
                            [src]="safeMediaUrl(m.cdnUrl)"
                            controls
                            muted
                            playsinline
                            preload="metadata"
                            class="h-24 w-full rounded-lg bg-black object-cover"
                          ></video>
                        } @else {
                          <img [src]="safeMediaUrl(m.cdnUrl)" [alt]="m.caption || 'Property image'" class="h-24 w-full rounded-lg object-cover" />
                        }
                        <p class="mt-1.5 truncate font-medium text-[#1C1917]">{{ m.caption || m.r2Key }}</p>
                        <div class="mt-1.5 flex items-center justify-between gap-2">
                          <span class="text-[10px] font-semibold text-[#9A4E2A]">
                            {{ m.hero ? 'HERO IMAGE' : (m.mediaType === 'VIDEO' ? 'VIDEO TOUR · #' + m.displayOrder : (m.mediaType === 'PANORAMA_360' ? '360° TOUR · #' + m.displayOrder : 'Order #' + m.displayOrder)) }}
                          </span>
                          <div class="flex gap-1.5">
                            @if (!m.hero && m.mediaType === 'IMAGE') {
                              <button mat-stroked-button type="button" (click)="setHeroMedia(m)" [disabled]="saving()" class="!rounded-full">Make Hero</button>
                            }
                            <button mat-stroked-button color="warn" type="button" (click)="deleteMedia(m.id)" [disabled]="saving()" class="!rounded-full">Delete</button>
                          </div>
                        </div>
                      </div>
                    }
                  </div>
                </div>
              </mat-card>
            </div>
          </mat-tab>

          <mat-tab label="Promotional Coupons">
            <div class="mt-5 grid gap-6 lg:grid-cols-2">
              <mat-card class="luxury-card min-w-0 p-5 sm:p-6">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="font-display text-2xl font-semibold text-[#1C1917]">{{ editingCouponId() ? 'Edit Coupon' : 'Create Promotional Coupon' }}</h2>
                  @if (editingCouponId()) {
                    <button mat-stroked-button type="button" (click)="cancelEditCoupon()" class="!rounded-full">New Coupon</button>
                  }
                </div>
                <form (ngSubmit)="saveCoupon()" class="mt-4 grid gap-3.5">
                  <div>
                    <label for="coupon-code-input" class="luxury-label">Code</label>
                    <input id="coupon-code-input" name="couponCode" [(ngModel)]="couponForm.code" required class="luxury-input font-mono mt-1 w-full px-3 py-2 text-sm uppercase" />
                  </div>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label for="coupon-discount-type" class="luxury-label">Discount Type</label>
                      <div class="mt-1">
                        <app-luxury-select
                          [(value)]="couponForm.discountType"
                          [options]="discountTypeOptions"
                          ariaLabel="Discount Type"
                          inputId="coupon-discount-type"
                          triggerTestId="coupon-discount-type"
                          variant="white"
                        />
                      </div>
                    </div>
                    <div>
                      <label for="coupon-discount-value" class="luxury-label">Value</label>
                      <input id="coupon-discount-value" type="number" name="discountValue" [(ngModel)]="couponForm.discountValue" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                    </div>
                  </div>
                  <div>
                    <span class="luxury-label">Validity Window (From → Until)</span>
                    <button
                      type="button"
                      (click)="couponCalendarOpen.set(true)"
                      data-testid="coupon-dates-btn"
                      class="mt-1 flex w-full items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2 text-left transition hover:border-[#1F3A32]"
                    >
                      <div class="grid min-w-0 flex-1 grid-cols-2 gap-2">
                        <div class="min-w-0">
                          <span class="block text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">Valid From</span>
                          <span data-testid="coupon-from-display" class="tabular-nums block truncate text-xs font-semibold text-[#1C1917]">
                            {{ formatDateLabel(couponForm.validFromDate) }}
                          </span>
                        </div>
                        <div class="min-w-0 border-l border-[#E7E0D6] pl-2">
                          <span class="block text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">Valid Until</span>
                          <span data-testid="coupon-until-display" class="tabular-nums block truncate text-xs font-semibold text-[#1C1917]">
                            {{ formatDateLabel(couponForm.validUntilDate) }}
                          </span>
                        </div>
                      </div>
                      <svg class="h-4 w-4 shrink-0 text-[#1F3A32]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                      </svg>
                    </button>
                  </div>
                  <button mat-flat-button color="primary" type="submit" [disabled]="saving()" class="!rounded-full">
                    {{ editingCouponId() ? 'Update Coupon' : 'Save Coupon' }}
                  </button>
                </form>
              </mat-card>

              <mat-card class="luxury-card min-w-0 p-5 sm:p-6">
                <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Configured Coupons ({{ coupons().length }})</h2>
                <div class="mt-4 space-y-2 text-xs">
                  @for (c of coupons(); track c.id) {
                    <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-3">
                      <span class="tabular-nums">
                        <strong class="text-[#1C1917]">{{ c.code }}</strong> — {{ c.discountType === 'FLAT' ? (c.discountValue | inr) : c.discountValue + '%' }}
                        ({{ c.active ? 'ACTIVE' : 'PAUSED' }})
                      </span>
                      <div class="flex gap-1.5">
                        <button mat-stroked-button type="button" (click)="editCoupon(c)" class="!rounded-full">Edit</button>
                        <button mat-stroked-button type="button" (click)="toggleCouponActive(c)" class="!rounded-full">
                          {{ c.active ? 'Pause' : 'Activate' }}
                        </button>
                      </div>
                    </div>
                  }
                </div>
              </mat-card>
            </div>
          </mat-tab>
        </mat-tab-group>
      }
    </div>

    <app-guest-availability-calendar
      [(open)]="couponCalendarOpen"
      [(checkIn)]="couponForm.validFromDate"
      [(checkOut)]="couponForm.validUntilDate"
      [allowPast]="true"
      [maxMonthsAhead]="60"
    />
  `,
})
export class AdminPropertiesPageComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);

  readonly loadingProperties = signal(true);
  readonly properties = signal<PropertyDto[]>([]);
  readonly selectedPropertyId = signal<string | null>(null);
  readonly units = signal<UnitDto[]>([]);
  readonly mealPlans = signal<MealPlanDto[]>([]);
  readonly media = signal<PropertyMediaDto[]>([]);
  readonly coupons = signal<CouponDto[]>([]);
  readonly selectedFile = signal<File | null>(null);

  readonly editingPropertyId = signal<string | null>(null);
  readonly editingUnitId = signal<string | null>(null);
  readonly editingMealPlanId = signal<string | null>(null);
  readonly editingCouponId = signal<string | null>(null);

  readonly saving = signal(false);
  readonly statusMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  readonly entireVillaUnits = computed(() =>
    this.units().filter((u) => u.unitType === 'ENTIRE_VILLA'),
  );
  readonly selectedPropertyName = computed(
    () => this.properties().find((p) => p.id === this.selectedPropertyId())?.name ?? '',
  );

  private editingPropertyMeta: {
    latitude: number | null;
    longitude: number | null;
    amenities: string[];
    policies: Record<string, unknown>;
  } = {
    latitude: null,
    longitude: null,
    amenities: ['Private Pool'],
    policies: {},
  };

  mediaType: PropertyMediaType = 'IMAGE';
  mediaCaption = '';
  mediaHero = false;
  readonly couponCalendarOpen = signal(false);
  readonly activeTabIndex = signal(0);
  readonly unitTypeOptions: LuxurySelectOption<UnitType>[] = [
    { value: 'ENTIRE_VILLA', label: 'ENTIRE_VILLA' },
    { value: 'ROOM', label: 'ROOM' },
  ];
  readonly parentUnitOptions = computed<LuxurySelectOption<string>[]>(() => [
    { value: '', label: 'None (Standalone Room)' },
    ...this.entireVillaUnits().map((ev) => ({ value: ev.id, label: ev.name })),
  ]);
  readonly mediaTypeOptions: LuxurySelectOption<PropertyMediaType>[] = [
    { value: 'IMAGE', label: 'Gallery Photo' },
    { value: 'PANORAMA_360', label: '360° Panorama' },
    { value: 'VIDEO', label: 'Property Video Tour' },
  ];
  readonly discountTypeOptions: LuxurySelectOption<DiscountType>[] = [
    { value: 'PERCENTAGE', label: 'PERCENTAGE' },
    { value: 'FLAT', label: 'FLAT' },
  ];

  formatDateLabel(iso: string): string {
    return formatStayDateLabel(iso, 'Select date');
  }
  private initialLoadDone = false;

  propForm = {
    ownerId: '',
    name: '',
    slug: '',
    city: 'Nainital',
    state: 'Uttarakhand',
    address: '',
    gstRegistered: false,
    gstin: '',
    commissionPct: 25,
    securityDepositDefault: 10000,
  };

  unitForm: {
    unitType: UnitType;
    parentUnitId: string;
    name: string;
    baseGuests: number;
    maxGuests: number;
    weekdayPrice: number;
    weekendPrice: number;
    extraGuestPrice: number;
  } = {
    unitType: 'ENTIRE_VILLA',
    parentUnitId: '',
    name: '',
    baseGuests: 6,
    maxGuests: 10,
    weekdayPrice: 18000,
    weekendPrice: 24000,
    extraGuestPrice: 1500,
  };

  mealForm = {
    name: 'All Meals',
    vegAdultPrice: 1200,
    nonVegAdultPrice: 1500,
    jainAdultPrice: 1200,
    childPrice: 700,
  };

  readonly safeMediaUrl = normalizeMediaUrl;

  couponForm: {
    code: string;
    discountType: DiscountType;
    discountValue: number;
    validFromDate: string;
    validUntilDate: string;
  } = {
    code: 'WELCOME10',
    discountType: 'PERCENTAGE',
    discountValue: 10,
    validFromDate: todayLocalIso(),
    validUntilDate: addDaysLocal(todayLocalIso(), 365),
  };

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    if (!this.initialLoadDone) {
      this.loadingProperties.set(true);
    }
    this.api.listProperties().subscribe({
      next: (page) => {
        this.initialLoadDone = true;
        this.properties.set(page.content);
        this.loadingProperties.set(false);
        if (!this.selectedPropertyId() && page.content.length > 0) {
          this.selectProperty(page.content[0].id);
        }
      },
      error: (err) => {
        this.initialLoadDone = true;
        this.loadingProperties.set(false);
        this.errorMessage.set(parseProblemError(err, 'Failed loading properties').message);
      },
    });
    this.api.listCoupons().subscribe({ next: (list) => this.coupons.set(list) });
  }

  selectProperty(propertyId: string): void {
    this.selectedPropertyId.set(propertyId);
    this.api.listUnits(propertyId).subscribe({ next: (list) => this.units.set(list) });
    this.api.listMealPlans(propertyId).subscribe({ next: (list) => this.mealPlans.set(list) });
    this.api.listMedia(propertyId).subscribe({ next: (list) => this.media.set(list) });
  }

  editProperty(p: PropertyDto): void {
    this.editingPropertyId.set(p.id);
    this.editingPropertyMeta = {
      latitude: p.latitude,
      longitude: p.longitude,
      amenities: [...(p.amenities ?? [])],
      policies: { ...(p.policies ?? {}) },
    };
    this.propForm = {
      ownerId: p.ownerId,
      name: p.name,
      slug: p.slug,
      city: p.city,
      state: p.state,
      address: p.address,
      gstRegistered: p.gstRegistered,
      gstin: p.gstin ?? '',
      commissionPct: p.commissionPct,
      securityDepositDefault: p.securityDepositDefault,
    };
  }

  cancelEditProperty(): void {
    this.editingPropertyId.set(null);
    this.editingPropertyMeta = {
      latitude: null,
      longitude: null,
      amenities: ['Private Pool'],
      policies: {},
    };
    this.propForm.name = '';
    this.propForm.slug = '';
    this.propForm.address = '';
    this.propForm.gstin = '';
  }

  saveProperty(): void {
    const existingId = this.editingPropertyId();
    const payload = {
      ...this.propForm,
      latitude: existingId ? this.editingPropertyMeta.latitude : null,
      longitude: existingId ? this.editingPropertyMeta.longitude : null,
      gstin: this.propForm.gstRegistered ? this.propForm.gstin : null,
      amenities: existingId ? [...this.editingPropertyMeta.amenities] : ['Private Pool'],
      policies: existingId ? { ...this.editingPropertyMeta.policies } : {},
    };
    const obs = existingId
      ? this.api.updateProperty(existingId, payload)
      : this.api.createProperty(payload);
    this.runAction(obs, existingId ? 'Property updated.' : 'Property saved.', (saved) => {
      this.editingPropertyId.set(null);
      this.editingPropertyMeta = {
        latitude: null,
        longitude: null,
        amenities: ['Private Pool'],
        policies: {},
      };
      this.loadAll();
      this.selectProperty(saved.id);
    });
  }

  togglePublish(prop: PropertyDto): void {
    this.runAction(this.api.publishProperty(prop.id, !prop.published), 'Publish status updated.', () => this.loadAll());
  }

  editUnit(u: UnitDto): void {
    this.editingUnitId.set(u.id);
    this.unitForm = {
      unitType: u.unitType,
      parentUnitId: u.parentUnitId ?? '',
      name: u.name,
      baseGuests: u.baseGuests,
      maxGuests: u.maxGuests,
      weekdayPrice: u.weekdayPrice,
      weekendPrice: u.weekendPrice,
      extraGuestPrice: u.extraGuestPrice,
    };
  }

  cancelEditUnit(): void {
    this.editingUnitId.set(null);
    this.unitForm.name = '';
  }

  saveUnit(): void {
    const propertyId = this.selectedPropertyId();
    if (!propertyId) return;
    const payload = {
      ...this.unitForm,
      parentUnitId:
        this.unitForm.unitType === 'ROOM' && this.unitForm.parentUnitId
          ? this.unitForm.parentUnitId
          : null,
    };
    const existingId = this.editingUnitId();
    const obs = existingId
      ? this.api.updateUnit(existingId, payload)
      : this.api.createUnit(propertyId, payload);
    this.runAction(obs, existingId ? 'Unit updated.' : 'Unit saved.', () => {
      this.editingUnitId.set(null);
      this.selectProperty(propertyId);
    });
  }

  toggleUnitActive(u: UnitDto): void {
    const propertyId = this.selectedPropertyId();
    if (!propertyId) return;
    this.runAction(this.api.toggleUnitActive(u.id, !u.active), 'Unit status updated.', () =>
      this.selectProperty(propertyId),
    );
  }

  editMealPlan(mp: MealPlanDto): void {
    this.editingMealPlanId.set(mp.id);
    this.mealForm = {
      name: mp.name,
      vegAdultPrice: mp.vegAdultPrice,
      nonVegAdultPrice: mp.nonVegAdultPrice,
      jainAdultPrice: mp.jainAdultPrice,
      childPrice: mp.childPrice,
    };
  }

  cancelEditMealPlan(): void {
    this.editingMealPlanId.set(null);
    this.mealForm.name = 'All Meals';
  }

  saveMealPlan(): void {
    const propertyId = this.selectedPropertyId();
    if (!propertyId) return;
    const existingId = this.editingMealPlanId();
    const obs = existingId
      ? this.api.updateMealPlan(existingId, this.mealForm)
      : this.api.createMealPlan(propertyId, this.mealForm);
    this.runAction(obs, existingId ? 'Meal plan updated.' : 'Meal plan saved.', () => {
      this.editingMealPlanId.set(null);
      this.selectProperty(propertyId);
    });
  }

  toggleMealPlanActive(mp: MealPlanDto): void {
    const propertyId = this.selectedPropertyId();
    if (!propertyId) return;
    this.runAction(this.api.toggleMealPlanActive(mp.id, !mp.active), 'Meal plan status updated.', () =>
      this.selectProperty(propertyId),
    );
  }

  onMediaTypeChange(type: PropertyMediaType): void {
    if (type !== 'IMAGE') {
      this.mediaHero = false;
    }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.selectedFile.set(file);
    if (file && (file.type === 'video/mp4' || file.type === 'video/webm')) {
      this.mediaType = 'VIDEO';
      this.mediaHero = false;
    }
  }

  uploadMedia(): void {
    const propertyId = this.selectedPropertyId();
    const file = this.selectedFile();
    if (!propertyId || !file) return;
    const hasHero = this.media().some((item) => item.mediaType === 'IMAGE' && item.hero);
    const isHero = this.mediaType === 'IMAGE' && (this.mediaHero || !hasHero);
    this.runAction(
      this.api.uploadMedia(propertyId, file, this.mediaCaption, this.media().length, isHero, this.mediaType),
      'Media uploaded.',
      () => {
        this.selectedFile.set(null);
        this.mediaType = 'IMAGE';
        this.mediaCaption = '';
        this.mediaHero = false;
        this.selectProperty(propertyId);
      },
    );
  }

  setHeroMedia(m: PropertyMediaDto): void {
    const propertyId = this.selectedPropertyId();
    if (!propertyId) return;
    this.runAction(
      this.api.updateMedia(m.id, { caption: m.caption, displayOrder: 0, hero: true }),
      'Hero photo updated.',
      () => this.selectProperty(propertyId),
    );
  }

  deleteMedia(mediaId: string): void {
    const propertyId = this.selectedPropertyId();
    if (!propertyId) return;
    this.runAction(this.api.deleteMedia(mediaId), 'Media deleted.', () => this.selectProperty(propertyId));
  }

  editCoupon(c: CouponDto): void {
    this.editingCouponId.set(c.id);
    this.couponForm = {
      code: c.code,
      discountType: c.discountType,
      discountValue: c.discountValue,
      validFromDate: c.validFrom.slice(0, 10),
      validUntilDate: c.validUntil.slice(0, 10),
    };
  }

  cancelEditCoupon(): void {
    this.editingCouponId.set(null);
    this.couponForm.code = '';
  }

  saveCoupon(): void {
    const payload = {
      code: this.couponForm.code,
      discountType: this.couponForm.discountType,
      discountValue: this.couponForm.discountValue,
      maxDiscount: null,
      minBookingValue: 0,
      validFrom: `${this.couponForm.validFromDate}T00:00:00Z`,
      validUntil: `${this.couponForm.validUntilDate}T23:59:59Z`,
      usageLimit: null,
    };
    const existingId = this.editingCouponId();
    const obs = existingId
      ? this.api.updateCoupon(existingId, payload)
      : this.api.createCoupon(payload);
    this.runAction(obs, existingId ? 'Coupon updated.' : 'Coupon saved.', () => {
      this.editingCouponId.set(null);
      this.loadAll();
    });
  }

  toggleCouponActive(c: CouponDto): void {
    this.runAction(this.api.toggleCouponActive(c.id, !c.active), 'Coupon status updated.', () => this.loadAll());
  }

  private runAction<T>(obs: Observable<T>, successMsg: string, onSuccess: (val: T) => void): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.statusMessage.set(null);
    this.errorMessage.set(null);
    obs.subscribe({
      next: (val) => {
        this.saving.set(false);
        this.statusMessage.set(successMsg);
        this.toast.success(successMsg);
        onSuccess(val);
      },
      error: (err) => {
        this.saving.set(false);
        const parsed = parseProblemError(err, 'Operation failed');
        const details = Object.values(parsed.fieldErrors).join('; ');
        const fullMsg = details ? `${parsed.message}: ${details}` : parsed.message;
        this.errorMessage.set(fullMsg);
        this.toast.error(fullMsg);
      },
    });
  }
}
