import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatTabsModule } from '@angular/material/tabs';
import { Subject, catchError, forkJoin, of, switchMap } from 'rxjs';
import {
  Gstr8ReportResponse,
  InrCurrencyPipe,
  InvoiceSummaryDto,
  PayoutLedgerEntryDto,
  ToastService,
  currentMonthLocalIso,
  parseProblemError,
  sumInr,
} from '@homestay/shared-models';
import { AdminApiService } from './admin-api.service';
import { LuxuryMonthPickerComponent } from '../../shared/ui/luxury-month-picker.component';

@Component({
  selector: 'app-admin-finance',
  imports: [FormsModule, MatCardModule, MatButtonModule, MatTabsModule, InrCurrencyPipe, LuxuryMonthPickerComponent],
  template: `
    <div class="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:py-8">
      <div class="flex flex-wrap items-end justify-between gap-4 border-b border-[#E7E0D6] pb-5">
        <div>
          <p class="eyebrow-luxury text-[#9A4E2A]">India GST ECO &amp; Settlements</p>
          <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917] sm:text-4xl">Finance Ledger, Settlements &amp; GSTR-8</h1>
          <p class="mt-1 text-sm text-[#57534E]">Append-only homeowner payouts, sequential FY GST invoices, and Section 52 0.5% TCS exports.</p>
        </div>

        <div class="flex items-end gap-3">
          <div>
            <span class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Tax / Payout Month</span>
            <div class="mt-1 flex items-center gap-2">
              <app-luxury-month-picker
                [value]="selectedMonth"
                (valueChange)="onMonthChange($event)"
                ariaLabel="Tax / Payout Month"
                inputId="fin-month"
                testId="fin-month"
              />
              @if (selectedMonth) {
                <button
                  type="button"
                  (click)="onMonthChange('')"
                  data-testid="fin-month-clear"
                  class="rounded-full border border-[#E7E0D6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#57534E] hover:border-[#1F3A32]"
                >
                  All
                </button>
              }
            </div>
          </div>
        </div>
      </div>

      @if (feedback()) {
        <div class="rounded-2xl border border-[#166534]/25 bg-emerald-50/80 p-3.5 text-sm text-[#166534]">{{ feedback() }}</div>
      }
      @if (errorMsg()) {
        <div class="rounded-2xl border border-[#B91C1C]/30 bg-red-50/80 p-3.5 text-sm text-[#B91C1C]" role="alert">{{ errorMsg() }}</div>
      }

      @if (settleTarget(); as target) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          data-testid="settle-modal"
        >
          <div class="w-full max-w-md rounded-2xl border border-[#E7E0D6] bg-white p-6 shadow-xl">
            <p class="eyebrow-luxury text-[#9A4E2A]">Bank Remittance</p>
            <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Settle Payout · {{ target.bookingCode }}</h2>
            <p class="mt-1 text-xs text-[#57534E]">
              Owner: <strong class="text-[#1C1917]">{{ target.ownerName }}</strong> · Net Payout: <strong class="tabular-nums text-[#166534]">{{ target.netOwnerPayout | inr:2 }}</strong>
            </p>
            <div class="mt-4">
              <label for="settle-utr" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
                Bank UTR / NEFT Settlement Reference
              </label>
              <input
                id="settle-utr"
                type="text"
                [(ngModel)]="settleRef"
                placeholder="e.g. NEFT-2026-009182"
                data-testid="settle-utr-input"
                class="luxury-input mt-1 w-full px-3.5 py-2 text-sm"
              />
            </div>
            <div class="mt-5 flex justify-end gap-3">
              <button
                mat-stroked-button
                type="button"
                (click)="settleTarget.set(null)"
                data-testid="abort-settle-btn"
                class="!rounded-full"
              >
                Cancel
              </button>
              <button
                mat-flat-button
                color="primary"
                type="button"
                [disabled]="busy() || !settleRef.trim()"
                (click)="confirmSettle()"
                data-testid="confirm-settle-btn"
                class="!rounded-full"
              >
                {{ busy() ? 'Settling...' : 'Confirm Settlement' }}
              </button>
            </div>
          </div>
        </div>
      }

      @if (loading()) {
        <div class="space-y-3">
          <div class="h-14 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          <div class="h-44 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
        </div>
      } @else {
        <mat-tab-group>
          <mat-tab label="Payout Ledger">
            <mat-card tabindex="0" role="region" aria-label="Admin payout ledger table" class="luxury-card mt-5 w-full min-w-0 max-w-full overflow-x-auto p-5">
              <table class="w-full text-left text-xs">
                <thead class="border-b border-[#E7E0D6] bg-[#FAF8F5] text-[10px] uppercase tracking-wider text-[#57534E]">
                  <tr>
                    <th class="px-3 py-3">Booking</th>
                    <th class="px-3 py-3">Owner / Property</th>
                    <th class="px-3 py-3">Entry</th>
                    <th class="px-3 py-3 text-right">Fee + GST</th>
                    <th class="px-3 py-3 text-right">TCS</th>
                    <th class="px-3 py-3 text-right">Net Payout</th>
                    <th class="px-3 py-3">Settlement</th>
                    <th class="px-3 py-3">Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#E7E0D6]">
                  @for (e of ledger(); track e.id) {
                    <tr class="transition hover:bg-[#FAF8F5]/80">
                      <td class="tabular-nums px-3 py-3.5 font-semibold text-[#1C1917]">{{ e.bookingCode }}</td>
                      <td class="px-3 py-3.5">{{ e.ownerName }}<br /><span class="text-[#57534E]">{{ e.propertyName }}</span></td>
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
                      <td class="tabular-nums px-3 py-3.5 text-right">{{ sumInr(e.platformCommission, e.gstOnCommission) | inr:2 }}</td>
                      <td class="tabular-nums px-3 py-3.5 text-right">{{ e.tcsDeducted | inr:2 }}</td>
                      <td class="tabular-nums px-3 py-3.5 text-right font-semibold text-[#1C1917]">{{ e.netOwnerPayout | inr:2 }}</td>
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
                      <td class="px-3 py-3.5">
                        @if (e.settlementStatus === 'PENDING') {
                          <button
                            mat-stroked-button
                            type="button"
                            (click)="settle(e)"
                            [disabled]="busy()"
                            data-testid="admin-settle-btn"
                            class="!rounded-full"
                          >
                            Mark Settled
                          </button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="8" class="py-8 text-center text-[#57534E]">No ledger rows in selected month.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </mat-card>
          </mat-tab>

          <mat-tab label="Monthly GSTR-8 (Section 52)">
            <div class="mt-5 space-y-5">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <h2 class="tabular-nums font-display text-2xl font-semibold text-[#1C1917]">GSTR-8 Summary ({{ selectedMonth }})</h2>
                <button mat-flat-button color="primary" type="button" (click)="downloadGstr8Csv()" data-testid="gstr8-csv-btn" class="!rounded-full">
                  Export GSTR-8 CSV
                </button>
              </div>

              @if (gstr8(); as g) {
                <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <mat-card class="luxury-card border-t-2 border-t-[#1F3A32] p-4">
                    <span class="eyebrow-luxury text-[10px]">Section 52 Supplies</span>
                    <p class="tabular-nums mt-1.5 font-display text-2xl font-semibold text-[#1C1917]">{{ g.totalTaxableSupplies | inr:2 }}</p>
                  </mat-card>
                  <mat-card class="luxury-card border-t-2 border-t-[#D6CDC0] p-4">
                    <span class="eyebrow-luxury text-[10px]">IGST TCS (0.5%)</span>
                    <p class="tabular-nums mt-1.5 font-display text-2xl font-semibold text-[#1C1917]">{{ g.totalIgstTcs | inr:2 }}</p>
                  </mat-card>
                  <mat-card class="luxury-card border-t-2 border-t-[#D6CDC0] p-4">
                    <span class="eyebrow-luxury text-[10px]">CGST TCS (0.25%)</span>
                    <p class="tabular-nums mt-1.5 font-display text-2xl font-semibold text-[#1C1917]">{{ g.totalCgstTcs | inr:2 }}</p>
                  </mat-card>
                  <mat-card class="luxury-card border-t-2 border-t-[#D6CDC0] p-4">
                    <span class="eyebrow-luxury text-[10px]">SGST TCS (0.25%)</span>
                    <p class="tabular-nums mt-1.5 font-display text-2xl font-semibold text-[#1C1917]">{{ g.totalSgstTcs | inr:2 }}</p>
                  </mat-card>
                  <mat-card class="luxury-card border-t-2 border-t-[#166534] bg-[#F2ECE4]/45 p-4">
                    <span class="eyebrow-luxury text-[10px]">Total TCS Collected</span>
                    <p class="tabular-nums mt-1.5 font-display text-2xl font-semibold text-[#166534]" data-testid="gstr8-total-tcs">{{ g.totalTcsDeducted | inr:2 }}</p>
                  </mat-card>
                </div>

                <mat-card tabindex="0" role="region" aria-label="GSTR-8 TCS breakdown table" class="luxury-card w-full min-w-0 max-w-full overflow-x-auto p-5">
                  <table class="w-full text-left text-xs">
                    <thead class="border-b border-[#E7E0D6] bg-[#FAF8F5] text-[10px] uppercase tracking-wider text-[#57534E]">
                      <tr>
                        <th class="px-2 py-2.5">Owner GSTIN</th>
                        <th class="px-2 py-2.5">Property</th>
                        <th class="px-2 py-2.5">Booking</th>
                        <th class="px-2 py-2.5">Type</th>
                        <th class="px-2 py-2.5 text-right">Net Taxable</th>
                        <th class="px-2 py-2.5 text-right">Total TCS</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-[#E7E0D6]">
                      @for (r of g.rows; track r.bookingCode + r.entryType) {
                        <tr class="hover:bg-[#FAF8F5]/70">
                          <td class="px-2 py-2.5 font-mono text-[#57534E]">{{ r.ownerGstin || 'N/A' }}</td>
                          <td class="px-2 py-2.5">{{ r.propertyName }}</td>
                          <td class="tabular-nums px-2 py-2.5 font-semibold text-[#1C1917]">{{ r.bookingCode }}</td>
                          <td class="px-2 py-2.5">{{ r.entryType }}</td>
                          <td class="tabular-nums px-2 py-2.5 text-right">{{ r.netTaxableValue | inr:2 }}</td>
                          <td class="tabular-nums px-2 py-2.5 text-right font-semibold text-[#1C1917]">{{ r.totalTcsAmount | inr:2 }}</td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="6" class="py-8 text-center text-[#57534E]">No Section 52 registered entries in {{ g.month }}.</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </mat-card>
              }
            </div>
          </mat-tab>

          <mat-tab label="Sequential FY Invoices">
            <mat-card tabindex="0" role="region" aria-label="Sequential FY invoices table" class="luxury-card mt-5 w-full min-w-0 max-w-full overflow-x-auto p-5">
              <table class="w-full text-left text-xs">
                <thead class="border-b border-[#E7E0D6] bg-[#FAF8F5] text-[10px] uppercase tracking-wider text-[#57534E]">
                  <tr>
                    <th class="px-2 py-2.5">Invoice #</th>
                    <th class="px-2 py-2.5">FY</th>
                    <th class="px-2 py-2.5">Booking</th>
                    <th class="px-2 py-2.5">Type</th>
                    <th class="px-2 py-2.5 text-right">Taxable</th>
                    <th class="px-2 py-2.5 text-right">GST</th>
                    <th class="px-2 py-2.5 text-right">Total</th>
                    <th class="px-2 py-2.5">PDF</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#E7E0D6]">
                  @for (inv of invoices(); track inv.id) {
                    <tr class="hover:bg-[#FAF8F5]/70">
                      <td class="px-2 py-2.5 font-mono font-semibold text-[#1C1917]">{{ inv.invoiceNumber }}</td>
                      <td class="tabular-nums px-2 py-2.5">{{ inv.financialYear }}</td>
                      <td class="tabular-nums px-2 py-2.5">{{ inv.bookingCode }}</td>
                      <td class="px-2 py-2.5">{{ inv.invoiceType }}</td>
                      <td class="tabular-nums px-2 py-2.5 text-right">{{ inv.taxableAmount | inr:2 }}</td>
                      <td class="tabular-nums px-2 py-2.5 text-right">{{ inv.gstAmount | inr:2 }}</td>
                      <td class="tabular-nums px-2 py-2.5 text-right font-semibold text-[#1C1917]">{{ inv.totalAmount | inr:2 }}</td>
                      <td class="px-2 py-2.5">
                        <button
                          mat-stroked-button
                          type="button"
                          (click)="downloadInvoicePdf(inv.id, inv.invoiceNumber)"
                          data-testid="admin-invoice-pdf-btn"
                          class="!rounded-full"
                        >
                          PDF
                        </button>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="8" class="py-8 text-center text-[#57534E]">No invoices generated in this period.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </mat-card>
          </mat-tab>
        </mat-tab-group>
      }
    </div>
  `,
})
export class AdminFinancePageComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly financeLoad$ = new Subject<string>();
  private activeMonthKey: string | null = null;

  readonly sumInr = sumInr;
  readonly loading = signal(true);
  readonly ledger = signal<PayoutLedgerEntryDto[]>([]);
  readonly gstr8 = signal<Gstr8ReportResponse | null>(null);
  readonly invoices = signal<InvoiceSummaryDto[]>([]);
  readonly busy = signal(false);
  readonly settleTarget = signal<PayoutLedgerEntryDto | null>(null);
  readonly feedback = signal<string | null>(null);
  readonly errorMsg = signal<string | null>(null);

  settleRef = '';
  selectedMonth = currentMonthLocalIso();

  constructor() {
    this.financeLoad$
      .pipe(
        switchMap((month) => {
          const m = month || undefined;
          return forkJoin({
            ledger: this.api.listFinanceLedger(m).pipe(
              catchError((err) => {
                this.errorMsg.set(parseProblemError(err, 'Failed loading ledger').message);
                return of<PayoutLedgerEntryDto[] | null>(null);
              }),
            ),
            gstr8: this.api.getGstr8(m).pipe(
              catchError((err) => {
                this.toast.error(parseProblemError(err, 'Failed loading GSTR-8').message);
                return of<Gstr8ReportResponse | null>(null);
              }),
            ),
            invoices: this.api.listInvoices(m).pipe(
              catchError((err) => {
                this.toast.error(parseProblemError(err, 'Failed loading invoices').message);
                return of<InvoiceSummaryDto[] | null>(null);
              }),
            ),
          });
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ ledger, gstr8, invoices }) => {
        if (ledger !== null) {
          this.ledger.set(ledger);
        }
        if (gstr8 !== null) {
          this.gstr8.set(gstr8);
        }
        if (invoices !== null) {
          this.invoices.set(invoices);
        }
        this.loading.set(false);
      });
  }

  ngOnInit(): void {
    this.loadAll();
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
    this.loadAll();
  }

  loadAll(): void {
    this.activeMonthKey = this.selectedMonth;
    this.errorMsg.set(null);
    this.loading.set(true);
    this.financeLoad$.next(this.selectedMonth);
  }

  settle(entry: PayoutLedgerEntryDto): void {
    if (this.busy()) return;
    this.settleRef = '';
    this.settleTarget.set(entry);
  }

  confirmSettle(): void {
    const target = this.settleTarget();
    const ref = this.settleRef.trim();
    if (!target || !ref || this.busy()) return;
    this.busy.set(true);
    this.api.markLedgerSettled(target.id, ref).subscribe({
      next: () => {
        this.busy.set(false);
        this.settleTarget.set(null);
        const msg = `Ledger entry marked SETTLED (${ref}).`;
        this.feedback.set(msg);
        this.toast.success(msg);
        this.loadAll();
      },
      error: (err) => {
        this.busy.set(false);
        const msg = parseProblemError(err, 'Settlement update failed').message;
        this.errorMsg.set(msg);
        this.toast.error(msg);
      },
    });
  }

  downloadInvoicePdf(invoiceId: string, invoiceNumber: string): void {
    this.api.downloadInvoicePdf(invoiceId).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${invoiceNumber.replace(/\//g, '-')}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (err) => this.toast.error(parseProblemError(err, 'Failed downloading invoice PDF').message),
    });
  }

  downloadGstr8Csv(): void {
    this.api.exportGstr8Csv(this.selectedMonth || undefined).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `gstr8-${this.selectedMonth || 'current'}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (err) => this.toast.error(parseProblemError(err, 'Failed exporting GSTR-8 CSV').message),
    });
  }
}
