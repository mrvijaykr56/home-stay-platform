import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import {
  CouponDto,
  DiscountType,
  InrCurrencyPipe,
  MealPlanDto,
  PricingOverrideDto,
  PropertyDto,
  PropertyMediaDto,
  TaxRuleDto,
  ToastService,
  UnitDto,
  UnitType,
  addDaysLocal,
  parseProblemError,
  todayLocalIso,
} from '@homestay/shared-models';
import { Observable } from 'rxjs';
import { AdminApiService } from './admin-api.service';

@Component({
  selector: 'app-admin-onboarding',
  imports: [
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatTabsModule,
    InrCurrencyPipe,
  ],
  template: `
    <div class="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 class="text-2xl font-semibold text-slate-900">Property Onboarding &amp; Catalog</h1>
        <p class="text-sm text-slate-600">Configure villas, leaf units, seasonal pricing overrides, meal plans, coupons, GST tax slabs, and R2 media.</p>
      </div>

      @if (statusMessage()) {
        <div class="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {{ statusMessage() }}
        </div>
      }
      @if (errorMessage()) {
        <div class="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700" role="alert">
          {{ errorMessage() }}
        </div>
      }

      @if (loadingProperties()) {
        <div class="space-y-4">
          <div class="h-12 animate-pulse rounded-xl bg-slate-200"></div>
          <div class="h-64 animate-pulse rounded-xl bg-slate-200"></div>
        </div>
      } @else {
        <mat-tab-group>
          <mat-tab label="Properties">
            <div class="mt-4 grid gap-6 lg:grid-cols-2">
              <mat-card class="min-w-0 p-5">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="text-lg font-medium">{{ editingPropertyId() ? 'Edit Property' : 'Create Property' }}</h2>
                  @if (editingPropertyId()) {
                    <button mat-stroked-button type="button" (click)="cancelEditProperty()">New Property</button>
                  }
                </div>
                <form (ngSubmit)="saveProperty()" class="mt-4 grid gap-3">
                  <mat-form-field appearance="outline">
                    <mat-label>Owner UUID</mat-label>
                    <input matInput name="ownerId" [(ngModel)]="propForm.ownerId" required data-testid="prop-owner-id" />
                  </mat-form-field>
                  <mat-form-field appearance="outline">
                    <mat-label>Property Name</mat-label>
                    <input matInput name="propName" [(ngModel)]="propForm.name" required data-testid="prop-name" />
                  </mat-form-field>
                  <mat-form-field appearance="outline">
                    <mat-label>SEO Slug</mat-label>
                    <input matInput name="propSlug" [(ngModel)]="propForm.slug" required data-testid="prop-slug" />
                  </mat-form-field>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <mat-form-field appearance="outline">
                      <mat-label>City</mat-label>
                      <input matInput name="propCity" [(ngModel)]="propForm.city" required />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>State</mat-label>
                      <input matInput name="propState" [(ngModel)]="propForm.state" required />
                    </mat-form-field>
                  </div>
                  <mat-form-field appearance="outline">
                    <mat-label>Address</mat-label>
                    <input matInput name="propAddress" [(ngModel)]="propForm.address" required />
                  </mat-form-field>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <mat-form-field appearance="outline">
                      <mat-label>Commission %</mat-label>
                      <input matInput type="number" name="commissionPct" [(ngModel)]="propForm.commissionPct" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Security Deposit (₹)</mat-label>
                      <input matInput type="number" name="deposit" [(ngModel)]="propForm.securityDepositDefault" />
                    </mat-form-field>
                  </div>
                  <mat-checkbox name="gstRegistered" [(ngModel)]="propForm.gstRegistered">
                    Owner GST Registered (Section 52)
                  </mat-checkbox>
                  @if (propForm.gstRegistered) {
                    <mat-form-field appearance="outline">
                      <mat-label>GSTIN</mat-label>
                      <input matInput name="gstin" [(ngModel)]="propForm.gstin" />
                    </mat-form-field>
                  }
                  <button
                    mat-flat-button
                    color="primary"
                    type="submit"
                    [disabled]="saving()"
                    data-testid="prop-submit-btn"
                  >
                    {{ editingPropertyId() ? 'Update Property' : 'Save Property' }}
                  </button>
                </form>
              </mat-card>

              <mat-card class="min-w-0 p-5">
                <h2 class="text-lg font-medium">Onboarded Properties ({{ properties().length }})</h2>
                <div class="mt-4 space-y-3">
                  @for (p of properties(); track p.id) {
                    <div
                      class="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                      [class.border-slate-900]="selectedPropertyId() === p.id"
                      [class.bg-slate-50]="selectedPropertyId() === p.id"
                      [class.border-slate-200]="selectedPropertyId() !== p.id"
                    >
                      <div class="min-w-0">
                        <p class="font-medium text-slate-900">{{ p.name }}</p>
                        <p class="text-xs text-slate-500">{{ p.city }}, {{ p.state }} · /villa/{{ p.slug }} · {{ p.published ? 'LIVE' : 'DRAFT' }}</p>
                      </div>
                      <div class="flex flex-wrap items-center gap-2">
                        <button mat-stroked-button type="button" (click)="selectProperty(p.id)">Select</button>
                        <button mat-stroked-button type="button" (click)="editProperty(p)">Edit</button>
                        <button mat-flat-button color="accent" type="button" (click)="togglePublish(p)">
                          {{ p.published ? 'Unpublish' : 'Publish' }}
                        </button>
                      </div>
                    </div>
                  } @empty {
                    <p class="text-xs text-slate-500">No properties created yet.</p>
                  }
                </div>
              </mat-card>
            </div>
          </mat-tab>

          <mat-tab label="Units, Overrides &amp; Media">
            <div class="mt-4 grid gap-6 lg:grid-cols-2">
              <mat-card class="min-w-0 p-5">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="text-lg font-medium">{{ editingUnitId() ? 'Edit Unit' : 'Add Unit' }}</h2>
                  @if (editingUnitId()) {
                    <button mat-stroked-button type="button" (click)="cancelEditUnit()">New Unit</button>
                  }
                </div>
                <p class="text-xs text-slate-500">Selected Property: {{ selectedPropertyName() || 'None' }}</p>
                <form (ngSubmit)="saveUnit()" class="mt-4 grid gap-3">
                  <mat-form-field appearance="outline">
                    <mat-label>Unit Type</mat-label>
                    <mat-select name="unitType" [(ngModel)]="unitForm.unitType">
                      <mat-option value="ENTIRE_VILLA">ENTIRE_VILLA</mat-option>
                      <mat-option value="ROOM">ROOM</mat-option>
                    </mat-select>
                  </mat-form-field>
                  @if (unitForm.unitType === 'ROOM') {
                    <mat-form-field appearance="outline">
                      <mat-label>Parent Entire Villa</mat-label>
                      <mat-select name="parentUnitId" [(ngModel)]="unitForm.parentUnitId">
                        <mat-option value="">None (Standalone Room)</mat-option>
                        @for (ev of entireVillaUnits(); track ev.id) {
                          <mat-option [value]="ev.id">{{ ev.name }}</mat-option>
                        }
                      </mat-select>
                    </mat-form-field>
                  }
                  <mat-form-field appearance="outline">
                    <mat-label>Unit Name</mat-label>
                    <input matInput name="unitName" [(ngModel)]="unitForm.name" required />
                  </mat-form-field>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <mat-form-field appearance="outline">
                      <mat-label>Base Guests</mat-label>
                      <input matInput type="number" name="baseGuests" [(ngModel)]="unitForm.baseGuests" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Max Guests</mat-label>
                      <input matInput type="number" name="maxGuests" [(ngModel)]="unitForm.maxGuests" />
                    </mat-form-field>
                  </div>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <mat-form-field appearance="outline">
                      <mat-label>Weekday (₹)</mat-label>
                      <input matInput type="number" name="weekdayPrice" [(ngModel)]="unitForm.weekdayPrice" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Weekend (₹)</mat-label>
                      <input matInput type="number" name="weekendPrice" [(ngModel)]="unitForm.weekendPrice" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Extra Guest (₹)</mat-label>
                      <input matInput type="number" name="extraGuestPrice" [(ngModel)]="unitForm.extraGuestPrice" />
                    </mat-form-field>
                  </div>
                  <button mat-flat-button color="primary" type="submit" [disabled]="!selectedPropertyId() || saving()">
                    {{ editingUnitId() ? 'Update Unit' : 'Add Unit' }}
                  </button>
                </form>

                <div class="mt-4 space-y-2">
                  @for (u of units(); track u.id) {
                    <div class="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2 text-xs">
                      <div>
                        <strong>{{ u.name }}</strong> ({{ u.unitType }}) · {{ u.weekdayPrice | inr }} / {{ u.weekendPrice | inr }}
                        <span class="ml-1 text-[10px] font-semibold" [class.text-emerald-700]="u.active" [class.text-slate-400]="!u.active">
                          {{ u.active ? 'ACTIVE' : 'INACTIVE' }}
                        </span>
                      </div>
                      <div class="flex gap-1.5">
                        <button mat-stroked-button type="button" (click)="editUnit(u)">Edit</button>
                        <button mat-stroked-button type="button" (click)="toggleUnitActive(u)">
                          {{ u.active ? 'Disable' : 'Enable' }}
                        </button>
                      </div>
                    </div>
                  }
                </div>

                <div class="mt-6 border-t border-slate-200 pt-4">
                  <h3 class="text-sm font-semibold text-slate-900">Seasonal Pricing Overrides</h3>
                  <div class="mt-2">
                    <label for="override-unit-select" class="block text-[11px] font-semibold uppercase text-slate-500">Target Unit</label>
                    <select
                      id="override-unit-select"
                      [(ngModel)]="selectedOverrideUnitId"
                      (ngModelChange)="loadOverrides()"
                      name="overrideUnitId"
                      data-testid="override-unit-select"
                      class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    >
                      @for (u of units(); track u.id) {
                        <option [value]="u.id">{{ u.name }} ({{ u.unitType }})</option>
                      }
                    </select>
                  </div>
                  <form (ngSubmit)="createOverride()" class="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                    <div>
                      <label for="ov-start" class="block font-semibold uppercase text-slate-500">Start Date</label>
                      <input id="ov-start" type="date" [(ngModel)]="overrideForm.startDate" name="ovStart" required class="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" />
                    </div>
                    <div>
                      <label for="ov-end" class="block font-semibold uppercase text-slate-500">End Date (Excl.)</label>
                      <input id="ov-end" type="date" [(ngModel)]="overrideForm.endDate" name="ovEnd" required class="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" />
                    </div>
                    <div>
                      <label for="ov-price" class="block font-semibold uppercase text-slate-500">Nightly Price (₹)</label>
                      <input id="ov-price" type="number" [(ngModel)]="overrideForm.nightlyPrice" name="ovPrice" required class="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" />
                    </div>
                    <div>
                      <label for="ov-min" class="block font-semibold uppercase text-slate-500">Min Nights</label>
                      <input id="ov-min" type="number" min="1" [(ngModel)]="overrideForm.minNights" name="ovMin" required class="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" />
                    </div>
                    <div class="sm:col-span-2">
                      <label for="ov-label" class="block font-semibold uppercase text-slate-500">Season Label</label>
                      <input id="ov-label" type="text" [(ngModel)]="overrideForm.label" name="ovLabel" placeholder="Diwali / New Year Peak" class="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm" />
                    </div>
                    <button mat-flat-button color="primary" type="submit" [disabled]="!selectedOverrideUnitId || saving()" data-testid="override-submit-btn" class="sm:col-span-2">
                      Add Pricing Override
                    </button>
                  </form>
                  <div class="mt-3 space-y-1.5 text-xs">
                    @for (ov of pricingOverrides(); track ov.id) {
                      <div class="flex items-center justify-between gap-2 rounded border border-slate-200 px-2.5 py-1.5">
                        <span>{{ ov.startDate }} → {{ ov.endDate }} · {{ ov.nightlyPrice | inr }} (min {{ ov.minNights }}n) · {{ ov.label || 'Override' }}</span>
                        <button mat-stroked-button color="warn" type="button" (click)="deleteOverride(ov.id)">Delete</button>
                      </div>
                    }
                  </div>
                </div>
              </mat-card>

              <mat-card class="min-w-0 p-5">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="text-lg font-medium">{{ editingMealPlanId() ? 'Edit Meal Plan' : 'Meal Plans &amp; R2 Public Media' }}</h2>
                  @if (editingMealPlanId()) {
                    <button mat-stroked-button type="button" (click)="cancelEditMealPlan()">New Plan</button>
                  }
                </div>
                <form (ngSubmit)="saveMealPlan()" class="mt-4 grid gap-3">
                  <mat-form-field appearance="outline">
                    <mat-label>Meal Plan Name</mat-label>
                    <input matInput name="mealName" [(ngModel)]="mealForm.name" />
                  </mat-form-field>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <mat-form-field appearance="outline">
                      <mat-label>Veg Adult (₹)</mat-label>
                      <input matInput type="number" name="vegAdult" [(ngModel)]="mealForm.vegAdultPrice" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Non-Veg Adult (₹)</mat-label>
                      <input matInput type="number" name="nonVegAdult" [(ngModel)]="mealForm.nonVegAdultPrice" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Jain Adult (₹)</mat-label>
                      <input matInput type="number" name="jainAdult" [(ngModel)]="mealForm.jainAdultPrice" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Child (₹)</mat-label>
                      <input matInput type="number" name="childPrice" [(ngModel)]="mealForm.childPrice" />
                    </mat-form-field>
                  </div>
                  <button mat-flat-button color="primary" type="submit" [disabled]="!selectedPropertyId() || saving()">
                    {{ editingMealPlanId() ? 'Update Meal Plan' : 'Add Meal Plan' }}
                  </button>
                </form>

                <div class="mt-4 space-y-2 text-xs">
                  @for (mp of mealPlans(); track mp.id) {
                    <div class="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 px-3 py-2">
                      <span>
                        <strong>{{ mp.name }}</strong> · Veg {{ mp.vegAdultPrice | inr }} · NV {{ mp.nonVegAdultPrice | inr }} · Jain {{ mp.jainAdultPrice | inr }} · Child {{ mp.childPrice | inr }}
                      </span>
                      <div class="flex gap-1.5">
                        <button mat-stroked-button type="button" (click)="editMealPlan(mp)">Edit</button>
                        <button mat-stroked-button type="button" (click)="toggleMealPlanActive(mp)">
                          {{ mp.active ? 'Disable' : 'Enable' }}
                        </button>
                      </div>
                    </div>
                  }
                </div>

                <div class="mt-6 border-t border-slate-200 pt-4">
                  <h3 class="text-sm font-semibold">Upload Public R2 Photo</h3>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    (change)="onFileSelected($event)"
                    class="mt-2 block w-full text-xs"
                    data-testid="media-file-input"
                  />
                  <div class="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder="Caption"
                      [(ngModel)]="mediaCaption"
                      name="mediaCaption"
                      class="flex-1 rounded border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <label class="inline-flex items-center gap-1.5 text-xs">
                      <input type="checkbox" [(ngModel)]="mediaHero" name="mediaHero" />
                      Hero
                    </label>
                    <button
                      mat-stroked-button
                      type="button"
                      (click)="uploadMedia()"
                      [disabled]="!selectedPropertyId() || !selectedFile() || saving()"
                    >
                      Upload
                    </button>
                  </div>
                  <div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    @for (m of media(); track m.id) {
                      <div class="rounded-lg border border-slate-200 p-2 text-xs">
                        <img [src]="m.cdnUrl" [alt]="m.caption || 'Property image'" class="h-24 w-full rounded object-cover" />
                        <p class="mt-1.5 truncate font-medium text-slate-800">{{ m.caption || m.r2Key }}</p>
                        <div class="mt-1.5 flex items-center justify-between gap-2">
                          <span class="text-[10px] font-semibold text-amber-800">{{ m.hero ? 'HERO IMAGE' : 'Order #' + m.displayOrder }}</span>
                          <div class="flex gap-1.5">
                            @if (!m.hero) {
                              <button mat-stroked-button type="button" (click)="setHeroMedia(m)">Make Hero</button>
                            }
                            <button mat-stroked-button color="warn" type="button" (click)="deleteMedia(m.id)">Delete</button>
                          </div>
                        </div>
                      </div>
                    }
                  </div>
                </div>
              </mat-card>
            </div>
          </mat-tab>

          <mat-tab label="Coupons &amp; GST Tax Rules">
            <div class="mt-4 grid gap-6 lg:grid-cols-2">
              <mat-card class="min-w-0 p-5">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="text-lg font-medium">{{ editingCouponId() ? 'Edit Coupon' : 'Create Promotional Coupon' }}</h2>
                  @if (editingCouponId()) {
                    <button mat-stroked-button type="button" (click)="cancelEditCoupon()">New Coupon</button>
                  }
                </div>
                <form (ngSubmit)="saveCoupon()" class="mt-4 grid gap-3">
                  <mat-form-field appearance="outline">
                    <mat-label>Code</mat-label>
                    <input matInput name="couponCode" [(ngModel)]="couponForm.code" required />
                  </mat-form-field>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <mat-form-field appearance="outline">
                      <mat-label>Discount Type</mat-label>
                      <mat-select name="discountType" [(ngModel)]="couponForm.discountType">
                        <mat-option value="PERCENTAGE">PERCENTAGE</mat-option>
                        <mat-option value="FLAT">FLAT</mat-option>
                      </mat-select>
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Value</mat-label>
                      <input matInput type="number" name="discountValue" [(ngModel)]="couponForm.discountValue" />
                    </mat-form-field>
                  </div>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <mat-form-field appearance="outline">
                      <mat-label>Valid From</mat-label>
                      <input matInput type="date" name="couponValidFrom" [(ngModel)]="couponForm.validFromDate" required />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Valid Until</mat-label>
                      <input matInput type="date" name="couponValidUntil" [(ngModel)]="couponForm.validUntilDate" required />
                    </mat-form-field>
                  </div>
                  <button mat-flat-button color="primary" type="submit" [disabled]="saving()">
                    {{ editingCouponId() ? 'Update Coupon' : 'Save Coupon' }}
                  </button>
                </form>
                <div class="mt-4 space-y-2 text-xs">
                  @for (c of coupons(); track c.id) {
                    <div class="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 p-2">
                      <span>
                        <strong>{{ c.code }}</strong> — {{ c.discountType === 'FLAT' ? (c.discountValue | inr) : c.discountValue + '%' }}
                        ({{ c.active ? 'ACTIVE' : 'PAUSED' }})
                      </span>
                      <div class="flex gap-1.5">
                        <button mat-stroked-button type="button" (click)="editCoupon(c)">Edit</button>
                        <button mat-stroked-button type="button" (click)="toggleCouponActive(c)">
                          {{ c.active ? 'Pause' : 'Activate' }}
                        </button>
                      </div>
                    </div>
                  }
                </div>
              </mat-card>

              <mat-card class="min-w-0 p-5">
                <div class="flex items-center justify-between gap-2">
                  <h2 class="text-lg font-medium">{{ editingTaxRuleId() ? 'Edit GST Slab' : 'Dynamic GST Tax Rules' }}</h2>
                  @if (editingTaxRuleId()) {
                    <button mat-stroked-button type="button" (click)="cancelEditTaxRule()">New Slab</button>
                  }
                </div>
                <form (ngSubmit)="saveTaxRule()" class="mt-4 grid gap-3">
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <mat-form-field appearance="outline">
                      <mat-label>Min Tariff (₹)</mat-label>
                      <input matInput type="number" name="minTariff" [(ngModel)]="taxForm.minNightlyTariff" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Max Tariff (₹)</mat-label>
                      <input matInput type="number" name="maxTariff" [(ngModel)]="taxForm.maxNightlyTariff" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>GST %</mat-label>
                      <input matInput type="number" name="gstPct" [(ngModel)]="taxForm.gstPct" />
                    </mat-form-field>
                  </div>
                  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <mat-form-field appearance="outline">
                      <mat-label>Effective From</mat-label>
                      <input matInput type="date" name="taxEffFrom" [(ngModel)]="taxForm.effectiveFrom" />
                    </mat-form-field>
                    <mat-form-field appearance="outline">
                      <mat-label>Effective To (Optional)</mat-label>
                      <input matInput type="date" name="taxEffTo" [(ngModel)]="taxForm.effectiveTo" />
                    </mat-form-field>
                  </div>
                  <mat-form-field appearance="outline">
                    <mat-label>Description</mat-label>
                    <input matInput name="taxDesc" [(ngModel)]="taxForm.description" />
                  </mat-form-field>
                  <button mat-flat-button color="primary" type="submit" [disabled]="saving()">
                    {{ editingTaxRuleId() ? 'Update Tax Slab' : 'Save Tax Slab' }}
                  </button>
                </form>
                <div class="mt-4 space-y-2 text-xs">
                  @for (t of taxRules(); track t.id) {
                    <div class="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 p-2">
                      <span>
                        {{ t.minNightlyTariff | inr }}–{{ t.maxNightlyTariff !== null ? (t.maxNightlyTariff | inr) : '∞' }} → {{ t.gstPct }}% GST ({{ t.description }})
                      </span>
                      <div class="flex gap-1.5">
                        <button mat-stroked-button type="button" (click)="editTaxRule(t)">Edit</button>
                        <button mat-stroked-button color="warn" type="button" (click)="deleteTaxRule(t.id)">Delete</button>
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
  `,
})
export class AdminOnboardingPageComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);

  readonly loadingProperties = signal(true);
  readonly properties = signal<PropertyDto[]>([]);
  readonly selectedPropertyId = signal<string | null>(null);
  readonly units = signal<UnitDto[]>([]);
  readonly pricingOverrides = signal<PricingOverrideDto[]>([]);
  readonly mealPlans = signal<MealPlanDto[]>([]);
  readonly media = signal<PropertyMediaDto[]>([]);
  readonly coupons = signal<CouponDto[]>([]);
  readonly taxRules = signal<TaxRuleDto[]>([]);
  readonly selectedFile = signal<File | null>(null);

  readonly editingPropertyId = signal<string | null>(null);
  readonly editingUnitId = signal<string | null>(null);
  readonly editingMealPlanId = signal<string | null>(null);
  readonly editingCouponId = signal<string | null>(null);
  readonly editingTaxRuleId = signal<string | null>(null);

  readonly saving = signal(false);
  readonly statusMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  readonly entireVillaUnits = computed(() =>
    this.units().filter((u) => u.unitType === 'ENTIRE_VILLA'),
  );
  readonly selectedPropertyName = computed(
    () => this.properties().find((p) => p.id === this.selectedPropertyId())?.name ?? '',
  );

  selectedOverrideUnitId = '';
  mediaCaption = '';
  mediaHero = false;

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

  overrideForm = {
    startDate: todayLocalIso(),
    endDate: addDaysLocal(todayLocalIso(), 2),
    nightlyPrice: 25000,
    minNights: 2,
    label: 'Peak Season',
  };

  mealForm = {
    name: 'All Meals',
    vegAdultPrice: 1200,
    nonVegAdultPrice: 1500,
    jainAdultPrice: 1200,
    childPrice: 700,
  };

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

  taxForm = {
    minNightlyTariff: 0,
    maxNightlyTariff: 7500 as number | null,
    gstPct: 12,
    effectiveFrom: '2026-04-01',
    effectiveTo: '' as string,
    description: 'Mid-tier accommodation GST slab',
  };

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.loadingProperties.set(true);
    this.api.listProperties().subscribe({
      next: (page) => {
        this.properties.set(page.content);
        this.loadingProperties.set(false);
        if (!this.selectedPropertyId() && page.content.length > 0) {
          this.selectProperty(page.content[0].id);
        }
      },
      error: (err) => {
        this.loadingProperties.set(false);
        this.errorMessage.set(parseProblemError(err, 'Failed loading properties').message);
      },
    });
    this.api.listCoupons().subscribe({ next: (list) => this.coupons.set(list) });
    this.api.listTaxRules().subscribe({ next: (list) => this.taxRules.set(list) });
  }

  selectProperty(propertyId: string): void {
    this.selectedPropertyId.set(propertyId);
    this.api.listUnits(propertyId).subscribe({
      next: (list) => {
        this.units.set(list);
        if (!list.some((u) => u.id === this.selectedOverrideUnitId)) {
          this.selectedOverrideUnitId = list[0]?.id ?? '';
        }
        if (this.selectedOverrideUnitId) {
          this.loadOverrides();
        } else {
          this.pricingOverrides.set([]);
        }
      },
    });
    this.api.listMealPlans(propertyId).subscribe({ next: (list) => this.mealPlans.set(list) });
    this.api.listMedia(propertyId).subscribe({ next: (list) => this.media.set(list) });
  }

  editProperty(p: PropertyDto): void {
    this.editingPropertyId.set(p.id);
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
    this.propForm.name = '';
    this.propForm.slug = '';
    this.propForm.address = '';
    this.propForm.gstin = '';
  }

  saveProperty(): void {
    const existingId = this.editingPropertyId();
    const payload = {
      ...this.propForm,
      latitude: null,
      longitude: null,
      gstin: this.propForm.gstRegistered ? this.propForm.gstin : null,
      amenities: ['Private Pool'],
      policies: {},
    };
    const obs = existingId
      ? this.api.updateProperty(existingId, payload)
      : this.api.createProperty(payload);
    this.runAction(obs, existingId ? 'Property updated.' : 'Property saved.', (saved) => {
      this.editingPropertyId.set(null);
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

  loadOverrides(): void {
    if (!this.selectedOverrideUnitId) return;
    this.api.listPricingOverrides(this.selectedOverrideUnitId).subscribe({
      next: (list) => this.pricingOverrides.set(list),
    });
  }

  createOverride(): void {
    if (!this.selectedOverrideUnitId) return;
    this.runAction(
      this.api.createPricingOverride(this.selectedOverrideUnitId, this.overrideForm),
      'Pricing override created.',
      () => this.loadOverrides(),
    );
  }

  deleteOverride(overrideId: string): void {
    this.runAction(this.api.deletePricingOverride(overrideId), 'Pricing override removed.', () =>
      this.loadOverrides(),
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

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFile.set(input.files?.[0] ?? null);
  }

  uploadMedia(): void {
    const propertyId = this.selectedPropertyId();
    const file = this.selectedFile();
    if (!propertyId || !file) return;
    const isHero = this.mediaHero || this.media().length === 0;
    this.runAction(
      this.api.uploadMedia(propertyId, file, this.mediaCaption, this.media().length, isHero),
      'Media uploaded.',
      () => {
        this.selectedFile.set(null);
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

  editTaxRule(t: TaxRuleDto): void {
    this.editingTaxRuleId.set(t.id);
    this.taxForm = {
      minNightlyTariff: t.minNightlyTariff,
      maxNightlyTariff: t.maxNightlyTariff,
      gstPct: t.gstPct,
      effectiveFrom: t.effectiveFrom,
      effectiveTo: t.effectiveTo ?? '',
      description: t.description,
    };
  }

  cancelEditTaxRule(): void {
    this.editingTaxRuleId.set(null);
  }

  saveTaxRule(): void {
    const payload = {
      minNightlyTariff: this.taxForm.minNightlyTariff,
      maxNightlyTariff: this.taxForm.maxNightlyTariff,
      gstPct: this.taxForm.gstPct,
      effectiveFrom: this.taxForm.effectiveFrom,
      effectiveTo: this.taxForm.effectiveTo ? this.taxForm.effectiveTo : null,
      description: this.taxForm.description,
    };
    const existingId = this.editingTaxRuleId();
    const obs = existingId
      ? this.api.updateTaxRule(existingId, payload)
      : this.api.createTaxRule(payload);
    this.runAction(obs, existingId ? 'Tax rule updated.' : 'Tax rule saved.', () => {
      this.editingTaxRuleId.set(null);
      this.loadAll();
    });
  }

  deleteTaxRule(taxRuleId: string): void {
    this.runAction(this.api.deleteTaxRule(taxRuleId), 'Tax rule removed.', () => this.loadAll());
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
