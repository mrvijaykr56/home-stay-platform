import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpEventType } from '@angular/common/http';
import { Component, OnDestroy, PLATFORM_ID, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  AuthStateService,
  BookingDetailResponse,
  BookingStatusResponse,
  GuestIdType,
  GuestKycResponse,
  InrCurrencyPipe,
  PageResponse,
  PublicPropertyDetailDto,
  PublicPropertyDto,
  ToastService,
  parseProblemError,
} from '@homestay/shared-models';
import { catchError, of } from 'rxjs';

interface MapLocationInfo {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
}

@Component({
  selector: 'app-booking-status-page',
  imports: [FormsModule, RouterLink, InrCurrencyPipe],
  template: `
    <div class="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6 lg:py-12">
      <div class="overflow-hidden rounded-2xl border border-[#E7E0D6] bg-white shadow-luxury">
        <div class="border-b border-[#E7E0D6] bg-[#FAF8F5] px-6 py-5">
          <p class="eyebrow-luxury text-[#B4653E]">Reservation Itinerary</p>
          <div class="mt-1 flex flex-wrap items-center justify-between gap-2">
            <h1 class="tabular-nums font-display text-3xl font-semibold text-[#1C1917]">
              Booking {{ code() }}
            </h1>
            <a routerLink="/" class="text-xs font-semibold text-[#1F3A32] hover:underline">
              Explore More Estates →
            </a>
          </div>
        </div>

        <div class="p-6">
          @if (errorMsg()) {
            <div class="mb-4 rounded-xl border border-[#B91C1C]/30 bg-red-50/80 p-3.5 text-sm text-[#B91C1C]" data-testid="booking-status-error">
              {{ errorMsg() }}
            </div>
          }

          @if (booking(); as b) {
            @if (b.status === 'PENDING') {
              <div
                class="rounded-2xl border border-[#B45309]/30 bg-[#FEF3C7]/75 p-5 text-sm text-[#B45309]"
                data-testid="booking-pending-banner"
              >
                @if (pollTimedOut()) {
                  <p class="font-semibold">Payment confirmation is taking longer than expected.</p>
                  <p class="mt-1 text-xs text-[#57534E]">
                    If UPI/Card debit completed, click below to check the latest settlement status.
                  </p>
                  <button
                    type="button"
                    (click)="fetchStatus()"
                    class="mt-3 rounded-full bg-[#1F3A32] px-4 py-2 text-xs font-semibold text-[#FAF8F5]"
                  >
                    Refresh Status
                  </button>
                } @else {
                  <div class="flex items-center gap-3">
                    <span class="h-3 w-3 animate-pulse rounded-full bg-[#B45309]"></span>
                    <p class="font-semibold">Confirming your payment...</p>
                  </div>
                  <p class="mt-1 text-xs text-[#57534E]">
                    Verifying settlement automatically every 2 seconds. Please keep this page open.
                  </p>
                }
              </div>
            } @else if (b.status === 'CONFIRMED') {
              <div
                class="rounded-2xl border border-[#15803D]/25 bg-[#1F3A32] p-6 text-[#FAF8F5]"
                data-testid="booking-confirmed-banner"
              >
                <span class="inline-flex items-center gap-1.5 rounded-full bg-[#15803D] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-white">
                  ✓ Reservation Confirmed
                </span>
                <p class="tabular-nums mt-3 font-display text-2xl font-semibold text-white">
                  Booking Confirmed · {{ b.checkIn }} to {{ b.checkOut }} · Paid {{ b.totalPayable | inr }}
                </p>
                <p class="tabular-nums mt-1 text-xs text-[#F2ECE4]/80">
                  {{ b.adults }} adults · {{ b.children }} children · Refundable security deposit: {{ b.securityDeposit | inr }}
                </p>

                <div class="mt-5 flex flex-wrap items-center gap-3">
                  @if (b.invoiceNumber) {
                    <button
                      type="button"
                      (click)="downloadInvoice()"
                      data-testid="download-invoice-btn"
                      class="rounded-full bg-[#FAF8F5] px-5 py-2 text-xs font-semibold text-[#1F3A32] transition hover:bg-white"
                    >
                      Download GST Invoice ({{ b.invoiceNumber }})
                    </button>
                  } @else {
                    <p class="text-xs text-[#F2ECE4]/85" data-testid="section52-invoice-note">
                      Accommodation GST invoice is issued directly by the GST-registered host (CGST Section 52).
                    </p>
                  }

                  @if (mapLocation(); as loc) {
                    <a
                      [href]="'https://maps.google.com/?q=' + loc.latitude + ',' + loc.longitude"
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="booking-maps-btn"
                      class="rounded-full border border-white/35 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                    >
                      Open in Google Maps ↗
                    </a>
                  }
                </div>
              </div>

              @if (bookingDetail(); as detail) {
                <div
                  class="mt-4 rounded-2xl border border-[#E7E0D6] bg-[#FAF8F5] p-4 text-xs text-[#1C1917]"
                  data-testid="booking-itemized-summary"
                >
                  <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E0D6] pb-2">
                    <div>
                      <p class="font-semibold text-[#1C1917]">
                        {{ detail.propertyName || 'Private Estate' }} · {{ detail.unitName || 'Reserved Stay' }}
                      </p>
                      <p class="text-[11px] text-[#57534E]">
                        {{ detail.propertyCity }} · {{ detail.adults }} adults, {{ detail.children }} children, {{ detail.pets }} pets
                      </p>
                    </div>
                  </div>
                  <div class="tabular-nums mt-3 space-y-1.5">
                    <div class="flex justify-between">
                      <span class="text-[#57534E]">Base Tariff</span>
                      <span class="font-medium">{{ detail.baseTariff | inr }}</span>
                    </div>
                    @if (detail.extraGuestTotal > 0) {
                      <div class="flex justify-between">
                        <span class="text-[#57534E]">Extra Guests</span>
                        <span class="font-medium">{{ detail.extraGuestTotal | inr }}</span>
                      </div>
                    }
                    @if (detail.mealTotal > 0) {
                      <div class="flex justify-between">
                        <span class="text-[#57534E]">Meal Package</span>
                        <span class="font-medium">{{ detail.mealTotal | inr }}</span>
                      </div>
                    }
                    @if (detail.discountAmount > 0) {
                      <div class="flex justify-between text-[#15803D]">
                        <span>Discount</span>
                        <span class="font-medium">-{{ detail.discountAmount | inr }}</span>
                      </div>
                    }
                    <div class="flex justify-between">
                      <span class="text-[#57534E]">GST</span>
                      <span class="font-medium">{{ detail.gstAmount | inr }}</span>
                    </div>
                    <div class="flex justify-between border-t border-[#E7E0D6] pt-1.5">
                      <span class="font-semibold">Total Paid</span>
                      <span class="font-semibold">{{ detail.totalPayable | inr }}</span>
                    </div>
                    <div class="flex justify-between text-[11px] text-[#57534E]">
                      <span>Refundable Security Deposit</span>
                      <span>{{ detail.securityDeposit | inr }}</span>
                    </div>
                  </div>
                </div>
              }
            } @else {
              <div class="rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-4 text-sm text-[#1C1917]">
                Current status: <strong>{{ b.status }}</strong>
              </div>
            }
          } @else if (loading()) {
            <div class="space-y-3">
              <div class="h-24 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
              <div class="h-10 w-1/2 animate-pulse rounded-xl bg-[#F2ECE4]"></div>
            </div>
          }
        </div>
      </div>

      @if (booking()?.status === 'CONFIRMED') {
        <div class="rounded-2xl border border-[#E7E0D6] bg-white p-6 shadow-luxury">
          <p class="eyebrow-luxury text-[#B4653E]">Mandatory Check-In Readiness</p>
          <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Pre-Arrival Guest KYC Upload</h2>
          <p class="mt-1 text-xs text-[#57534E]">
            Documents are stored in our private encrypted KYC vault and accessible to your estate caretaker solely via 5-minute signed URLs.
          </p>

          @if (kycSuccess()) {
            <div class="mt-4 rounded-xl border border-[#15803D]/25 bg-emerald-50/70 p-3.5 text-xs font-medium text-[#15803D]" data-testid="kyc-success-banner">
              ✓ Uploaded {{ kycSuccess()!.idType }} for {{ kycSuccess()!.guestName }}.
            </div>
          }

          <form (ngSubmit)="uploadKyc()" class="mt-5 space-y-4">
            <div>
              <label for="kyc-guest-name" class="block text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                Guest Full Name
              </label>
              <input
                id="kyc-guest-name"
                type="text"
                [(ngModel)]="guestName"
                name="guestName"
                required
                data-testid="kyc-guest-name-input"
                class="mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2.5 text-sm"
              />
            </div>

            <div class="grid gap-3 sm:grid-cols-2">
              <div>
                <label for="kyc-id-type" class="block text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                  ID Type
                </label>
                <select
                  id="kyc-id-type"
                  [(ngModel)]="idType"
                  name="idType"
                  data-testid="kyc-id-type-select"
                  class="mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2.5 text-sm"
                >
                  <option value="AADHAAR">Aadhaar</option>
                  <option value="PASSPORT">Passport</option>
                  <option value="DRIVING_LICENSE">Driving License</option>
                  <option value="VOTER_ID">Voter ID</option>
                </select>
              </div>
              <div class="flex items-end pb-2">
                <label class="inline-flex cursor-pointer items-center gap-2 text-xs text-[#1C1917]">
                  <input type="checkbox" [(ngModel)]="foreignNational" name="foreignNational" class="h-4 w-4 accent-[#1F3A32]" />
                  Foreign National (FRRO Form C)
                </label>
              </div>
            </div>

            <div class="rounded-2xl border-2 border-dashed border-[#E7E0D6] bg-[#FAF8F5] p-4">
              <label for="kyc-file" class="block text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                Upload Government ID (JPEG, PNG, WebP, or PDF)
              </label>
              <input
                id="kyc-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                (change)="onFileSelected($event)"
                data-testid="kyc-file-input"
                class="mt-2 block w-full text-xs text-[#57534E]"
              />
              @if (selectedFile(); as f) {
                <p class="mt-2 text-[11px] font-medium text-[#1F3A32]">
                  Selected: {{ f.name }} ({{ (f.size / 1024).toFixed(1) }} KB)
                </p>
              }
            </div>

            @if (uploadingKyc()) {
              <div class="space-y-1" data-testid="kyc-upload-progress">
                <div class="flex justify-between text-[11px] font-medium text-[#1F3A32]">
                  <span>Uploading to private encrypted KYC vault...</span>
                  <span class="tabular-nums">{{ uploadProgress() }}%</span>
                </div>
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-[#E7E0D6]">
                  <div
                    class="h-full bg-[#1F3A32] transition-all duration-150"
                    [style.width.%]="uploadProgress()"
                  ></div>
                </div>
              </div>
            }

            <button
              type="submit"
              [disabled]="uploadingKyc() || !selectedFile()"
              data-testid="kyc-submit-btn"
              class="rounded-full bg-[#1F3A32] px-6 py-2.5 text-xs font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] disabled:opacity-50"
            >
              {{ uploadingKyc() ? 'Uploading...' : 'Upload ID Securely' }}
            </button>
          </form>

          @if (kycList().length > 0) {
            <div class="mt-6 border-t border-[#E7E0D6] pt-4" data-testid="kyc-uploaded-list">
              <p class="eyebrow-luxury text-[#57534E]">Submitted Guest IDs ({{ kycList().length }})</p>
              <ul class="mt-2.5 space-y-2">
                @for (item of kycList(); track item.id) {
                  <li class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3.5 py-2.5 text-xs">
                    <div>
                      <span class="font-semibold text-[#1C1917]">{{ item.guestName }}</span>
                      <span class="ml-2 text-[#57534E]">{{ item.idType }}</span>
                    </div>
                    <span
                      class="rounded-full px-2.5 py-0.5 text-[10px] font-semibold"
                      [class]="
                        item.verified
                          ? 'bg-emerald-50 text-[#15803D]'
                          : 'bg-[#FEF3C7] text-[#B45309]'
                      "
                    >
                      {{ item.verified ? 'Verified' : 'Uploaded · Pending Check-In Verification' }}
                    </span>
                  </li>
                }
              </ul>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class BookingStatusPageComponent implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly auth = inject(AuthStateService);
  private readonly toast = inject(ToastService);

  readonly code = input.required<string>();
  readonly loading = signal(true);
  readonly booking = signal<BookingStatusResponse | null>(null);
  readonly bookingDetail = signal<BookingDetailResponse | null>(null);
  readonly kycList = signal<GuestKycResponse[]>([]);
  readonly mapLocation = signal<MapLocationInfo | null>(null);
  readonly pollTimedOut = signal(false);
  readonly errorMsg = signal<string | null>(null);

  readonly selectedFile = signal<File | null>(null);
  readonly uploadingKyc = signal(false);
  readonly uploadProgress = signal(0);
  readonly kycSuccess = signal<GuestKycResponse | null>(null);

  guestName = '';
  idType: GuestIdType = 'AADHAAR';
  foreignNational = false;

  private pollTimer?: ReturnType<typeof setInterval>;
  private pollCount = 0;

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      const stateName = (history.state as { guestName?: string } | null)?.guestName;
      if (stateName && stateName.trim()) {
        this.guestName = stateName.trim();
      }
    }

    effect(() => {
      this.code();
      this.stopPolling();
      this.booking.set(null);
      this.bookingDetail.set(null);
      this.kycList.set([]);
      this.mapLocation.set(null);
      this.errorMsg.set(null);
      this.kycSuccess.set(null);
      this.uploadProgress.set(0);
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
            if (res.status === 'CONFIRMED') {
              this.loadBookingDetailsAndKyc(encodedCode, res.propertyId);
            }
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
    this.uploadProgress.set(0);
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
        { reportProgress: true, observe: 'events' },
      )
      .subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress) {
            const pct = event.total ? Math.round((100 * event.loaded) / event.total) : 50;
            this.uploadProgress.set(pct);
            return;
          }
          if (event.type === HttpEventType.Response && event.body) {
            const created = event.body;
            this.uploadingKyc.set(false);
            this.uploadProgress.set(100);
            this.kycSuccess.set(created);
            this.kycList.update((curr) => [created, ...curr.filter((item) => item.id !== created.id)]);
            this.selectedFile.set(null);
            this.toast.success(`KYC uploaded for ${created.guestName}.`);
          }
        },
        error: (err) => {
          this.uploadingKyc.set(false);
          this.uploadProgress.set(0);
          this.errorMsg.set(parseProblemError(err, 'KYC upload failed').message);
        },
      });
  }

  downloadInvoice(): void {
    this.http
      .get(`${this.auth.apiBaseUrl}/api/v1/bookings/${encodeURIComponent(this.code())}/invoice/pdf`, {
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

  private loadBookingDetailsAndKyc(encodedCode: string, propertyId: string): void {
    if (!isPlatformBrowser(this.platformId)) return;

    if (!this.bookingDetail()) {
      this.http
        .get<BookingDetailResponse>(`${this.auth.apiBaseUrl}/api/v1/bookings/${encodedCode}`)
        .pipe(catchError(() => of(null)))
        .subscribe((detail) => {
          if (detail) {
            this.bookingDetail.set(detail);
            if (!this.mapLocation() && detail.latitude !== null && detail.longitude !== null) {
              this.mapLocation.set({
                name: detail.propertyName ?? 'Selected Estate',
                address: detail.propertyAddress ?? detail.propertyCity ?? '',
                latitude: detail.latitude,
                longitude: detail.longitude,
              });
            }
          }
          if (!this.mapLocation()) {
            this.loadMapCoordinates(propertyId);
          }
        });
    } else if (!this.mapLocation()) {
      this.loadMapCoordinates(propertyId);
    }

    this.http
      .get<GuestKycResponse[]>(`${this.auth.apiBaseUrl}/api/v1/bookings/${encodedCode}/kyc`)
      .pipe(catchError(() => of([])))
      .subscribe((items) => {
        if (items.length > 0) {
          this.kycList.set(items);
        }
      });
  }

  private loadMapCoordinates(propertyId: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const slug = this.route.snapshot.queryParamMap.get('slug');
    if (slug) {
      this.http
        .get<PublicPropertyDetailDto>(`${this.auth.apiBaseUrl}/api/v1/properties/${encodeURIComponent(slug)}`)
        .pipe(catchError(() => of(null)))
        .subscribe((detail) => {
          const p = detail?.property;
          if (p && p.latitude !== null && p.longitude !== null) {
            this.mapLocation.set({
              name: p.name,
              address: p.address,
              latitude: p.latitude,
              longitude: p.longitude,
            });
          }
        });
      return;
    }

    this.http
      .get<PageResponse<PublicPropertyDto>>(`${this.auth.apiBaseUrl}/api/v1/properties?size=50`)
      .pipe(catchError(() => of(null)))
      .subscribe((page) => {
        const match = page?.content.find((p) => p.id === propertyId);
        if (match && match.latitude !== null && match.longitude !== null) {
          this.mapLocation.set({
            name: match.name,
            address: match.address,
            latitude: match.latitude,
            longitude: match.longitude,
          });
        }
      });
  }

  private ensurePolling(): void {
    if (!isPlatformBrowser(this.platformId) || this.pollTimer) {
      return;
    }
    this.pollCount = 0;
    this.pollTimedOut.set(false);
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
