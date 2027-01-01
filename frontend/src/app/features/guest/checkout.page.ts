import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Component, OnDestroy, OnInit, PLATFORM_ID, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AuthStateService,
  BookingHoldResponse,
  BookingQuoteResponse,
  SimulatePaymentResponse,
  StorefrontConfigService,
  ToastService,
  parseProblemError,
} from '@homestay/shared-models';
import { QuoteSummaryComponent } from './quote-summary.component';
import { WebVitalsTelemetryService } from './web-vitals-telemetry.service';

@Component({
  selector: 'app-checkout-page',
  imports: [FormsModule, RouterLink, QuoteSummaryComponent],
  template: `
    <div class="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
      <div class="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E0D6] pb-5">
        <div>
          <p class="eyebrow-luxury text-[#9A4E2A]">Secure Reservation</p>
          <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917] sm:text-4xl">
            Complete Your Booking
          </h1>
        </div>
        @if (hold() && !holdExpired()) {
          <div
            class="tabular-nums rounded-full border border-[#B45309]/40 bg-[#FEF3C7] px-4 py-1.5 text-xs font-semibold text-[#B45309]"
            data-testid="hold-countdown-timer"
          >
            Hold secured — {{ formattedCountdown() }} left
          </div>
        }
      </div>

      @if (holdExpired()) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          data-testid="hold-expired-modal"
        >
          <div class="w-full max-w-md rounded-2xl border border-[#B91C1C]/30 bg-white p-7 text-center shadow-xl">
            <h2 class="font-display text-2xl font-semibold text-[#B91C1C]">
              Your {{ hold()?.holdTtlMinutes ?? 10 }}-minute hold expired
            </h2>
            <p class="mt-2 text-sm text-[#57534E]">
              Inventory locks release automatically after {{ hold()?.holdTtlMinutes ?? 10 }} minutes so other travelers can reserve open dates.
            </p>
            <a
              [routerLink]="slug ? ['/villa', slug] : ['/']"
              data-testid="recheck-availability-btn"
              class="mt-5 inline-block rounded-full bg-[#1F3A32] px-6 py-2.5 text-xs font-semibold text-[#FAF8F5] transition hover:bg-[#162B25]"
            >
              Re-check Availability
            </a>
          </div>
        </div>
      }

      @if (missingParams()) {
        <div
          class="mb-6 rounded-2xl border border-[#E7E0D6] bg-white p-8 text-center shadow-luxury"
          role="alert"
          data-testid="checkout-missing-params"
        >
          <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Missing stay details</h2>
          <p class="mt-1 text-sm text-[#57534E]">
            Please select a villa, check-in date, and check-out date first.
          </p>
          <a
            routerLink="/"
            class="mt-5 inline-block rounded-full bg-[#1F3A32] px-6 py-2.5 text-xs font-semibold text-[#FAF8F5] hover:bg-[#162B25]"
          >
            Browse Villas
          </a>
        </div>
      }

      @if (errorMsg()) {
        <div class="mb-5 rounded-xl border border-[#B91C1C]/30 bg-red-50/80 p-3.5 text-sm text-[#B91C1C]" data-testid="checkout-error">
          {{ errorMsg() }}
        </div>
      }

      @if (!storefrontConfig.onlinePaymentsEnabled() && !hold()) {
        <div
          class="mb-6 rounded-2xl border border-[#1F3A32]/25 bg-white p-7 shadow-luxury"
          data-testid="checkout-whatsapp-only-notice"
        >
          <p class="eyebrow-luxury text-[#0D6B61]">Concierge Reservation</p>
          <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">
            Direct Booking via WhatsApp Concierge
          </h2>
          <p class="mt-2 text-sm text-[#57534E]">
            Online card checkout is disabled right now. Share your selected dates and quote with our Concierge on WhatsApp to lock your villa and pay via verified UPI or Bank Transfer.
          </p>
          <div class="mt-5 flex flex-wrap gap-3">
            <a
              [href]="whatsappFallbackUrl()"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="checkout-whatsapp-cta"
              class="rounded-full bg-[#1F3A32] px-6 py-2.5 text-xs font-semibold text-[#FAF8F5] transition hover:bg-[#162B25]"
            >
              Reserve via WhatsApp Concierge
            </a>
            <a
              [routerLink]="slug ? ['/villa', slug] : ['/']"
              class="rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-5 py-2.5 text-xs font-semibold text-[#1C1917] hover:bg-[#F2ECE4]"
            >
              Back to Estate Details
            </a>
          </div>
        </div>
      } @else {
      <div class="grid gap-6 lg:grid-cols-3">
        <div class="space-y-6 lg:col-span-2">
          @if (!auth.isAuthenticated()) {
            <section class="rounded-2xl border border-[#E7E0D6] bg-white p-6 shadow-luxury">
              <p class="eyebrow-luxury text-[#9A4E2A]">Step 1 · Mobile Verification</p>
              <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Verify Mobile Number</h2>
              <p class="mt-1 text-xs text-[#57534E]">
                Sign in with your mobile OTP to lock your 10-minute checkout hold and receive your sequential GST invoice.
              </p>

              <div class="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <label for="checkout-phone" class="block text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                    Mobile Number
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    [(ngModel)]="phone"
                    placeholder="9876543210"
                    data-testid="checkout-phone-input"
                    class="tabular-nums mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2.5 text-sm"
                  />
                  @if (fieldErrors()['phone']) {
                    <p class="mt-1 text-[11px] text-[#B91C1C]">{{ fieldErrors()['phone'] }}</p>
                  }
                </div>
                @if (otpSent()) {
                  <div>
                    <label for="checkout-otp" class="block text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                      6-Digit OTP
                    </label>
                    <input
                      id="checkout-otp"
                      type="text"
                      [(ngModel)]="otp"
                      placeholder="123456"
                      data-testid="checkout-otp-input"
                      class="tabular-nums mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2.5 text-sm"
                    />
                    @if (fieldErrors()['otp']) {
                      <p class="mt-1 text-[11px] text-[#B91C1C]">{{ fieldErrors()['otp'] }}</p>
                    }
                  </div>
                }
              </div>

              <div class="mt-4 flex gap-3">
                @if (!otpSent()) {
                  <button
                    type="button"
                    (click)="sendOtp()"
                    [disabled]="otpBusy()"
                    data-testid="checkout-send-otp-btn"
                    class="rounded-full bg-[#1F3A32] px-5 py-2.5 text-xs font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] disabled:opacity-50"
                  >
                    {{ otpBusy() ? 'Sending...' : 'Send OTP' }}
                  </button>
                } @else {
                  <button
                    type="button"
                    (click)="verifyOtp()"
                    [disabled]="otpBusy()"
                    data-testid="checkout-verify-otp-btn"
                    class="rounded-full bg-[#1F3A32] px-5 py-2.5 text-xs font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] disabled:opacity-50"
                  >
                    {{ otpBusy() ? 'Verifying...' : 'Verify & Continue' }}
                  </button>
                }
              </div>
            </section>
          } @else {
            <section class="rounded-2xl border border-[#166534]/25 bg-emerald-50/50 p-5">
              <p class="text-xs font-semibold text-[#166534]">
                ✓ Phone Verified · {{ auth.user()?.phone || auth.user()?.email || auth.user()?.fullName }}
              </p>
            </section>
          }

          <section class="rounded-2xl border border-[#E7E0D6] bg-white p-6 shadow-luxury">
            <p class="eyebrow-luxury text-[#9A4E2A]">Step 2 · Guest Details &amp; Arrival Readiness</p>
            <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Guest Details</h2>
            <p class="tabular-nums mt-1 text-xs font-medium text-[#57534E]">
              Check-in {{ checkIn }} · Check-out {{ checkOut }} · {{ adults }} adults, {{ children }} children
              @if (pets > 0) {
                · {{ pets }} pets
              }
            </p>

            <div class="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label for="checkout-fullname" class="block text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                  Primary Guest Name
                </label>
                <input
                  id="checkout-fullname"
                  type="text"
                  [(ngModel)]="guestFullName"
                  name="guestFullName"
                  placeholder="Full name as on Govt ID"
                  data-testid="checkout-guest-name-input"
                  class="mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label for="checkout-email" class="block text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                  Email Address (Invoice Copy)
                </label>
                <input
                  id="checkout-email"
                  type="email"
                  [(ngModel)]="guestEmail"
                  name="guestEmail"
                  placeholder="guest@example.com"
                  data-testid="checkout-guest-email-input"
                  class="mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2 text-sm"
                />
                @if (fieldErrors()['guestEmail']) {
                  <p class="mt-1 text-[11px] text-[#B91C1C]" data-testid="checkout-email-error">
                    {{ fieldErrors()['guestEmail'] }}
                  </p>
                }
              </div>
              <div class="sm:col-span-2">
                <label for="checkout-requests" class="block text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                  Arrival Time / Special Requests (Optional)
                </label>
                <textarea
                  id="checkout-requests"
                  rows="2"
                  [(ngModel)]="specialRequests"
                  name="specialRequests"
                  placeholder="E.g. Arriving from Kathgodam around 3 PM, fireplace setup or early heater pre-warming"
                  data-testid="checkout-special-requests"
                  class="mt-1 w-full rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2 text-sm"
                ></textarea>
              </div>
            </div>

            <div class="mt-4 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-4 text-xs leading-relaxed text-[#57534E]">
              <p class="font-semibold text-[#1C1917]">Govt ID Notice · Mandatory Check-in Verification</p>
              <p class="mt-1">
                Pre-arrival Government photo ID (Aadhaar, Passport, Driving License, or Voter ID) is required after payment. Foreign nationals require Passport &amp; Visa details for FRRO Form C compliance.
              </p>
            </div>
          </section>
        </div>

        <aside class="h-fit rounded-2xl border border-[#E7E0D6] bg-white p-6 shadow-luxury">
          <p class="eyebrow-luxury text-[#9A4E2A]">Itinerary Summary</p>
          <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Price Summary</h2>

          @if (quoteLoading()) {
            <div class="mt-4 space-y-2.5 border-t border-[#E7E0D6] pt-4">
              <div class="h-4 animate-pulse rounded bg-[#F2ECE4]"></div>
              <div class="h-4 animate-pulse rounded bg-[#F2ECE4]"></div>
              <div class="h-6 animate-pulse rounded bg-[#F2ECE4]"></div>
            </div>
          } @else if (quote(); as q) {
            <app-quote-summary [quote]="q" testId="checkout-price-summary" />
          }

          @if (!hold()) {
            <button
              type="button"
              (click)="lockAndProceedToPay()"
              [disabled]="holding() || !auth.isAuthenticated() || !quote()?.unitAvailable || holdExpired()"
              data-testid="proceed-to-pay-btn"
              class="mt-5 w-full rounded-full bg-[#1F3A32] py-3 text-sm font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] disabled:opacity-50"
            >
              {{ holding() ? 'Locking Inventory...' : 'Proceed to Pay' }}
            </button>
          } @else {
            <div class="mt-5 space-y-3 border-t border-[#E7E0D6] pt-4">
              <div class="rounded-xl border border-[#166534]/25 bg-emerald-50/70 p-3 text-xs text-[#166534]">
                Hold <strong>{{ hold()!.bookingCode }}</strong> locked (Order: {{ hold()!.razorpayOrderId }}).
              </div>
              <button
                type="button"
                (click)="goToConfirmation()"
                [disabled]="holdExpired()"
                data-testid="pay-now-confirm-btn"
                class="w-full rounded-full bg-[#1F3A32] py-3 text-sm font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] disabled:opacity-50"
              >
                Pay via Razorpay (UPI / Card)
              </button>
              @if (isDevStubGateway()) {
                <button
                  type="button"
                  (click)="simulateDevPayment()"
                  [disabled]="holdExpired() || devSimulating()"
                  data-testid="dev-simulate-payment-btn"
                  class="w-full rounded-full border border-[#1F3A32]/30 bg-[#FAF8F5] py-2.5 text-xs font-semibold text-[#1F3A32] transition hover:bg-[#F2ECE4] disabled:opacity-50"
                >
                  {{ devSimulating() ? 'Confirming Test Payment...' : 'Simulate Successful Payment (Dev)' }}
                </button>
              }
            </div>
          }
        </aside>
      </div>
      }
    </div>
  `,
})
export class CheckoutPageComponent implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly toast = inject(ToastService);
  private readonly telemetry = inject(WebVitalsTelemetryService);
  readonly storefrontConfig = inject(StorefrontConfigService);
  readonly auth = inject(AuthStateService);

  readonly holdId = input.required<string>();
  readonly quote = signal<BookingQuoteResponse | null>(null);
  readonly quoteLoading = signal(false);
  readonly hold = signal<BookingHoldResponse | null>(null);
  readonly holding = signal(false);
  readonly remainingSeconds = signal(600);
  readonly holdExpired = signal(false);
  readonly missingParams = signal(false);
  readonly errorMsg = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string>>({});

  readonly otpSent = signal(false);
  readonly otpBusy = signal(false);
  readonly devSimulating = signal(false);
  readonly isDevStubGateway = computed(() => {
    const h = this.hold();
    if (!h) return false;
    return (
      !h.razorpayKeyId ||
      h.razorpayKeyId === 'rzp_test_stub' ||
      (h.razorpayOrderId ?? '').startsWith('order_stub_')
    );
  });

  readonly whatsappFallbackUrl = computed(() => {
    const estate = this.slug || 'Haven & Hearth estate';
    const dates = this.checkIn && this.checkOut ? ` from ${this.checkIn} to ${this.checkOut}` : '';
    const guests = Math.max(1, (this.adults || 2) + (this.children || 0));
    const q = this.quote();
    const total = q ? ` (Quoted total INR ${q.totalPayable})` : '';
    return this.storefrontConfig.buildWhatsappUrl(
      `Hi, I would like to reserve ${estate}${dates} for ${guests} guests${total}.`,
    );
  });

  slug = '';
  unitId = '';
  checkIn = '';
  checkOut = '';
  adults = 2;
  children = 0;
  pets = 0;
  mealPlanId: string | null = null;
  couponCode: string | null = null;
  vegAdults: number | null = null;
  nonVegAdults: number | null = null;
  jainAdults: number | null = null;
  guestState: string | null = null;

  phone = '';
  otp = '';
  guestFullName = '';
  guestEmail = '';
  specialRequests = '';

  private idempotencyKey = '';
  private countdownInterval?: ReturnType<typeof setInterval>;

  readonly formattedCountdown = computed(() => {
    const secs = Math.max(0, this.remainingSeconds());
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  });

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    this.slug = q.get('slug') ?? '';
    this.unitId = q.get('unitId') ?? '';
    this.checkIn = q.get('checkIn') ?? '';
    this.checkOut = q.get('checkOut') ?? '';
    this.adults = Number(q.get('adults') ?? 2) || 2;
    this.children = Number(q.get('children') ?? 0) || 0;
    this.pets = Number(q.get('pets') ?? 0) || 0;
    this.mealPlanId = q.get('mealPlanId');
    this.couponCode = q.get('couponCode');
    this.vegAdults = q.get('vegAdults') !== null ? Number(q.get('vegAdults')) : null;
    this.nonVegAdults = q.get('nonVegAdults') !== null ? Number(q.get('nonVegAdults')) : null;
    this.jainAdults = q.get('jainAdults') !== null ? Number(q.get('jainAdults')) : null;
    this.guestState = q.get('guestState');
    this.idempotencyKey = this.createIdempotencyKey();

    const user = this.auth.user();
    if (user) {
      this.guestFullName = user.fullName ?? '';
      this.guestEmail = user.email ?? '';
    }

    if (this.unitId && this.checkIn && this.checkOut) {
      this.missingParams.set(false);
      this.loadQuote();
    } else {
      this.missingParams.set(true);
    }
  }

  ngOnDestroy(): void {
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
    }
  }

  sendOtp(): void {
    if (this.otpBusy()) return;
    this.otpBusy.set(true);
    this.errorMsg.set(null);
    this.fieldErrors.set({});
    this.auth.sendOtp(this.phone).subscribe({
      next: () => {
        this.otpBusy.set(false);
        this.otpSent.set(true);
        this.toast.info('OTP dispatched to your mobile number.');
      },
      error: (err) => {
        this.otpBusy.set(false);
        const parsed = parseProblemError(err, 'Failed to send OTP');
        this.errorMsg.set(parsed.message);
        this.fieldErrors.set(parsed.fieldErrors);
      },
    });
  }

  verifyOtp(): void {
    if (this.otpBusy()) return;
    this.otpBusy.set(true);
    this.errorMsg.set(null);
    this.fieldErrors.set({});
    this.auth.verifyOtp({ phone: this.phone, otp: this.otp }).subscribe({
      next: (res) => {
        this.otpBusy.set(false);
        if (!this.guestFullName && res.user.fullName) this.guestFullName = res.user.fullName;
        if (!this.guestEmail && res.user.email) this.guestEmail = res.user.email;
        this.toast.success('Mobile verified.');
      },
      error: (err) => {
        this.otpBusy.set(false);
        const parsed = parseProblemError(err, 'OTP verification failed');
        this.errorMsg.set(parsed.message);
        this.fieldErrors.set(parsed.fieldErrors);
      },
    });
  }

  lockAndProceedToPay(): void {
    if (this.holding() || this.holdExpired() || !this.unitId || !this.checkIn || !this.checkOut) return;
    const trimmedEmail = this.guestEmail.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      const msg = 'Enter a valid email address for GST invoice delivery.';
      this.fieldErrors.set({ guestEmail: msg });
      this.errorMsg.set(msg);
      return;
    }
    this.holding.set(true);
    this.errorMsg.set(null);
    this.fieldErrors.set({});

    const headers = new HttpHeaders({ 'Idempotency-Key': this.idempotencyKey });
    this.http
      .post<BookingHoldResponse>(
        `${this.auth.apiBaseUrl}/api/v1/bookings/hold`,
        {
          unitId: this.unitId,
          checkIn: this.checkIn,
          checkOut: this.checkOut,
          adults: this.adults,
          children: this.children,
          pets: this.pets,
          mealPlanId: this.mealPlanId,
          couponCode: this.couponCode,
          vegAdults: this.vegAdults,
          nonVegAdults: this.nonVegAdults,
          jainAdults: this.jainAdults,
          guestState: this.guestState,
        },
        { headers },
      )
      .subscribe({
        next: (res) => {
          this.holding.set(false);
          this.hold.set(res);
          this.startCountdown(res.expiresAt);
          this.telemetry.trackFunnel('FUNNEL_HOLD');
        },
        error: (err) => {
          this.holding.set(false);
          const parsed = parseProblemError(err, 'Unable to lock selected dates');
          this.errorMsg.set(parsed.message);
          this.fieldErrors.set(parsed.fieldErrors);
        },
      });
  }

  goToConfirmation(): void {
    const h = this.hold();
    if (!h) return;
    const navOptions = {
      queryParams: this.slug ? { slug: this.slug } : undefined,
      state: this.guestFullName ? { guestName: this.guestFullName } : undefined,
    };
    if (
      isPlatformBrowser(this.platformId) &&
      h.razorpayOrderId &&
      h.razorpayKeyId &&
      h.razorpayKeyId !== 'rzp_test_stub' &&
      !h.razorpayOrderId.startsWith('order_stub_')
    ) {
      void this.openRazorpayCheckout(h, navOptions);
      return;
    }
    void this.router.navigate(['/bookings', h.bookingCode], navOptions);
  }

  simulateDevPayment(): void {
    const h = this.hold();
    if (!h || this.devSimulating() || this.holdExpired()) return;
    this.devSimulating.set(true);
    this.errorMsg.set(null);
    const navOptions = {
      queryParams: this.slug ? { slug: this.slug } : undefined,
      state: this.guestFullName ? { guestName: this.guestFullName } : undefined,
    };
    this.http
      .post<SimulatePaymentResponse>(`${this.auth.apiBaseUrl}/api/v1/dev/payments/simulate-success`, {
        bookingCode: h.bookingCode,
      })
      .subscribe({
        next: () => {
          this.devSimulating.set(false);
          this.toast.success('Simulated Razorpay webhook captured.');
          void this.router.navigate(['/bookings', h.bookingCode], navOptions);
        },
        error: (err) => {
          this.devSimulating.set(false);
          this.errorMsg.set(parseProblemError(err, 'Dev payment simulation failed').message);
        },
      });
  }

  private async openRazorpayCheckout(
    h: BookingHoldResponse,
    navOptions: { queryParams?: Record<string, string>; state?: Record<string, string> },
  ): Promise<void> {
    try {
      await this.loadRazorpayScript();
      const win = globalThis as { Razorpay?: new (opts: Record<string, unknown>) => { open(): void } };
      if (!win.Razorpay) {
        await this.router.navigate(['/bookings', h.bookingCode], navOptions);
        return;
      }
      const rzp = new win.Razorpay({
        key: h.razorpayKeyId,
        amount: h.amountInPaise,
        currency: 'INR',
        name: 'Haven & Hearth',
        description: `Reservation ${h.bookingCode}`,
        order_id: h.razorpayOrderId,
        handler: () => {
          void this.router.navigate(['/bookings', h.bookingCode], navOptions);
        },
      });
      rzp.open();
    } catch {
      await this.router.navigate(['/bookings', h.bookingCode], navOptions);
    }
  }

  private loadRazorpayScript(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!isPlatformBrowser(this.platformId)) {
        resolve();
        return;
      }
      const win = globalThis as { Razorpay?: unknown };
      if (win.Razorpay) {
        resolve();
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Failed to load Razorpay Checkout JS'));
      document.head.appendChild(script);
    });
  }

  private loadQuote(): void {
    this.quoteLoading.set(true);
    this.http
      .post<BookingQuoteResponse>(`${this.auth.apiBaseUrl}/api/v1/bookings/quote`, {
        unitId: this.unitId,
        checkIn: this.checkIn,
        checkOut: this.checkOut,
        adults: this.adults,
        children: this.children,
        mealPlanId: this.mealPlanId,
        couponCode: this.couponCode,
        vegAdults: this.vegAdults,
        nonVegAdults: this.nonVegAdults,
        jainAdults: this.jainAdults,
        guestState: this.guestState,
      })
      .subscribe({
        next: (res) => {
          this.quote.set(res);
          this.quoteLoading.set(false);
        },
        error: (err) => {
          this.quoteLoading.set(false);
          this.errorMsg.set(parseProblemError(err, 'Unable to load pricing summary').message);
        },
      });
  }

  private startCountdown(expiresAtIso: string): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    const expiresMs = new Date(expiresAtIso).getTime();
    const update = () => {
      const diffSec = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
      this.remainingSeconds.set(diffSec);
      if (diffSec === 0) {
        this.holdExpired.set(true);
        if (this.countdownInterval) {
          clearInterval(this.countdownInterval);
        }
      }
    };
    update();
    this.countdownInterval = setInterval(update, 1000);
  }

  private createIdempotencyKey(): string {
    if (isPlatformBrowser(this.platformId) && typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      return crypto.randomUUID();
    }
    return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
