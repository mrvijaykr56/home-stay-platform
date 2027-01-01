import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import {
  InrCurrencyPipe,
  PricingOverrideDto,
  PropertyDto,
  TaxRuleDto,
  ToastService,
  UnitDto,
  addDaysLocal,
  formatStayDateLabel,
  parseProblemError,
  todayLocalIso,
} from '@homestay/shared-models';
import { Observable } from 'rxjs';
import { AdminApiService } from './admin-api.service';
import { GuestAvailabilityCalendarComponent } from '../guest/components/guest-availability-calendar.component';
import { GuestNumberStepperComponent } from '../guest/components/guest-number-stepper.component';
import { LuxurySelectComponent, LuxurySelectOption } from '../../shared/ui/luxury-select.component';

@Component({
  selector: 'app-admin-pricing',
  imports: [
    FormsModule,
    MatButtonModule,
    MatCardModule,
    InrCurrencyPipe,
    LuxurySelectComponent,
    GuestAvailabilityCalendarComponent,
    GuestNumberStepperComponent,
  ],
  template: `
    <div class="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:py-8">
      <div class="border-b border-[#E7E0D6] pb-5">
        <p class="eyebrow-luxury text-[#9A4E2A]">Revenue &amp; Compliance</p>
        <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917] sm:text-4xl">Pricing Overrides &amp; Dynamic GST Rules</h1>
        <p class="mt-1 text-sm text-[#57534E]">
          Configure seasonal/festival rate overrides and database-driven Indian GST slabs.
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

      @if (loading()) {
        <div class="grid gap-6 lg:grid-cols-2">
          <div class="h-72 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          <div class="h-72 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
        </div>
      } @else {
        <div class="grid gap-6 lg:grid-cols-2">
          <mat-card class="luxury-card min-w-0 p-5 sm:p-6">
            <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Seasonal Pricing Overrides</h2>
            <div class="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label for="pricing-prop-select" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
                  Property
                </label>
                <div class="mt-1">
                  <app-luxury-select
                    [value]="selectedPropertyId"
                    (valueChange)="selectedPropertyId = $event; loadUnits($event)"
                    [options]="propertyOptions()"
                    ariaLabel="Property"
                    inputId="pricing-prop-select"
                    triggerTestId="pricing-property-select"
                    variant="white"
                  />
                </div>
              </div>
              <div>
                <label for="override-unit-select" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
                  Target Unit
                </label>
                <div class="mt-1">
                  <app-luxury-select
                    [value]="selectedOverrideUnitId"
                    (valueChange)="selectedOverrideUnitId = $event; loadOverrides()"
                    [options]="unitOptions()"
                    ariaLabel="Target Unit"
                    inputId="override-unit-select"
                    triggerTestId="override-unit-select"
                    variant="white"
                  />
                </div>
              </div>
            </div>

            <form (ngSubmit)="createOverride()" class="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div class="sm:col-span-2">
                <span class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Override Window (Start → End Excl.)</span>
                <button
                  type="button"
                  (click)="overrideCalendarOpen.set(true)"
                  data-testid="override-dates-btn"
                  class="mt-1 flex w-full items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2 text-left transition hover:border-[#1F3A32]"
                >
                  <div class="grid min-w-0 flex-1 grid-cols-2 gap-2">
                    <div class="min-w-0">
                      <span class="block text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">Start Date</span>
                      <span data-testid="override-start-display" class="tabular-nums block truncate text-xs font-semibold text-[#1C1917]">
                        {{ formatDateLabel(overrideForm.startDate) }}
                      </span>
                    </div>
                    <div class="min-w-0 border-l border-[#E7E0D6] pl-2">
                      <span class="block text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">End Date (Excl.)</span>
                      <span data-testid="override-end-display" class="tabular-nums block truncate text-xs font-semibold text-[#1C1917]">
                        {{ formatDateLabel(overrideForm.endDate) }}
                      </span>
                    </div>
                  </div>
                  <svg class="h-4 w-4 shrink-0 text-[#1F3A32]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                  </svg>
                </button>
              </div>
              <div>
                <label for="ov-price" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Nightly Price (₹)</label>
                <input
                  id="ov-price"
                  type="number"
                  [(ngModel)]="overrideForm.nightlyPrice"
                  name="ovPrice"
                  required
                  class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <app-guest-number-stepper
                  [(value)]="overrideForm.minNights"
                  [min]="1"
                  [max]="30"
                  label="Min Nights"
                  ariaLabel="Minimum nights"
                  inputId="ov-min"
                  name="ovMin"
                />
              </div>
              <div class="sm:col-span-2">
                <label for="ov-label" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Season Label</label>
                <input
                  id="ov-label"
                  type="text"
                  [(ngModel)]="overrideForm.label"
                  name="ovLabel"
                  placeholder="Diwali / New Year Peak"
                  class="luxury-input mt-1 w-full px-3 py-2 text-sm"
                />
              </div>
              <button
                mat-flat-button
                color="primary"
                type="submit"
                [disabled]="!selectedOverrideUnitId || saving()"
                data-testid="override-submit-btn"
                class="!rounded-full sm:col-span-2"
              >
                Add Pricing Override
              </button>
            </form>

            <div class="mt-4 space-y-2.5 text-xs">
              @for (ov of pricingOverrides(); track ov.id) {
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3.5 py-2.5">
                  <span class="tabular-nums text-[#1C1917]">
                    {{ ov.startDate }} → {{ ov.endDate }} · <strong>{{ ov.nightlyPrice | inr }}</strong> (min {{ ov.minNights }}n) ·
                    {{ ov.label || 'Override' }}
                  </span>
                  <button mat-stroked-button color="warn" type="button" (click)="deleteOverride(ov.id)" class="!rounded-full">
                    Delete
                  </button>
                </div>
              } @empty {
                <p class="text-[#57534E]">No overrides configured for this unit.</p>
              }
            </div>
          </mat-card>

          <mat-card class="luxury-card min-w-0 p-5 sm:p-6">
            <div class="flex items-center justify-between gap-2">
              <h2 class="font-display text-2xl font-semibold text-[#1C1917]">{{ editingTaxRuleId() ? 'Edit GST Slab' : 'Dynamic GST Tax Rules' }}</h2>
              @if (editingTaxRuleId()) {
                <button mat-stroked-button type="button" (click)="cancelEditTaxRule()" class="!rounded-full">New Slab</button>
              }
            </div>
            <form (ngSubmit)="saveTaxRule()" class="mt-4 grid gap-3">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label for="tax-min-tariff" class="luxury-label">Min Tariff (₹)</label>
                  <input id="tax-min-tariff" type="number" name="minTariff" [(ngModel)]="taxForm.minNightlyTariff" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                </div>
                <div>
                  <label for="tax-max-tariff" class="luxury-label">Max Tariff (₹)</label>
                  <input id="tax-max-tariff" type="number" name="maxTariff" [(ngModel)]="taxForm.maxNightlyTariff" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                </div>
                <div>
                  <label for="tax-gst-pct" class="luxury-label">GST %</label>
                  <input id="tax-gst-pct" type="number" name="gstPct" [(ngModel)]="taxForm.gstPct" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <div class="flex items-center justify-between">
                  <span class="luxury-label">Effective Dates (From → Optional To)</span>
                  @if (taxForm.effectiveTo) {
                    <button
                      type="button"
                      (click)="taxForm.effectiveTo = ''"
                      class="text-[11px] font-semibold text-[#1F3A32] hover:underline"
                    >
                      Make Open-Ended
                    </button>
                  }
                </div>
                <button
                  type="button"
                  (click)="taxCalendarOpen.set(true)"
                  data-testid="tax-dates-btn"
                  class="mt-1 flex w-full items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2 text-left transition hover:border-[#1F3A32]"
                >
                  <div class="grid min-w-0 flex-1 grid-cols-2 gap-2">
                    <div class="min-w-0">
                      <span class="block text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">Effective From</span>
                      <span data-testid="tax-eff-from-display" class="tabular-nums block truncate text-xs font-semibold text-[#1C1917]">
                        {{ formatDateLabel(taxForm.effectiveFrom) }}
                      </span>
                    </div>
                    <div class="min-w-0 border-l border-[#E7E0D6] pl-2">
                      <span class="block text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">Effective To</span>
                      <span data-testid="tax-eff-to-display" class="tabular-nums block truncate text-xs font-semibold text-[#1C1917]">
                        {{ taxForm.effectiveTo ? formatDateLabel(taxForm.effectiveTo) : 'Ongoing' }}
                      </span>
                    </div>
                  </div>
                  <svg class="h-4 w-4 shrink-0 text-[#1F3A32]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                  </svg>
                </button>
              </div>
              <div>
                <label for="tax-desc" class="luxury-label">Description</label>
                <input id="tax-desc" type="text" name="taxDesc" [(ngModel)]="taxForm.description" class="luxury-input mt-1 w-full px-3 py-2 text-sm" />
              </div>
              <button mat-flat-button color="primary" type="submit" [disabled]="saving()" class="!rounded-full">
                {{ editingTaxRuleId() ? 'Update Tax Slab' : 'Save Tax Slab' }}
              </button>
            </form>

            <div class="mt-4 space-y-2 text-xs">
              @for (t of taxRules(); track t.id) {
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-3">
                  <span class="tabular-nums text-[#1C1917]">
                    {{ t.minNightlyTariff | inr }}–{{ t.maxNightlyTariff !== null ? (t.maxNightlyTariff | inr) : '∞' }}
                    → <strong>{{ t.gstPct }}% GST</strong> ({{ t.description }})
                  </span>
                  <div class="flex gap-1.5">
                    <button mat-stroked-button type="button" (click)="editTaxRule(t)" class="!rounded-full">Edit</button>
                    <button mat-stroked-button color="warn" type="button" (click)="deleteTaxRule(t.id)" class="!rounded-full">Delete</button>
                  </div>
                </div>
              }
            </div>
          </mat-card>
        </div>
      }
    </div>

    <app-guest-availability-calendar
      [(open)]="overrideCalendarOpen"
      [(checkIn)]="overrideForm.startDate"
      [(checkOut)]="overrideForm.endDate"
      [allowPast]="true"
      [maxMonthsAhead]="108"
    />

    <app-guest-availability-calendar
      [(open)]="taxCalendarOpen"
      [(checkIn)]="taxForm.effectiveFrom"
      [(checkOut)]="taxForm.effectiveTo"
      [allowPast]="true"
      [maxMonthsAhead]="108"
    />
  `,
})
export class AdminPricingPageComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);

  readonly loading = signal(true);
  readonly properties = signal<PropertyDto[]>([]);
  readonly units = signal<UnitDto[]>([]);
  readonly pricingOverrides = signal<PricingOverrideDto[]>([]);
  readonly taxRules = signal<TaxRuleDto[]>([]);
  readonly editingTaxRuleId = signal<string | null>(null);
  readonly overrideCalendarOpen = signal(false);
  readonly taxCalendarOpen = signal(false);
  readonly saving = signal(false);
  readonly statusMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  readonly propertyOptions = computed<LuxurySelectOption<string>[]>(() =>
    this.properties().map((p) => ({ value: p.id, label: p.name })),
  );
  readonly unitOptions = computed<LuxurySelectOption<string>[]>(() =>
    this.units().map((u) => ({ value: u.id, label: u.name, hint: u.unitType })),
  );

  formatDateLabel(iso: string): string {
    return formatStayDateLabel(iso, 'Select date');
  }

  selectedPropertyId = '';
  selectedOverrideUnitId = '';

  overrideForm = {
    startDate: todayLocalIso(),
    endDate: addDaysLocal(todayLocalIso(), 2),
    nightlyPrice: 25000,
    minNights: 2,
    label: 'Peak Season',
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
    this.loading.set(true);
    this.api.listProperties().subscribe({
      next: (page) => {
        this.properties.set(page.content);
        this.loading.set(false);
        if (!this.selectedPropertyId && page.content.length > 0) {
          this.selectedPropertyId = page.content[0].id;
          this.loadUnits(this.selectedPropertyId);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(parseProblemError(err, 'Failed loading properties').message);
      },
    });
    this.api.listTaxRules().subscribe({ next: (list) => this.taxRules.set(list) });
  }

  loadUnits(propertyId: string): void {
    if (!propertyId) return;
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
