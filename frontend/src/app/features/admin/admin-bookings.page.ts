import { Component, OnInit, computed, inject, signal } from '@angular/core';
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
  StorefrontConfigService,
  ToastService,
  UnitDto,
  formatStayDateLabel,
  parseProblemError,
  todayLocalIso,
} from '@homestay/shared-models';
import { AdminApiService } from './admin-api.service';
import { GuestAvailabilityCalendarComponent } from '../guest/components/guest-availability-calendar.component';
import { GuestNumberStepperComponent } from '../guest/components/guest-number-stepper.component';
import { LuxurySelectComponent, LuxurySelectOption } from '../../shared/ui/luxury-select.component';

@Component({
  selector: 'app-admin-bookings',
  imports: [
    FormsModule,
    MatCardModule,
    MatButtonModule,
    InrCurrencyPipe,
    LuxurySelectComponent,
    GuestAvailabilityCalendarComponent,
    GuestNumberStepperComponent,
  ],
  template: `
    <div class="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:py-8">
      <div class="border-b border-[#E7E0D6] pb-5">
        <p class="eyebrow-luxury text-[#9A4E2A]">Concierge Desk &amp; Staff Assignment</p>
        <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917] sm:text-4xl">Unified Bookings, Manual WhatsApp &amp; Caretakers</h1>
        <p class="mt-1 text-sm text-[#57534E]">Create source-aware 60–360 min WhatsApp holds, manage cancellations, and assign property caretakers.</p>
      </div>

      @if (feedback()) {
        <div class="rounded-2xl border border-[#166534]/25 bg-emerald-50/80 p-3.5 text-sm text-[#166534]">{{ feedback() }}</div>
      }
      @if (errorMsg()) {
        <div class="rounded-2xl border border-[#B91C1C]/30 bg-red-50/80 p-3.5 text-sm text-[#B91C1C]" role="alert">{{ errorMsg() }}</div>
      }

      @if (confirmOfflineTarget(); as offlineTarget) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          data-testid="confirm-offline-modal"
        >
          <div class="w-full max-w-md rounded-2xl border border-[#E7E0D6] bg-white p-6 shadow-xl">
            <p class="eyebrow-luxury text-[#0D6B61]">Concierge Offline Settlement</p>
            <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Confirm Payment for {{ offlineTarget }}</h2>
            <p class="mt-2 text-sm text-[#57534E]">
              Enter the verified UPI UTR, IMPS/NEFT reference, or cash receipt ID. This locks physical rooms, generates GST invoices, and logs the payout ledger atomically.
            </p>
            <form (ngSubmit)="executeConfirmOffline()" class="mt-4 space-y-4">
              <div>
                <label for="offline-ref-input" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
                  Payment / UTR Reference
                </label>
                <input
                  id="offline-ref-input"
                  type="text"
                  required
                  minlength="3"
                  maxlength="120"
                  [(ngModel)]="offlinePaymentRef"
                  name="offlinePaymentRef"
                  placeholder="e.g. UPI-UTR-412398765432"
                  data-testid="confirm-offline-ref-input"
                  class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm"
                />
              </div>
              <div class="flex justify-end gap-3">
                <button
                  mat-stroked-button
                  type="button"
                  (click)="confirmOfflineTarget.set(null)"
                  data-testid="confirm-offline-cancel-btn"
                  class="!rounded-full"
                >
                  Cancel
                </button>
                <button
                  mat-flat-button
                  color="primary"
                  type="submit"
                  [disabled]="busy() || offlinePaymentRef.trim().length < 3"
                  data-testid="confirm-offline-submit-btn"
                  class="!rounded-full"
                >
                  {{ busy() ? 'Confirming...' : 'Confirm Booking & Invoice' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      }

      @if (confirmCancelCode(); as cancelTarget) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          data-testid="cancel-confirm-modal"
        >
          <div class="w-full max-w-md rounded-2xl border border-[#E7E0D6] bg-white p-6 shadow-xl">
            <p class="eyebrow-luxury text-[#B91C1C]">Confirm Action</p>
            <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Cancel Reservation {{ cancelTarget }}?</h2>
            <p class="mt-2 text-sm text-[#57534E]">
              This will release Leaf-Unit availability blocks, calculate the cancellation refund tier, and append a compensating payout ledger entry.
            </p>
            <div class="mt-5 flex justify-end gap-3">
              <button
                mat-stroked-button
                type="button"
                (click)="confirmCancelCode.set(null)"
                data-testid="abort-cancel-btn"
                class="!rounded-full"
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
                class="!rounded-full"
              >
                {{ busy() ? 'Cancelling...' : 'Confirm Cancellation' }}
              </button>
            </div>
          </div>
        </div>
      }

      <div class="grid min-w-0 gap-6 lg:grid-cols-3">
        <mat-card class="luxury-card min-w-0 max-w-full p-5 sm:p-6 lg:col-span-2">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Unified Reservations ({{ bookings().length }})</h2>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <div class="w-44">
                <app-luxury-select
                  [value]="filterPropertyId"
                  (valueChange)="filterPropertyId = $event; loadBookings()"
                  [options]="filterPropertyOptions()"
                  ariaLabel="Filter by property"
                  triggerTestId="bookings-filter-property"
                  size="sm"
                  variant="white"
                />
              </div>
              <div class="w-36">
                <app-luxury-select
                  [value]="filterStatus"
                  (valueChange)="filterStatus = $event; loadBookings()"
                  [options]="filterStatusOptions"
                  ariaLabel="Filter by status"
                  triggerTestId="bookings-filter-status"
                  size="sm"
                  variant="white"
                />
              </div>
              <button mat-stroked-button type="button" (click)="loadBookings()" class="!rounded-full">Refresh</button>
            </div>
          </div>

          @if (loadingBookings()) {
            <div class="mt-4 space-y-2.5">
              <div class="h-10 animate-pulse rounded-xl bg-[#F2ECE4]"></div>
              <div class="h-10 animate-pulse rounded-xl bg-[#F2ECE4]"></div>
              <div class="h-10 animate-pulse rounded-xl bg-[#F2ECE4]"></div>
            </div>
          } @else {
            <div tabindex="0" role="region" aria-label="Unified reservations table" class="mt-4 w-full min-w-0 overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="border-b border-[#E7E0D6] bg-[#FAF8F5] text-[10px] uppercase tracking-wider text-[#57534E]">
                  <tr>
                    <th class="px-3 py-3">Code</th>
                    <th class="px-3 py-3">Property / Unit</th>
                    <th class="px-3 py-3">Guest</th>
                    <th class="px-3 py-3">Stay</th>
                    <th class="px-3 py-3">Source / TTL</th>
                    <th class="px-3 py-3">Status</th>
                    <th class="px-3 py-3 text-right">Amount</th>
                    <th class="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#E7E0D6]">
                  @for (b of bookings(); track b.bookingId) {
                    <tr class="transition hover:bg-[#FAF8F5]/80">
                      <td class="tabular-nums px-3 py-3.5 font-semibold text-[#1C1917]">{{ b.bookingCode }}</td>
                      <td class="px-3 py-3.5">{{ b.propertyName }}<br /><span class="text-[#57534E]">{{ b.unitName }}</span></td>
                      <td class="px-3 py-3.5">{{ b.guestName }}<br /><span class="tabular-nums text-[#57534E]">{{ b.guestPhone }}</span></td>
                      <td class="tabular-nums px-3 py-3.5">{{ b.checkIn }} → {{ b.checkOut }}</td>
                      <td class="px-3 py-3.5">
                        <span
                          class="tabular-nums inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
                          [class.bg-teal-50]="b.source === 'WHATSAPP'"
                          [class.text-[#0D6B61]]="b.source === 'WHATSAPP'"
                          [class.bg-[#F2ECE4]]="b.source !== 'WHATSAPP'"
                          [class.text-[#1C1917]]="b.source !== 'WHATSAPP'"
                        >
                          {{ b.source }} ({{ b.holdTtlMinutes }}m)
                        </span>
                        @if (b.paymentLinkUrl) {
                          <br />
                          <a
                            [href]="b.paymentLinkUrl"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="mt-1 inline-block text-[11px] font-medium text-[#1F3A32] underline"
                          >
                            Pay Link
                          </a>
                          <button
                            type="button"
                            (click)="copyLink(b.paymentLinkUrl!)"
                            class="ml-1.5 text-[11px] font-semibold text-[#9A4E2A] hover:underline"
                          >
                            Copy
                          </button>
                        }
                        @if (b.offlinePaymentReference) {
                          <br />
                          <span class="tabular-nums mt-1 inline-block text-[10px] font-medium text-[#166534]">
                            Ref: {{ b.offlinePaymentReference }}
                          </span>
                        }
                      </td>
                      <td class="px-3 py-3.5">
                        <span
                          class="inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
                          [class.bg-emerald-50]="b.status === 'CONFIRMED' || b.status === 'CHECKED_IN'"
                          [class.text-[#166534]]="b.status === 'CONFIRMED' || b.status === 'CHECKED_IN'"
                          [class.bg-[#FEF3C7]]="b.status === 'PENDING'"
                          [class.text-[#B45309]]="b.status === 'PENDING'"
                          [class.bg-red-50]="b.status === 'CANCELLED' || b.status === 'EXPIRED'"
                          [class.text-[#B91C1C]]="b.status === 'CANCELLED' || b.status === 'EXPIRED'"
                          [class.bg-[#F2ECE4]]="b.status === 'COMPLETED'"
                          [class.text-[#57534E]]="b.status === 'COMPLETED'"
                        >
                          {{ b.status }}
                        </span>
                      </td>
                      <td class="tabular-nums px-3 py-3.5 text-right font-semibold text-[#1C1917]">{{ b.totalPayable | inr }}</td>
                      <td class="px-3 py-3.5">
                        <div class="flex flex-wrap gap-1.5">
                          @if (b.status === 'PENDING' || b.status === 'EXPIRED') {
                            <button
                              mat-flat-button
                              color="primary"
                              type="button"
                              (click)="openOfflineConfirm(b.bookingCode)"
                              [disabled]="busy()"
                              data-testid="admin-confirm-offline-btn"
                              class="!rounded-full"
                            >
                              Confirm Paid
                            </button>
                          }
                          @if (b.status === 'PENDING' || b.status === 'CONFIRMED') {
                            <button
                              mat-stroked-button
                              color="warn"
                              type="button"
                              (click)="cancelBooking(b.bookingCode)"
                              [disabled]="busy()"
                              data-testid="admin-cancel-booking-btn"
                              class="!rounded-full"
                            >
                              Cancel
                            </button>
                          }
                        </div>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="8" class="py-8 text-center text-[#57534E]">No reservations found yet.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </mat-card>

        <div class="min-w-0 space-y-6">
          <mat-card class="luxury-card min-w-0 max-w-full p-5 sm:p-6">
            <p class="eyebrow-luxury text-[#0D6B61]">Concierge Desk</p>
            <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Manual WhatsApp Booking</h2>
            <p class="mt-1 text-xs text-[#57534E]">
              {{ storefrontConfig.onlinePaymentsEnabled()
                ? 'Generates a 60–360 minute Leaf-Unit lock and Razorpay Payment Link.'
                : 'Generates a 60–360 minute Leaf-Unit hold ready for offline UPI / Bank confirmation.' }}
            </p>

            <form (ngSubmit)="createManual()" class="mt-4 space-y-3 text-xs">
              <div>
                <label for="wa-prop" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Property</label>
                <div class="mt-1">
                  <app-luxury-select
                    [value]="selectedPropertyId"
                    (valueChange)="selectedPropertyId = $event; onPropertySelected()"
                    [options]="propertyOptions()"
                    ariaLabel="Property for manual booking"
                    inputId="wa-prop"
                    triggerTestId="manual-wa-prop"
                  />
                </div>
              </div>
              <div>
                <label for="wa-unit" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Unit</label>
                <div class="mt-1">
                  <app-luxury-select
                    [(value)]="waForm.unitId"
                    [options]="unitOptions()"
                    ariaLabel="Unit for manual booking"
                    inputId="wa-unit"
                    triggerTestId="manual-wa-unit"
                  />
                </div>
              </div>
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label for="wa-phone" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Guest Phone</label>
                  <input id="wa-phone" type="tel" [(ngModel)]="waForm.guestPhone" name="guestPhone" required data-testid="manual-wa-phone" class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
                </div>
                <div>
                  <label for="wa-name" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Guest Name</label>
                  <input id="wa-name" type="text" [(ngModel)]="waForm.guestName" name="guestName" class="luxury-input mt-1 w-full px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <span class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Stay Dates (Check-in → Check-out)</span>
                <button
                  type="button"
                  (click)="waCalendarOpen.set(true)"
                  data-testid="manual-wa-dates-btn"
                  class="mt-1 flex w-full items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2 text-left transition hover:border-[#1F3A32]"
                >
                  <div class="grid min-w-0 flex-1 grid-cols-2 gap-2">
                    <div class="min-w-0">
                      <span class="block text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">Check-In</span>
                      <span data-testid="manual-wa-checkin-display" class="tabular-nums block truncate text-xs font-semibold text-[#1C1917]">
                        {{ formatDateLabel(waForm.checkIn) }}
                      </span>
                    </div>
                    <div class="min-w-0 border-l border-[#E7E0D6] pl-2">
                      <span class="block text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">Check-Out</span>
                      <span data-testid="manual-wa-checkout-display" class="tabular-nums block truncate text-xs font-semibold text-[#1C1917]">
                        {{ formatDateLabel(waForm.checkOut) }}
                      </span>
                    </div>
                  </div>
                  <svg class="h-4 w-4 shrink-0 text-[#1F3A32]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                  </svg>
                </button>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <app-guest-number-stepper
                  [(value)]="waForm.adults"
                  [min]="1"
                  [max]="20"
                  label="Adults"
                  ariaLabel="Adults"
                  inputId="wa-adults"
                  name="adults"
                />
                <div>
                  <label for="wa-ttl" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Hold TTL (60–360m)</label>
                  <input id="wa-ttl" type="number" min="60" max="360" [(ngModel)]="waForm.holdTtlMinutes" name="holdTtlMinutes" data-testid="manual-wa-ttl" class="luxury-input tabular-nums mt-1 w-full px-3 py-1.5 text-sm" />
                </div>
              </div>

              <button
                mat-flat-button
                color="primary"
                type="submit"
                [disabled]="busy() || !waForm.unitId || !waForm.checkIn || !waForm.checkOut"
                data-testid="manual-wa-submit"
                class="w-full !rounded-full"
              >
                {{
                  busy()
                    ? 'Creating Hold...'
                    : (storefrontConfig.onlinePaymentsEnabled()
                      ? 'Create WhatsApp Hold & Payment Link'
                      : 'Create WhatsApp Hold')
                }}
              </button>
            </form>

            <app-guest-availability-calendar
              [(open)]="waCalendarOpen"
              [(checkIn)]="waForm.checkIn"
              [(checkOut)]="waForm.checkOut"
              [maxMonthsAhead]="60"
            />

            @if (createdHold(); as ch) {
              <div class="mt-4 rounded-xl border border-[#166534]/25 bg-emerald-50/80 p-3.5 text-xs" data-testid="manual-wa-payment-link">
                <p class="font-semibold text-[#166534]">Hold {{ ch.bookingCode }} created ({{ ch.holdTtlMinutes }}m)</p>
                @if (ch.paymentLinkUrl) {
                  <a
                    [href]="ch.paymentLinkUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="mt-1 block break-all font-mono text-[#1F3A32] underline"
                  >
                    {{ ch.paymentLinkUrl }}
                  </a>
                  <button
                    type="button"
                    (click)="copyLink(ch.paymentLinkUrl!)"
                    class="mt-2.5 rounded-full bg-[#1F3A32] px-3.5 py-1 text-[11px] font-semibold text-[#FAF8F5]"
                  >
                    Copy Payment Link
                  </button>
                } @else {
                  <p class="tabular-nums mt-1 text-[#57534E]">
                    Total payable {{ ch.totalPayable | inr }} — awaiting offline UPI / NEFT settlement.
                  </p>
                  <button
                    type="button"
                    (click)="openOfflineConfirm(ch.bookingCode)"
                    data-testid="manual-wa-confirm-offline-shortcut"
                    class="mt-2.5 rounded-full bg-[#1F3A32] px-3.5 py-1 text-[11px] font-semibold text-[#FAF8F5]"
                  >
                    Confirm Offline Payment
                  </button>
                }
              </div>
            }
          </mat-card>

          <mat-card class="luxury-card min-w-0 max-w-full p-5 sm:p-6">
            <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Property Caretakers</h2>
            @if (caretakers().length > 0) {
              <div class="mt-3 space-y-2">
                @for (ct of caretakers(); track ct.caretakerId) {
                  <div class="flex items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-3 text-xs">
                    <div>
                      <p class="font-semibold text-[#1C1917]">{{ ct.fullName }}</p>
                      <p class="tabular-nums text-[#57534E]">{{ ct.phone }}</p>
                    </div>
                    <button
                      mat-stroked-button
                      color="warn"
                      type="button"
                      [disabled]="busy()"
                      (click)="unassignCaretaker(ct.caretakerId)"
                      class="!rounded-full"
                    >
                      Remove
                    </button>
                  </div>
                }
              </div>
            }
            <form (ngSubmit)="assignCaretaker()" class="mt-3 space-y-3 text-xs">
              <div>
                <label for="ct-phone" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Caretaker Mobile</label>
                <input id="ct-phone" type="tel" [(ngModel)]="caretakerPhone" name="caretakerPhone" required class="luxury-input tabular-nums mt-1 w-full px-3 py-2 text-sm" />
              </div>
              <div>
                <label for="ct-name" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Caretaker Name</label>
                <input id="ct-name" type="text" [(ngModel)]="caretakerName" name="caretakerName" class="luxury-input mt-1 w-full px-3 py-2 text-sm" />
              </div>
              <button mat-stroked-button type="submit" [disabled]="busy() || !selectedPropertyId" class="w-full !rounded-full">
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
  readonly storefrontConfig = inject(StorefrontConfigService);
  readonly minDate = todayLocalIso();

  readonly properties = signal<PropertyDto[]>([]);
  readonly units = signal<UnitDto[]>([]);
  readonly bookings = signal<AdminBookingSummaryResponse[]>([]);
  readonly caretakers = signal<OpsCaretakerAssignmentResponse[]>([]);
  readonly createdHold = signal<BookingHoldResponse | null>(null);
  readonly loadingBookings = signal(true);
  readonly busy = signal(false);
  readonly waCalendarOpen = signal(false);
  readonly confirmCancelCode = signal<string | null>(null);
  readonly confirmOfflineTarget = signal<string | null>(null);
  readonly feedback = signal<string | null>(null);
  readonly errorMsg = signal<string | null>(null);
  offlinePaymentRef = '';

  readonly filterPropertyOptions = computed<LuxurySelectOption<string>[]>(() => [
    { value: '', label: 'All Properties' },
    ...this.properties().map((p) => ({ value: p.id, label: p.name })),
  ]);
  readonly filterStatusOptions: LuxurySelectOption<BookingStatus | ''>[] = [
    { value: '', label: 'All Statuses' },
    { value: 'PENDING', label: 'PENDING' },
    { value: 'CONFIRMED', label: 'CONFIRMED' },
    { value: 'CHECKED_IN', label: 'CHECKED_IN' },
    { value: 'COMPLETED', label: 'COMPLETED' },
    { value: 'CANCELLED', label: 'CANCELLED' },
    { value: 'EXPIRED', label: 'EXPIRED' },
  ];
  readonly propertyOptions = computed<LuxurySelectOption<string>[]>(() =>
    this.properties().map((p) => ({ value: p.id, label: `${p.name} (${p.city})` })),
  );
  readonly unitOptions = computed<LuxurySelectOption<string>[]>(() =>
    this.units().map((u) => ({ value: u.id, label: u.name, hint: u.unitType })),
  );

  formatDateLabel(iso: string): string {
    return formatStayDateLabel(iso, 'Select date');
  }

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

  openOfflineConfirm(code: string): void {
    if (this.busy()) return;
    this.offlinePaymentRef = '';
    this.confirmOfflineTarget.set(code);
  }

  executeConfirmOffline(): void {
    const code = this.confirmOfflineTarget();
    const ref = this.offlinePaymentRef.trim();
    if (!code || ref.length < 3 || this.busy()) return;
    this.busy.set(true);
    this.errorMsg.set(null);
    this.api.confirmOfflinePayment(code, ref).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.confirmOfflineTarget.set(null);
        this.offlinePaymentRef = '';
        const msg = res.invoiceNumber
          ? `Booking ${res.bookingCode} confirmed offline (${ref}). Invoice ${res.invoiceNumber} issued.`
          : `Booking ${res.bookingCode} confirmed offline (${ref}).`;
        this.feedback.set(msg);
        this.toast.success(msg);
        this.loadBookings();
      },
      error: (err) => {
        this.busy.set(false);
        const msg = parseProblemError(err, 'Offline confirmation failed').message;
        this.errorMsg.set(msg);
        this.toast.error(msg);
      },
    });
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
