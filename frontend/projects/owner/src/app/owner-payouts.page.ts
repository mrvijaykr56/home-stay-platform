import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import {
  InrCurrencyPipe,
  OwnerPayoutSummaryResponse,
  ToastService,
  parseProblemError,
  sumInr,
} from '@homestay/shared-models';
import { OwnerApiService } from './owner-api.service';
import { OwnerNavComponent } from './owner-nav.component';

@Component({
  selector: 'app-owner-payouts',
  imports: [OwnerNavComponent, FormsModule, MatCardModule, MatButtonModule, InrCurrencyPipe],
  template: `
    <div class="mx-auto max-w-6xl p-4 sm:p-6">
      <app-owner-nav />

      <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-stone-900">Immutable Payout Statements</h1>
          <p class="text-sm text-stone-600">Append-only booking earnings and Section 52 / Section 9(5) reconciliation.</p>
        </div>

        <div class="flex flex-wrap items-end gap-3">
          <div>
            <label for="payout-month" class="block text-[11px] font-semibold uppercase text-stone-500">Filter Month</label>
            <input
              id="payout-month"
              type="month"
              [(ngModel)]="selectedMonth"
              (ngModelChange)="loadPayouts()"
              class="mt-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <button mat-stroked-button type="button" (click)="downloadCsv()" data-testid="owner-payout-csv-btn">
            Download CSV
          </button>
          <button mat-flat-button color="primary" type="button" (click)="downloadPdf()" data-testid="owner-payout-pdf-btn">
            Download PDF
          </button>
        </div>
      </div>

      @if (errorMsg()) {
        <div class="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{{ errorMsg() }}</div>
      }

      @if (loading()) {
        <div class="space-y-4">
          <div class="grid gap-4 sm:grid-cols-4">
            <div class="h-24 animate-pulse rounded-xl bg-stone-200"></div>
            <div class="h-24 animate-pulse rounded-xl bg-stone-200"></div>
            <div class="h-24 animate-pulse rounded-xl bg-stone-200"></div>
            <div class="h-24 animate-pulse rounded-xl bg-stone-200"></div>
          </div>
          <div class="h-44 animate-pulse rounded-xl bg-stone-200"></div>
        </div>
      } @else if (summary(); as s) {
        <div class="mb-6 grid gap-4 sm:grid-cols-4">
          <mat-card class="p-4">
            <span class="text-xs uppercase text-stone-500">Gross Stay + Meals</span>
            <p class="mt-2 text-xl font-semibold">{{ sumInr(s.totalGrossTariff, s.totalMealRevenue) | inr }}</p>
          </mat-card>
          <mat-card class="p-4">
            <span class="text-xs uppercase text-stone-500">Platform Fee + 18% GST</span>
            <p class="mt-2 text-xl font-semibold">{{ sumInr(s.totalCommission, s.totalGstOnCommission) | inr }}</p>
          </mat-card>
          <mat-card class="p-4">
            <span class="text-xs uppercase text-stone-500">Section 52 TCS (0.5%)</span>
            <p class="mt-2 text-xl font-semibold">{{ s.totalTcsDeducted | inr }}</p>
          </mat-card>
          <mat-card class="p-4">
            <span class="text-xs uppercase text-stone-500">Net Payout (Settled / Pending)</span>
            <p class="mt-2 text-xl font-semibold text-emerald-700" data-testid="owner-net-total">{{ s.totalNetPayout | inr }}</p>
            <p class="text-[11px] text-stone-500">Settled: {{ s.settledPayout | inr }} · Pending: {{ s.pendingPayout | inr }}</p>
          </mat-card>
        </div>

        <mat-card class="min-w-0 overflow-x-auto p-4">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-stone-200 uppercase text-stone-500">
              <tr>
                <th class="py-2 pr-3">Booking</th>
                <th class="py-2 pr-3">Property</th>
                <th class="py-2 pr-3">Type</th>
                <th class="py-2 pr-3 text-right">Tariff+Meals</th>
                <th class="py-2 pr-3 text-right">Fee+GST</th>
                <th class="py-2 pr-3 text-right">TCS</th>
                <th class="py-2 pr-3 text-right">Net Payout</th>
                <th class="py-2">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-stone-100">
              @for (e of s.entries; track e.id) {
                <tr>
                  <td class="py-2.5 pr-3 font-medium text-stone-900">{{ e.bookingCode }}</td>
                  <td class="py-2.5 pr-3">{{ e.propertyName }}</td>
                  <td class="py-2.5 pr-3">
                    <span
                      class="rounded px-2 py-0.5 text-[10px] font-medium"
                      [class.bg-emerald-100]="e.entryType === 'BOOKING'"
                      [class.text-emerald-800]="e.entryType === 'BOOKING'"
                      [class.bg-red-100]="e.entryType === 'REFUND_ADJUSTMENT'"
                      [class.text-red-800]="e.entryType === 'REFUND_ADJUSTMENT'"
                    >
                      {{ e.entryType }}
                    </span>
                  </td>
                  <td class="py-2.5 pr-3 text-right">{{ sumInr(e.grossTariff, e.mealRevenue) | inr }}</td>
                  <td class="py-2.5 pr-3 text-right">{{ sumInr(e.platformCommission, e.gstOnCommission) | inr }}</td>
                  <td class="py-2.5 pr-3 text-right">{{ e.tcsDeducted | inr }}</td>
                  <td class="py-2.5 pr-3 text-right font-semibold">{{ e.netOwnerPayout | inr }}</td>
                  <td class="py-2.5">
                    <span>{{ e.settlementStatus }}</span>
                    @if (e.settlementReference) {
                      <span class="ml-1 text-stone-500">({{ e.settlementReference }})</span>
                    }
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="8" class="py-6 text-center text-stone-500">No ledger entries recorded for this period.</td>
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

  readonly sumInr = sumInr;
  readonly loading = signal(true);
  readonly summary = signal<OwnerPayoutSummaryResponse | null>(null);
  readonly errorMsg = signal<string | null>(null);
  selectedMonth = '';

  ngOnInit(): void {
    this.loadPayouts();
  }

  loadPayouts(): void {
    this.loading.set(true);
    this.api.getPayouts(this.selectedMonth || undefined).subscribe({
      next: (res) => {
        this.summary.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(parseProblemError(err, 'Unable to load payout statements').message);
      },
    });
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
