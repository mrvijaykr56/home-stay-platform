import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import {
  AdminBookingSummaryResponse,
  BookingHoldResponse,
  BookingStatus,
  InrCurrencyPipe,
  OpsCaretakerAssignmentResponse,
  PropertyDto,
  ToastService,
  UnitDto,
  parseProblemError,
  todayLocalIso,
} from '@homestay/shared-models';
import { AdminApiService } from './admin-api.service';

@Component({
  selector: 'app-admin-bookings',
  imports: [FormsModule, MatCardModule, MatButtonModule, InrCurrencyPipe],
  template: `
    <div class="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div>
        <h1 class="text-2xl font-semibold text-slate-900">Unified Bookings, Manual WhatsApp &amp; Caretakers</h1>
        <p class="text-sm text-slate-600">Create source-aware 60–360 min WhatsApp holds, manage cancellations, and assign property caretakers.</p>
      </div>

      @if (feedback()) {
        <div class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{{ feedback() }}</div>
      }
      @if (errorMsg()) {
        <div class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{{ errorMsg() }}</div>
      }

      @if (confirmCancelCode(); as cancelTarget) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="cancel-confirm-modal"
        >
          <div class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 class="text-lg font-semibold text-slate-900">Cancel Reservation {{ cancelTarget }}?</h2>
            <p class="mt-2 text-sm text-slate-600">
              This will release Leaf-Unit availability blocks, calculate the cancellation refund tier, and append a compensating payout ledger entry.
            </p>
            <div class="mt-5 flex justify-end gap-3">
              <button
                mat-stroked-button
                type="button"
                (click)="confirmCancelCode.set(null)"
                data-testid="abort-cancel-btn"
              >
                Keep Booking
              </button>
              <button
                mat-flat-button
                color="warn"
                type="button"
                [disabled]="busy()"
                (click)="executeCancelBooking()"
                data-testid="confirm-cancel-btn"
              >
                {{ busy() ? 'Cancelling...' : 'Confirm Cancellation' }}
              </button>
            </div>
          </div>
        </div>
      }

      <div class="grid min-w-0 gap-6 lg:grid-cols-3">
        <mat-card class="min-w-0 max-w-full p-5 lg:col-span-2">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-lg font-medium text-slate-900">Unified Reservations ({{ bookings().length }})</h2>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <select
                [(ngModel)]="filterPropertyId"
                (ngModelChange)="loadBookings()"
                aria-label="Filter by property"
                data-testid="bookings-filter-property"
                class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
              >
                <option value="">All Properties</option>
                @for (p of properties(); track p.id) {
                  <option [value]="p.id">{{ p.name }}</option>
                }
              </select>
              <select
                [(ngModel)]="filterStatus"
                (ngModelChange)="loadBookings()"
                aria-label="Filter by status"
                data-testid="bookings-filter-status"
                class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
              >
                <option value="">All Statuses</option>
                <option value="PENDING">PENDING</option>
                <option value="CONFIRMED">CONFIRMED</option>
                <option value="CHECKED_IN">CHECKED_IN</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="CANCELLED">CANCELLED</option>
                <option value="EXPIRED">EXPIRED</option>
              </select>
              <button mat-stroked-button type="button" (click)="loadBookings()">Refresh</button>
            </div>
          </div>

          @if (loadingBookings()) {
            <div class="mt-4 space-y-2">
              <div class="h-10 animate-pulse rounded bg-slate-200"></div>
              <div class="h-10 animate-pulse rounded bg-slate-200"></div>
              <div class="h-10 animate-pulse rounded bg-slate-200"></div>
            </div>
          } @else {
            <div class="mt-4 w-full min-w-0 overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="border-b border-slate-200 uppercase text-slate-500">
                  <tr>
                    <th class="py-2 pr-3">Code</th>
                    <th class="py-2 pr-3">Property / Unit</th>
                    <th class="py-2 pr-3">Guest</th>
                    <th class="py-2 pr-3">Stay</th>
                    <th class="py-2 pr-3">Source / TTL</th>
                    <th class="py-2 pr-3">Status</th>
                    <th class="py-2 pr-3 text-right">Amount</th>
                    <th class="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  @for (b of bookings(); track b.bookingId) {
                    <tr>
                      <td class="py-2.5 pr-3 font-semibold text-slate-900">{{ b.bookingCode }}</td>
                      <td class="py-2.5 pr-3">{{ b.propertyName }}<br /><span class="text-slate-500">{{ b.unitName }}</span></td>
                      <td class="py-2.5 pr-3">{{ b.guestName }}<br /><span class="text-slate-500">{{ b.guestPhone }}</span></td>
                      <td class="py-2.5 pr-3">{{ b.checkIn }} → {{ b.checkOut }}</td>
                      <td class="py-2.5 pr-3">
                        {{ b.source }} ({{ b.holdTtlMinutes }}m)
                        @if (b.paymentLinkUrl) {
                          <br />
                          <a
                            [href]="b.paymentLinkUrl"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="text-[11px] text-sky-700 underline"
                          >
                            Pay Link
                          </a>
                          <button
                            type="button"
                            (click)="copyLink(b.paymentLinkUrl!)"
                            class="ml-1.5 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                          >
                            Copy
                          </button>
                        }
                      </td>
                      <td class="py-2.5 pr-3 font-medium">{{ b.status }}</td>
                      <td class="py-2.5 pr-3 text-right font-semibold">{{ b.totalPayable | inr }}</td>
                      <td class="py-2.5">
                        @if (b.status === 'PENDING' || b.status === 'CONFIRMED') {
                          <button
                            mat-stroked-button
                            color="warn"
                            type="button"
                            (click)="cancelBooking(b.bookingCode)"
                            [disabled]="busy()"
                            data-testid="admin-cancel-booking-btn"
                          >
                            Cancel
                          </button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="8" class="py-6 text-center text-slate-500">No reservations found yet.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </mat-card>

        <div class="min-w-0 space-y-6">
          <mat-card class="min-w-0 max-w-full p-5">
            <h2 class="text-lg font-medium text-slate-900">Manual WhatsApp Booking</h2>
            <p class="mt-1 text-xs text-slate-600">Generates a 60–360 minute Leaf-Unit lock and Razorpay Payment Link.</p>

            <form (ngSubmit)="createManual()" class="mt-4 space-y-3 text-xs">
              <div>
                <label for="wa-prop" class="block font-semibold uppercase text-slate-500">Property</label>
                <select
                  id="wa-prop"
                  [(ngModel)]="selectedPropertyId"
                  (ngModelChange)="onPropertySelected()"
                  name="selectedPropertyId"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  @for (p of properties(); track p.id) {
                    <option [value]="p.id">{{ p.name }} ({{ p.city }})</option>
                  }
                </select>
              </div>
              <div>
                <label for="wa-unit" class="block font-semibold uppercase text-slate-500">Unit</label>
                <select
                  id="wa-unit"
                  [(ngModel)]="waForm.unitId"
                  name="unitId"
                  data-testid="manual-wa-unit"
                  class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  @for (u of units(); track u.id) {
                    <option [value]="u.id">{{ u.name }} ({{ u.unitType }})</option>
                  }
                </select>
              </div>
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label for="wa-phone" class="block font-semibold uppercase text-slate-500">Guest Phone</label>
                  <input id="wa-phone" type="tel" [(ngModel)]="waForm.guestPhone" name="guestPhone" required data-testid="manual-wa-phone" class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
                </div>
                <div>
                  <label for="wa-name" class="block font-semibold uppercase text-slate-500">Guest Name</label>
                  <input id="wa-name" type="text" [(ngModel)]="waForm.guestName" name="guestName" class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
                </div>
              </div>
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label for="wa-checkin" class="block font-semibold uppercase text-slate-500">Check-In</label>
                  <input id="wa-checkin" type="date" [min]="minDate" [(ngModel)]="waForm.checkIn" name="checkIn" required data-testid="manual-wa-checkin" class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
                </div>
                <div>
                  <label for="wa-checkout" class="block font-semibold uppercase text-slate-500">Check-Out</label>
                  <input id="wa-checkout" type="date" [min]="waForm.checkIn || minDate" [(ngModel)]="waForm.checkOut" name="checkOut" required data-testid="manual-wa-checkout" class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
                </div>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <label for="wa-adults" class="block font-semibold uppercase text-slate-500">Adults</label>
                  <input id="wa-adults" type="number" min="1" [(ngModel)]="waForm.adults" name="adults" class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
                </div>
                <div>
                  <label for="wa-ttl" class="block font-semibold uppercase text-slate-500">Hold TTL (60–360m)</label>
                  <input id="wa-ttl" type="number" min="60" max="360" [(ngModel)]="waForm.holdTtlMinutes" name="holdTtlMinutes" data-testid="manual-wa-ttl" class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
                </div>
              </div>

              <button
                mat-flat-button
                color="primary"
                type="submit"
                [disabled]="busy() || !waForm.unitId"
                data-testid="manual-wa-submit"
                class="w-full"
              >
                {{ busy() ? 'Creating Hold...' : 'Create WhatsApp Hold & Payment Link' }}
              </button>
            </form>

            @if (createdHold(); as ch) {
              <div class="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs" data-testid="manual-wa-payment-link">
                <p class="font-semibold text-emerald-900">Hold {{ ch.bookingCode }} created ({{ ch.holdTtlMinutes }}m)</p>
                <a
                  [href]="ch.paymentLinkUrl || '#'"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="mt-1 block break-all font-mono text-emerald-800 underline"
                >
                  {{ ch.paymentLinkUrl }}
                </a>
                @if (ch.paymentLinkUrl) {
                  <button
                    type="button"
                    (click)="copyLink(ch.paymentLinkUrl!)"
                    class="mt-2 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    Copy Payment Link
                  </button>
                }
              </div>
            }
          </mat-card>

          <mat-card class="min-w-0 max-w-full p-5">
            <h2 class="text-lg font-medium text-slate-900">Property Caretakers</h2>
            @if (caretakers().length > 0) {
              <div class="mt-3 space-y-2">
                @for (ct of caretakers(); track ct.caretakerId) {
                  <div class="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 text-xs">
                    <div>
                      <p class="font-medium text-slate-900">{{ ct.fullName }}</p>
                      <p class="text-slate-500">{{ ct.phone }}</p>
                    </div>
                    <button
                      mat-stroked-button
                      color="warn"
                      type="button"
                      [disabled]="busy()"
                      (click)="unassignCaretaker(ct.caretakerId)"
                    >
                      Remove
                    </button>
                  </div>
                }
              </div>
            }
            <form (ngSubmit)="assignCaretaker()" class="mt-3 space-y-3 text-xs">
              <div>
                <label for="ct-phone" class="block font-semibold uppercase text-slate-500">Caretaker Mobile</label>
                <input id="ct-phone" type="tel" [(ngModel)]="caretakerPhone" name="caretakerPhone" required class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
              </div>
              <div>
                <label for="ct-name" class="block font-semibold uppercase text-slate-500">Caretaker Name</label>
                <input id="ct-name" type="text" [(ngModel)]="caretakerName" name="caretakerName" class="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
              </div>
              <button mat-stroked-button type="submit" [disabled]="busy() || !selectedPropertyId" class="w-full">
                Assign Caretaker to Property
              </button>
            </form>
          </mat-card>
        </div>
      </div>
    </div>
  `,
})
export class AdminBookingsPageComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly toast = inject(ToastService);
  readonly minDate = todayLocalIso();

  readonly properties = signal<PropertyDto[]>([]);
  readonly units = signal<UnitDto[]>([]);
  readonly bookings = signal<AdminBookingSummaryResponse[]>([]);
  readonly caretakers = signal<OpsCaretakerAssignmentResponse[]>([]);
  readonly createdHold = signal<BookingHoldResponse | null>(null);
  readonly loadingBookings = signal(true);
  readonly busy = signal(false);
  readonly confirmCancelCode = signal<string | null>(null);
  readonly feedback = signal<string | null>(null);
  readonly errorMsg = signal<string | null>(null);

  filterPropertyId = '';
  filterStatus: BookingStatus | '' = '';
  selectedPropertyId = '';
  caretakerPhone = '';
  caretakerName = '';
  waForm = {
    unitId: '',
    guestPhone: '',
    guestName: '',
    guestEmail: null as string | null,
    checkIn: '',
    checkOut: '',
    adults: 2,
    children: 0,
    pets: 0,
    mealPlanId: null as string | null,
    couponCode: null as string | null,
    guestState: null as string | null,
    holdTtlMinutes: 180,
  };

  ngOnInit(): void {
    this.api.listProperties().subscribe({
      next: (page) => {
        this.properties.set(page.content);
        if (page.content.length > 0) {
          this.selectedPropertyId = page.content[0].id;
          this.onPropertySelected();
        }
      },
      error: (err) => this.toast.error(parseProblemError(err, 'Failed loading properties').message),
    });
    this.loadBookings();
  }

  onPropertySelected(): void {
    if (!this.selectedPropertyId) return;
    this.api.listUnits(this.selectedPropertyId).subscribe({
      next: (list) => {
        this.units.set(list);
        this.waForm.unitId = list[0]?.id ?? '';
      },
      error: (err) => this.toast.error(parseProblemError(err, 'Failed loading units').message),
    });
    this.api.listCaretakers(this.selectedPropertyId).subscribe({
      next: (list) => this.caretakers.set(list),
      error: () => this.caretakers.set([]),
    });
  }

  loadBookings(): void {
    this.loadingBookings.set(true);
    this.api
      .listBookings(
        this.filterPropertyId || undefined,
        (this.filterStatus as BookingStatus) || undefined,
      )
      .subscribe({
        next: (list) => {
          this.bookings.set(list);
          this.loadingBookings.set(false);
        },
        error: (err) => {
          this.loadingBookings.set(false);
          this.errorMsg.set(parseProblemError(err, 'Failed loading bookings').message);
        },
      });
  }

  createManual(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.feedback.set(null);
    this.errorMsg.set(null);
    this.api.createManualBooking(this.waForm).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.createdHold.set(res);
        const msg = `WhatsApp hold ${res.bookingCode} created cleanly.`;
        this.feedback.set(msg);
        this.toast.success(msg);
        this.loadBookings();
      },
      error: (err) => {
        this.busy.set(false);
        const msg = parseProblemError(err, 'Manual booking creation failed').message;
        this.errorMsg.set(msg);
        this.toast.error(msg);
      },
    });
  }

  cancelBooking(code: string): void {
    if (this.busy()) return;
    this.confirmCancelCode.set(code);
  }

  executeCancelBooking(): void {
    const code = this.confirmCancelCode();
    if (!code || this.busy()) return;
    this.busy.set(true);
    this.errorMsg.set(null);
    this.api.cancelBooking(code).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.confirmCancelCode.set(null);
        const msg = `Booking ${res.bookingCode} cancelled (${res.cancellationTier}).`;
        this.feedback.set(msg);
        this.toast.success(msg);
        this.loadBookings();
      },
      error: (err) => {
        this.busy.set(false);
        this.confirmCancelCode.set(null);
        const msg = parseProblemError(err, 'Cancellation failed').message;
        this.errorMsg.set(msg);
        this.toast.error(msg);
      },
    });
  }

  assignCaretaker(): void {
    if (!this.selectedPropertyId || !this.caretakerPhone || this.busy()) return;
    this.busy.set(true);
    this.api
      .assignCaretaker(this.selectedPropertyId, {
        caretakerPhone: this.caretakerPhone,
        caretakerName: this.caretakerName,
      })
      .subscribe({
        next: (res) => {
          this.busy.set(false);
          const msg = `Assigned caretaker ${res.fullName} (${res.phone}).`;
          this.feedback.set(msg);
          this.toast.success(msg);
          this.caretakerPhone = '';
          this.caretakerName = '';
          this.onPropertySelected();
        },
        error: (err) => {
          this.busy.set(false);
          const msg = parseProblemError(err, 'Caretaker assignment failed').message;
          this.errorMsg.set(msg);
          this.toast.error(msg);
        },
      });
  }

  unassignCaretaker(caretakerId: string): void {
    if (!this.selectedPropertyId || this.busy()) return;
    this.busy.set(true);
    this.api.unassignCaretaker(this.selectedPropertyId, caretakerId).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success('Caretaker unassigned from property.');
        this.onPropertySelected();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(parseProblemError(err, 'Failed unassigning caretaker').message);
      },
    });
  }

  copyLink(url: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(url).then(
        () => this.toast.success('Payment link copied.'),
        () => this.toast.info('Copy link manually.'),
      );
    }
  }
}
