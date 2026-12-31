import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatTabsModule } from '@angular/material/tabs';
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

@Component({
  selector: 'app-admin-finance',
  imports: [FormsModule, MatCardModule, MatButtonModule, MatTabsModule, InrCurrencyPipe],
  template: `
    <div class="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-slate-900">Finance Ledger, Settlements &amp; GSTR-8</h1>
          <p class="text-sm text-slate-600">Append-only homeowner payouts, sequential FY GST invoices, and Section 52 0.5% TCS exports.</p>
        </div>

        <div class="flex items-end gap-3">
          <div>
            <label for="fin-month" class="block text-[11px] font-semibold uppercase text-slate-500">Tax / Payout Month</label>
            <input
              id="fin-month"
              type="month"
              [(ngModel)]="selectedMonth"
              (ngModelChange)="loadAll()"
              class="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
        </div>
      </div>

      @if (feedback()) {
        <div class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{{ feedback() }}</div>
      }
      @if (errorMsg()) {
        <div class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{{ errorMsg() }}</div>
      }

      @if (settleTarget(); as target) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="settle-modal"
        >
          <div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 class="text-lg font-semibold text-slate-900">Settle Payout · {{ target.bookingCode }}</h2>
            <p class="mt-1 text-xs text-slate-600">
              Owner: {{ target.ownerName }} · Net Payout: <strong>{{ target.netOwnerPayout | inr:2 }}</strong>
            </p>
            <div class="mt-4">
              <label for="settle-utr" class="block text-[11px] font-semibold uppercase text-slate-500">
                Bank UTR / NEFT Settlement Reference
              </label>
              <input
                id="settle-utr"
                type="text"
                [(ngModel)]="settleRef"
                placeholder="e.g. NEFT-2026-009182"
                data-testid="settle-utr-input"
                class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div class="mt-5 flex justify-end gap-3">
              <button
                mat-stroked-button
                type="button"
                (click)="settleTarget.set(null)"
                data-testid="abort-settle-btn"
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
              >
                {{ busy() ? 'Settling...' : 'Confirm Settlement' }}
              </button>
            </div>
          </div>
        </div>
      }

      @if (loading()) {
        <div class="space-y-3">
          <div class="h-14 animate-pulse rounded-xl bg-slate-200"></div>
          <div class="h-44 animate-pulse rounded-xl bg-slate-200"></div>
        </div>
      } @else {
        <mat-tab-group>
          <mat-tab label="Payout Ledger">
            <mat-card class="mt-4 w-full min-w-0 max-w-full overflow-x-auto p-4">
              <table class="w-full text-left text-xs">
                <thead class="border-b border-slate-200 uppercase text-slate-500">
                  <tr>
                    <th class="py-2 pr-3">Booking</th>
                    <th class="py-2 pr-3">Owner / Property</th>
                    <th class="py-2 pr-3">Entry</th>
                    <th class="py-2 pr-3 text-right">Fee + GST</th>
                    <th class="py-2 pr-3 text-right">TCS</th>
                    <th class="py-2 pr-3 text-right">Net Payout</th>
                    <th class="py-2 pr-3">Settlement</th>
                    <th class="py-2">Action</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  @for (e of ledger(); track e.id) {
                    <tr>
                      <td class="py-2.5 pr-3 font-semibold">{{ e.bookingCode }}</td>
                      <td class="py-2.5 pr-3">{{ e.ownerName }}<br /><span class="text-slate-500">{{ e.propertyName }}</span></td>
                      <td class="py-2.5 pr-3">{{ e.entryType }}</td>
                      <td class="py-2.5 pr-3 text-right">{{ sumInr(e.platformCommission, e.gstOnCommission) | inr:2 }}</td>
                      <td class="py-2.5 pr-3 text-right">{{ e.tcsDeducted | inr:2 }}</td>
                      <td class="py-2.5 pr-3 text-right font-semibold">{{ e.netOwnerPayout | inr:2 }}</td>
                      <td class="py-2.5 pr-3">{{ e.settlementStatus }} {{ e.settlementReference ? '(' + e.settlementReference + ')' : '' }}</td>
                      <td class="py-2.5">
                        @if (e.settlementStatus === 'PENDING') {
                          <button
                            mat-stroked-button
                            type="button"
                            (click)="settle(e)"
                            [disabled]="busy()"
                            data-testid="admin-settle-btn"
                          >
                            Mark Settled
                          </button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="8" class="py-6 text-center text-slate-500">No ledger rows in selected month.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </mat-card>
          </mat-tab>

          <mat-tab label="Monthly GSTR-8 (Section 52)">
            <div class="mt-4 space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <h2 class="text-lg font-medium text-slate-900">GSTR-8 Summary ({{ selectedMonth }})</h2>
                <button mat-flat-button color="primary" type="button" (click)="downloadGstr8Csv()" data-testid="gstr8-csv-btn">
                  Export GSTR-8 CSV
                </button>
              </div>

              @if (gstr8(); as g) {
                <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <mat-card class="p-4">
                    <span class="text-xs uppercase text-slate-500">Section 52 Supplies</span>
                    <p class="mt-1 text-xl font-semibold">{{ g.totalTaxableSupplies | inr:2 }}</p>
                  </mat-card>
                  <mat-card class="p-4">
                    <span class="text-xs uppercase text-slate-500">IGST TCS (0.5%)</span>
                    <p class="mt-1 text-xl font-semibold">{{ g.totalIgstTcs | inr:2 }}</p>
                  </mat-card>
                  <mat-card class="p-4">
                    <span class="text-xs uppercase text-slate-500">CGST TCS (0.25%)</span>
                    <p class="mt-1 text-xl font-semibold">{{ g.totalCgstTcs | inr:2 }}</p>
                  </mat-card>
                  <mat-card class="p-4">
                    <span class="text-xs uppercase text-slate-500">SGST TCS (0.25%)</span>
                    <p class="mt-1 text-xl font-semibold">{{ g.totalSgstTcs | inr:2 }}</p>
                  </mat-card>
                  <mat-card class="p-4">
                    <span class="text-xs uppercase text-slate-500">Total TCS Collected</span>
                    <p class="mt-1 text-xl font-semibold text-emerald-700" data-testid="gstr8-total-tcs">{{ g.totalTcsDeducted | inr:2 }}</p>
                  </mat-card>
                </div>

                <mat-card class="w-full min-w-0 max-w-full overflow-x-auto p-4">
                  <table class="w-full text-left text-xs">
                    <thead class="border-b border-slate-200 uppercase text-slate-500">
                      <tr>
                        <th class="py-2 pr-3">Owner GSTIN</th>
                        <th class="py-2 pr-3">Property</th>
                        <th class="py-2 pr-3">Booking</th>
                        <th class="py-2 pr-3">Type</th>
                        <th class="py-2 pr-3 text-right">Net Taxable</th>
                        <th class="py-2 pr-3 text-right">Total TCS</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-100">
                      @for (r of g.rows; track r.bookingCode + r.entryType) {
                        <tr>
                          <td class="py-2 pr-3 font-mono">{{ r.ownerGstin || 'N/A' }}</td>
                          <td class="py-2 pr-3">{{ r.propertyName }}</td>
                          <td class="py-2 pr-3 font-semibold">{{ r.bookingCode }}</td>
                          <td class="py-2 pr-3">{{ r.entryType }}</td>
                          <td class="py-2 pr-3 text-right">{{ r.netTaxableValue | inr:2 }}</td>
                          <td class="py-2 pr-3 text-right font-semibold">{{ r.totalTcsAmount | inr:2 }}</td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="6" class="py-6 text-center text-slate-500">No Section 52 registered entries in {{ g.month }}.</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </mat-card>
              }
            </div>
          </mat-tab>

          <mat-tab label="Sequential FY Invoices">
            <mat-card class="mt-4 w-full min-w-0 max-w-full overflow-x-auto p-4">
              <table class="w-full text-left text-xs">
                <thead class="border-b border-slate-200 uppercase text-slate-500">
                  <tr>
                    <th class="py-2 pr-3">Invoice #</th>
                    <th class="py-2 pr-3">FY</th>
                    <th class="py-2 pr-3">Booking</th>
                    <th class="py-2 pr-3">Type</th>
                    <th class="py-2 pr-3 text-right">Taxable</th>
                    <th class="py-2 pr-3 text-right">GST</th>
                    <th class="py-2 pr-3 text-right">Total</th>
                    <th class="py-2">PDF</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  @for (inv of invoices(); track inv.id) {
                    <tr>
                      <td class="py-2 pr-3 font-mono font-semibold">{{ inv.invoiceNumber }}</td>
                      <td class="py-2 pr-3">{{ inv.financialYear }}</td>
                      <td class="py-2 pr-3">{{ inv.bookingCode }}</td>
                      <td class="py-2 pr-3">{{ inv.invoiceType }}</td>
                      <td class="py-2 pr-3 text-right">{{ inv.taxableAmount | inr:2 }}</td>
                      <td class="py-2 pr-3 text-right">{{ inv.gstAmount | inr:2 }}</td>
                      <td class="py-2 pr-3 text-right font-semibold">{{ inv.totalAmount | inr:2 }}</td>
                      <td class="py-2">
                        <button
                          mat-stroked-button
                          type="button"
                          (click)="downloadInvoicePdf(inv.id, inv.invoiceNumber)"
                          data-testid="admin-invoice-pdf-btn"
                        >
                          PDF
                        </button>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="8" class="py-6 text-center text-slate-500">No invoices generated in this period.</td>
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

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.loading.set(true);
    const m = this.selectedMonth || undefined;
    this.api.listFinanceLedger(m).subscribe({
      next: (rows) => {
        this.ledger.set(rows);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(parseProblemError(err, 'Failed loading ledger').message);
      },
    });
    this.api.getGstr8(m).subscribe({
      next: (rep) => this.gstr8.set(rep),
      error: (err) => this.toast.error(parseProblemError(err, 'Failed loading GSTR-8').message),
    });
    this.api.listInvoices(m).subscribe({
      next: (invs) => this.invoices.set(invs),
      error: (err) => this.toast.error(parseProblemError(err, 'Failed loading invoices').message),
    });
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
