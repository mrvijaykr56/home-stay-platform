import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, PLATFORM_ID, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AuthStateService,
  BookingStatusResponse,
  GuestIdType,
  GuestKycResponse,
  InrCurrencyPipe,
  ToastService,
  parseProblemError,
} from '@homestay/shared-models';

@Component({
  selector: 'app-booking-status-page',
  imports: [FormsModule, InrCurrencyPipe],
  template: `
    <div class="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <div class="rounded-2xl border border-stone-200 bg-white p-6">
        <p class="text-xs font-semibold uppercase tracking-widest text-amber-800">Reservation Status</p>
        <h1 class="mt-1 font-serif text-2xl font-semibold text-stone-900">Booking {{ code() }}</h1>

        @if (errorMsg()) {
          <div class="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700" data-testid="booking-status-error">
            {{ errorMsg() }}
          </div>
        }

        @if (booking(); as b) {
          @if (b.status === 'PENDING') {
            <div
              class="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
              data-testid="booking-pending-banner"
            >
              @if (pollTimedOut()) {
                <p class="font-medium">Payment confirmation is taking longer than expected.</p>
                <button
                  type="button"
                  (click)="fetchStatus()"
                  class="mt-2 rounded-lg bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Refresh Status
                </button>
              } @else {
                <p class="font-medium">Confirming your payment...</p>
                <p class="mt-1 text-xs">Checking Razorpay settlement automatically every 2 seconds.</p>
              }
            </div>
          } @else if (b.status === 'CONFIRMED') {
            <div
              class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
              data-testid="booking-confirmed-banner"
            >
              Booking Confirmed · {{ b.checkIn }} to {{ b.checkOut }} · Paid {{ b.totalPayable | inr }}
              @if (b.invoiceNumber) {
                <div class="mt-2">
                  <button
                    type="button"
                    (click)="downloadInvoice()"
                    data-testid="download-invoice-btn"
                    class="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    Download GST Invoice ({{ b.invoiceNumber }})
                  </button>
                </div>
              } @else {
                <p class="mt-2 text-xs text-emerald-800" data-testid="section52-invoice-note">
                  Accommodation GST invoice is issued directly by the GST-registered host (CGST Section 52).
                </p>
              }
            </div>
          } @else {
            <div class="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">
              Current status: <strong>{{ b.status }}</strong>
            </div>
          }
        } @else if (loading()) {
          <div class="mt-4 h-20 animate-pulse rounded-xl bg-stone-200"></div>
        }
      </div>

      @if (booking()?.status === 'CONFIRMED') {
        <div class="rounded-2xl border border-stone-200 bg-white p-6">
          <h2 class="font-serif text-xl font-semibold text-stone-900">Pre-Arrival Guest KYC Upload</h2>
          <p class="mt-1 text-xs text-stone-600">
            Documents are encrypted and stored in our private KYC vault for caretaker verification at check-in.
          </p>

          @if (kycSuccess()) {
            <div class="mt-4 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800" data-testid="kyc-success-banner">
              Uploaded {{ kycSuccess()!.idType }} for {{ kycSuccess()!.guestName }}.
            </div>
          }

          <form (ngSubmit)="uploadKyc()" class="mt-4 space-y-3">
            <div>
              <label for="kyc-guest-name" class="block text-[11px] font-semibold uppercase text-stone-500">
                Guest Full Name
              </label>
              <input
                id="kyc-guest-name"
                type="text"
                [(ngModel)]="guestName"
                name="guestName"
                required
                data-testid="kyc-guest-name-input"
                class="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
              />
            </div>

            <div class="grid gap-3 sm:grid-cols-2">
              <div>
                <label for="kyc-id-type" class="block text-[11px] font-semibold uppercase text-stone-500">
                  ID Type
                </label>
                <select
                  id="kyc-id-type"
                  [(ngModel)]="idType"
                  name="idType"
                  data-testid="kyc-id-type-select"
                  class="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                >
                  <option value="AADHAAR">Aadhaar</option>
                  <option value="PASSPORT">Passport</option>
                  <option value="DRIVING_LICENSE">Driving License</option>
                  <option value="VOTER_ID">Voter ID</option>
                </select>
              </div>
              <div class="flex items-end pb-2">
                <label class="inline-flex items-center gap-2 text-xs text-stone-700">
                  <input type="checkbox" [(ngModel)]="foreignNational" name="foreignNational" />
                  Foreign National (FRRO Form C)
                </label>
              </div>
            </div>

            <div>
              <label for="kyc-file" class="block text-[11px] font-semibold uppercase text-stone-500">
                Upload Government ID (JPEG, PNG, WebP, or PDF)
              </label>
              <input
                id="kyc-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                (change)="onFileSelected($event)"
                data-testid="kyc-file-input"
                class="mt-1 block w-full text-xs"
              />
            </div>

            <button
              type="submit"
              [disabled]="uploadingKyc() || !selectedFile()"
              data-testid="kyc-submit-btn"
              class="rounded-xl bg-amber-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-50"
            >
              {{ uploadingKyc() ? 'Uploading...' : 'Upload ID Securely' }}
            </button>
          </form>
        </div>
      }
    </div>
  `,
})
export class BookingStatusPageComponent implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly auth = inject(AuthStateService);
  private readonly toast = inject(ToastService);

  readonly code = input.required<string>();
  readonly loading = signal(true);
  readonly booking = signal<BookingStatusResponse | null>(null);
  readonly pollTimedOut = signal(false);
  readonly errorMsg = signal<string | null>(null);

  readonly selectedFile = signal<File | null>(null);
  readonly uploadingKyc = signal(false);
  readonly kycSuccess = signal<GuestKycResponse | null>(null);

  guestName = '';
  idType: GuestIdType = 'AADHAAR';
  foreignNational = false;

  private pollTimer?: ReturnType<typeof setInterval>;
  private pollCount = 0;

  constructor() {
    effect(() => {
      this.code();
      this.stopPolling();
      this.booking.set(null);
      this.errorMsg.set(null);
      this.kycSuccess.set(null);
      this.loading.set(true);
      this.fetchStatus();
    });
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  fetchStatus(): void {
    const encodedCode = encodeURIComponent(this.code());
    this.http
      .get<BookingStatusResponse>(`${this.auth.apiBaseUrl}/api/v1/bookings/${encodedCode}/status`)
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          this.booking.set(res);
          if (res.status === 'PENDING') {
            this.ensurePolling();
          } else {
            this.stopPolling();
          }
        },
        error: (err) => {
          this.loading.set(false);
          this.stopPolling();
          this.errorMsg.set(parseProblemError(err, 'Unable to load booking status').message);
        },
      });
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFile.set(input.files?.[0] ?? null);
  }

  uploadKyc(): void {
    const file = this.selectedFile();
    if (!this.guestName.trim()) {
      this.errorMsg.set('Full guest name is required');
      return;
    }
    if (!file || this.uploadingKyc()) return;
    this.uploadingKyc.set(true);
    this.errorMsg.set(null);

    const form = new FormData();
    form.append('guestName', this.guestName.trim());
    form.append('idType', this.idType);
    form.append('foreignNational', String(this.foreignNational));
    form.append('file', file);

    this.http
      .post<GuestKycResponse>(
        `${this.auth.apiBaseUrl}/api/v1/bookings/${encodeURIComponent(this.code())}/kyc`,
        form,
      )
      .subscribe({
        next: (res) => {
          this.uploadingKyc.set(false);
          this.kycSuccess.set(res);
          this.selectedFile.set(null);
          this.toast.success(`KYC uploaded for ${res.guestName}.`);
        },
        error: (err) => {
          this.uploadingKyc.set(false);
          this.errorMsg.set(parseProblemError(err, 'KYC upload failed').message);
        },
      });
  }

  downloadInvoice(): void {
    this.http
      .get(`${this.auth.apiBaseUrl}/api/v1/bookings/${encodeURIComponent(this.code())}/invoice`, {
        responseType: 'blob',
      })
      .subscribe({
        next: (blob) => {
          if (!isPlatformBrowser(this.platformId)) return;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${this.code()}-invoice.pdf`;
          a.click();
          URL.revokeObjectURL(url);
        },
        error: (err) => {
          const msg = parseProblemError(err, 'Unable to download invoice PDF').message;
          this.errorMsg.set(msg);
          this.toast.error(msg);
        },
      });
  }

  private ensurePolling(): void {
    if (!isPlatformBrowser(this.platformId) || this.pollTimer) {
      return;
    }
    this.pollCount = 0;
    this.pollTimedOut.set(false);
    // Poll every 2 seconds for up to 15 seconds (7 intervals after initial fetch)
    this.pollTimer = setInterval(() => {
      this.pollCount += 1;
      if (this.pollCount > 7) {
        this.stopPolling();
        this.pollTimedOut.set(true);
        return;
      }
      this.fetchStatus();
    }, 2000);
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
  }
}
