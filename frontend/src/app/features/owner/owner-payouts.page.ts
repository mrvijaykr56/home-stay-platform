import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { EMPTY, Subject, catchError, switchMap } from 'rxjs';
import {
  InrCurrencyPipe,
  OwnerPayoutSummaryResponse,
  ToastService,
  parseProblemError,
  sumInr,
} from '@homestay/shared-models';
import { OwnerApiService } from './owner-api.service';
import { LuxuryMonthPickerComponent } from '../../shared/ui/luxury-month-picker.component';

@Component({
  selector: 'app-owner-payouts',
  imports: [MatCardModule, MatButtonModule, InrCurrencyPipe, LuxuryMonthPickerComponent],
  template: `
    <div class="mx-auto max-w-6xl p-4 sm:p-6 lg:py-8">

      <div class="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#E7E0D6] pb-5">
        <div>
          <p class="eyebrow-luxury text-[#9A4E2A]">Append-Only Ledger</p>
          <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917] sm:text-4xl">Immutable Payout Statements</h1>
          <p class="mt-1 text-sm text-[#57534E]">Append-only booking earnings and Section 52 / Section 9(5) reconciliation.</p>
        </div>

        <div class="flex flex-wrap items-end gap-3">
          <div>
            <span class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Filter Month</span>
            <div class="mt-1 flex items-center gap-2">
              <app-luxury-month-picker
                [value]="selectedMonth"
                (valueChange)="onMonthChange($event)"
                ariaLabel="Filter Payout Month"
                inputId="payout-month"
                testId="payout-month"
              />
              @if (selectedMonth) {
                <button
                  type="button"
                  (click)="onMonthChange('')"
                  data-testid="payout-month-clear"
                  class="rounded-full border border-[#E7E0D6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#57534E] hover:border-[#1F3A32]"
                >
                  All
                </button>
              }
            </div>
          </div>
          <button mat-stroked-button type="button" (click)="downloadCsv()" data-testid="owner-payout-csv-btn" class="!rounded-full">
            Download CSV
          </button>
          <button mat-flat-button color="primary" type="button" (click)="downloadPdf()" data-testid="owner-payout-pdf-btn" class="!rounded-full">
            Download PDF
          </button>
        </div>
      </div>

      @if (errorMsg()) {
        <div class="mb-4 rounded-2xl border border-[#B91C1C]/30 bg-red-50/80 p-3.5 text-sm text-[#B91C1C]">{{ errorMsg() }}</div>
      }

      @if (loading()) {
        <div class="space-y-4">
          <div class="grid gap-4 sm:grid-cols-4">
            <div class="h-24 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
            <div class="h-24 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
            <div class="h-24 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
            <div class="h-24 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          </div>
          <div class="h-44 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
        </div>
      } @else if (summary(); as s) {
        <div class="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <mat-card class="luxury-card border-t-2 border-t-[#1F3A32] p-5">
            <span class="eyebrow-luxury text-[10px]">Gross Stay + Meals</span>
            <p class="tabular-nums mt-2 font-display text-2xl font-semibold text-[#1C1917]">{{ sumInr(s.totalGrossTariff, s.totalMealRevenue) | inr }}</p>
          </mat-card>
          <mat-card class="luxury-card border-t-2 border-t-[#D6CDC0] p-5">
            <span class="eyebrow-luxury text-[10px]">Platform Fee + 18% GST</span>
            <p class="tabular-nums mt-2 font-display text-2xl font-semibold text-[#1C1917]">{{ sumInr(s.totalCommission, s.totalGstOnCommission) | inr }}</p>
          </mat-card>
          <mat-card class="luxury-card border-t-2 border-t-[#9A4E2A] p-5">
            <span class="eyebrow-luxury text-[10px]">Section 52 TCS (0.5%)</span>
            <p class="tabular-nums mt-2 font-display text-2xl font-semibold text-[#1C1917]">{{ s.totalTcsDeducted | inr }}</p>
          </mat-card>
          <mat-card class="luxury-card border-t-2 border-t-[#166534] bg-[#F2ECE4]/45 p-5">
            <span class="eyebrow-luxury text-[10px]">Net Payout (Settled / Pending)</span>
            <p class="tabular-nums mt-2 font-display text-2xl font-semibold text-[#166534]" data-testid="owner-net-total">{{ s.totalNetPayout | inr }}</p>
            <p class="tabular-nums mt-1 text-[11px] text-[#57534E]">Settled: {{ s.settledPayout | inr }} · Pending: {{ s.pendingPayout | inr }}</p>
          </mat-card>
        </div>

        <mat-card tabindex="0" role="region" aria-label="Owner payout ledger table" class="luxury-card min-w-0 overflow-x-auto p-5 sm:p-6">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-[#E7E0D6] bg-[#FAF8F5] text-[10px] uppercase tracking-wider text-[#57534E]">
              <tr>
                <th class="px-3 py-3">Booking</th>
                <th class="px-3 py-3">Property</th>
                <th class="px-3 py-3">Type</th>
                <th class="px-3 py-3 text-right">Tariff+Meals</th>
                <th class="px-3 py-3 text-right">Fee+GST</th>
                <th class="px-3 py-3 text-right">TCS</th>
                <th class="px-3 py-3 text-right">Net Payout</th>
                <th class="px-3 py-3">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#E7E0D6]">
              @for (e of s.entries; track e.id) {
                <tr class="transition hover:bg-[#FAF8F5]/80">
                  <td class="tabular-nums px-3 py-3.5 font-semibold text-[#1C1917]">{{ e.bookingCode }}</td>
                  <td class="px-3 py-3.5 text-[#57534E]">{{ e.propertyName }}</td>
                  <td class="px-3 py-3.5">
                    <span
                      class="rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
                      [class.bg-emerald-50]="e.entryType === 'BOOKING'"
                      [class.text-[#166534]]="e.entryType === 'BOOKING'"
                      [class.bg-red-50]="e.entryType === 'REFUND_ADJUSTMENT'"
                      [class.text-[#B91C1C]]="e.entryType === 'REFUND_ADJUSTMENT'"
                    >
                      {{ e.entryType }}
                    </span>
                  </td>
                  <td class="tabular-nums px-3 py-3.5 text-right">{{ sumInr(e.grossTariff, e.mealRevenue) | inr }}</td>
                  <td class="tabular-nums px-3 py-3.5 text-right">{{ sumInr(e.platformCommission, e.gstOnCommission) | inr }}</td>
                  <td class="tabular-nums px-3 py-3.5 text-right">{{ e.tcsDeducted | inr }}</td>
                  <td class="tabular-nums px-3 py-3.5 text-right font-semibold text-[#1C1917]">{{ e.netOwnerPayout | inr }}</td>
                  <td class="px-3 py-3.5">
                    <span
                      class="inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
                      [class.bg-emerald-50]="e.settlementStatus === 'SETTLED'"
                      [class.text-[#166534]]="e.settlementStatus === 'SETTLED'"
                      [class.bg-[#FEF3C7]]="e.settlementStatus !== 'SETTLED'"
                      [class.text-[#B45309]]="e.settlementStatus !== 'SETTLED'"
                    >
                      {{ e.settlementStatus }}
                    </span>
                    @if (e.settlementReference) {
                      <span class="ml-1.5 font-mono text-[11px] text-[#57534E]">({{ e.settlementReference }})</span>
                    }
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="8" class="py-8 text-center text-[#57534E]">No ledger entries recorded for this period.</td>
                </tr>
              }
            </tbody>
          </table>
        </mat-card>
      }
    </div>
  `,
})
export class OwnerPayoutsPageComponent implements OnInit {
  private readonly api = inject(OwnerApiService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly payoutsLoad$ = new Subject<string>();
  private activeMonthKey: string | null = null;

  readonly sumInr = sumInr;
  readonly loading = signal(true);
  readonly summary = signal<OwnerPayoutSummaryResponse | null>(null);
  readonly errorMsg = signal<string | null>(null);
  selectedMonth = '';

  constructor() {
    this.payoutsLoad$
      .pipe(
        switchMap((month) =>
          this.api.getPayouts(month || undefined).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.errorMsg.set(parseProblemError(err, 'Unable to load payout statements').message);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((res) => {
        this.summary.set(res);
        this.loading.set(false);
      });
  }

  ngOnInit(): void {
    this.loadPayouts();
  }

  onMonthChange(month: string): void {
    if (month && !/^\d{4}-\d{2}$/.test(month)) {
      return;
    }
    const nextMonth = month || '';
    if (nextMonth === this.selectedMonth && this.activeMonthKey === nextMonth) {
      return;
    }
    this.selectedMonth = nextMonth;
    this.loadPayouts();
  }

  loadPayouts(): void {
    this.activeMonthKey = this.selectedMonth;
    this.errorMsg.set(null);
    this.loading.set(true);
    this.payoutsLoad$.next(this.selectedMonth);
  }

  downloadCsv(): void {
    this.api.exportPayoutsCsv(this.selectedMonth || undefined).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `owner-payouts-${this.selectedMonth || 'all'}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (err) => this.toast.error(parseProblemError(err, 'Unable to download CSV statement').message),
    });
  }

  downloadPdf(): void {
    this.api.exportPayoutsPdf(this.selectedMonth || undefined).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `owner-payouts-${this.selectedMonth || 'all'}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (err) => this.toast.error(parseProblemError(err, 'Unable to download PDF statement').message),
    });
  }
}
