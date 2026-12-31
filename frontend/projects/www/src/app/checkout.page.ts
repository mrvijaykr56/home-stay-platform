import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Component, OnDestroy, OnInit, PLATFORM_ID, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  AuthStateService,
  BookingHoldResponse,
  BookingQuoteResponse,
  ToastService,
  parseProblemError,
} from '@homestay/shared-models';
import { QuoteSummaryComponent } from './quote-summary.component';

@Component({
  selector: 'app-checkout-page',
  imports: [FormsModule, RouterLink, QuoteSummaryComponent],
  template: `
    <div class="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-xs font-semibold uppercase tracking-widest text-amber-800">Secure Checkout</p>
          <h1 class="mt-1 font-serif text-2xl font-semibold text-stone-900">Complete Your Reservation</h1>
        </div>
        @if (hold() && !holdExpired()) {
          <div
            class="rounded-full border border-amber-300 bg-amber-50 px-4 py-1.5 text-xs font-semibold text-amber-900"
            data-testid="hold-countdown-timer"
          >
            Hold expires in {{ formattedCountdown() }}
          </div>
        }
      </div>

      @if (holdExpired()) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="hold-expired-modal"
        >
          <div class="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-xl">
            <h2 class="font-serif text-xl font-semibold text-red-900">
              Your {{ hold()?.holdTtlMinutes ?? 10 }}-minute hold expired
            </h2>
            <p class="mt-2 text-sm text-stone-600">
              Inventory locks expire automatically after {{ hold()?.holdTtlMinutes ?? 10 }} minutes so other travelers can book open dates.
            </p>
            <a
              [routerLink]="slug ? ['/villa', slug] : ['/']"
              data-testid="recheck-availability-btn"
              class="mt-4 inline-block rounded-xl bg-amber-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-900"
            >
              Re-check Availability
            </a>
          </div>
        </div>
      }

      @if (missingParams()) {
        <div
          class="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center"
          role="alert"
          data-testid="checkout-missing-params"
        >
          <h2 class="font-serif text-lg font-semibold text-stone-900">Missing stay details</h2>
          <p class="mt-1 text-sm text-stone-600">
            Please select a villa, check-in date, and check-out date first.
          </p>
          <a
            routerLink="/"
            class="mt-4 inline-block rounded-xl bg-amber-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-900"
          >
            Browse Villas
          </a>
        </div>
      }

      @if (errorMsg()) {
        <div class="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700" data-testid="checkout-error">
          {{ errorMsg() }}
        </div>
      }

      <div class="grid gap-6 lg:grid-cols-3">
        <div class="space-y-6 lg:col-span-2">
          @if (!auth.isAuthenticated()) {
            <section class="rounded-2xl border border-stone-200 bg-white p-6">
              <h2 class="font-serif text-lg font-semibold text-stone-900">Verify Mobile Number</h2>
              <p class="mt-1 text-xs text-stone-600">
                Sign in with your mobile OTP to lock your 10-minute checkout hold and download your GST invoice.
              </p>

              <div class="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <label for="checkout-phone" class="block text-[11px] font-semibold uppercase text-stone-500">
                    Mobile Number
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    [(ngModel)]="phone"
                    placeholder="9876543210"
                    data-testid="checkout-phone-input"
                    class="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                </div>
                @if (otpSent()) {
                  <div>
                    <label for="checkout-otp" class="block text-[11px] font-semibold uppercase text-stone-500">
                      6-Digit OTP
                    </label>
                    <input
                      id="checkout-otp"
                      type="text"
                      [(ngModel)]="otp"
                      placeholder="123456"
                      data-testid="checkout-otp-input"
                      class="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                    />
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
                    class="rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {{ otpBusy() ? 'Sending...' : 'Send OTP' }}
                  </button>
                } @else {
                  <button
                    type="button"
                    (click)="verifyOtp()"
                    [disabled]="otpBusy()"
                    data-testid="checkout-verify-otp-btn"
                    class="rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {{ otpBusy() ? 'Verifying...' : 'Verify & Continue' }}
                  </button>
                }
              </div>
            </section>
          }

          <section class="rounded-2xl border border-stone-200 bg-white p-6">
            <h2 class="font-serif text-lg font-semibold text-stone-900">Guest Stay &amp; KYC Notice</h2>
            <p class="mt-1 text-xs text-stone-600">
              Check-in {{ checkIn }} · Check-out {{ checkOut }} · {{ adults }} adults, {{ children }} children.
            </p>
            <div class="mt-4 rounded-xl bg-stone-50 p-4 text-xs text-stone-700">
              Government photo ID (Aadhaar, Passport, Driving License, or Voter ID) is mandatory for all adult guests prior to check-in. Foreign nationals require Passport &amp; Visa details for FRRO Form C compliance.
            </div>
          </section>
        </div>

        <aside class="h-fit rounded-2xl border border-stone-200 bg-white p-5">
          <h2 class="font-serif text-lg font-semibold text-stone-900">Price Summary</h2>

          @if (quoteLoading()) {
            <div class="mt-4 space-y-2">
              <div class="h-4 animate-pulse rounded bg-stone-200"></div>
              <div class="h-4 animate-pulse rounded bg-stone-200"></div>
              <div class="h-6 animate-pulse rounded bg-stone-200"></div>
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
              class="mt-5 w-full rounded-xl bg-amber-800 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-900 disabled:opacity-50"
            >
              {{ holding() ? 'Locking Inventory...' : 'Proceed to Pay' }}
            </button>
          } @else {
            <div class="mt-4 space-y-2">
              <p class="text-xs text-emerald-800">
                Hold <strong>{{ hold()!.bookingCode }}</strong> locked (Order: {{ hold()!.razorpayOrderId }}).
              </p>
              <button
                type="button"
                (click)="goToConfirmation()"
                [disabled]="holdExpired()"
                data-testid="pay-now-confirm-btn"
                class="w-full rounded-xl bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                Complete Payment &amp; Check Status
              </button>
            </div>
          }
        </aside>
      </div>
    </div>
  `,
})
export class CheckoutPageComponent implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly toast = inject(ToastService);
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

  readonly otpSent = signal(false);
  readonly otpBusy = signal(false);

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
    this.auth.sendOtp(this.phone).subscribe({
      next: () => {
        this.otpBusy.set(false);
        this.otpSent.set(true);
        this.toast.info('OTP dispatched to your mobile number.');
      },
      error: (err) => {
        this.otpBusy.set(false);
        this.errorMsg.set(parseProblemError(err, 'Failed to send OTP').message);
      },
    });
  }

  verifyOtp(): void {
    if (this.otpBusy()) return;
    this.otpBusy.set(true);
    this.errorMsg.set(null);
    this.auth.verifyOtp({ phone: this.phone, otp: this.otp }).subscribe({
      next: () => {
        this.otpBusy.set(false);
        this.toast.success('Mobile verified.');
      },
      error: (err) => {
        this.otpBusy.set(false);
        this.errorMsg.set(parseProblemError(err, 'OTP verification failed').message);
      },
    });
  }

  lockAndProceedToPay(): void {
    if (this.holding() || this.holdExpired() || !this.unitId || !this.checkIn || !this.checkOut) return;
    this.holding.set(true);
    this.errorMsg.set(null);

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
        },
        error: (err) => {
          this.holding.set(false);
          this.errorMsg.set(parseProblemError(err, 'Unable to lock selected dates').message);
        },
      });
  }

  goToConfirmation(): void {
    const h = this.hold();
    if (!h) return;
    if (
      isPlatformBrowser(this.platformId) &&
      h.razorpayOrderId &&
      h.razorpayKeyId &&
      h.razorpayKeyId !== 'rzp_test_stub' &&
      !h.razorpayOrderId.startsWith('order_stub_')
    ) {
      void this.openRazorpayCheckout(h);
      return;
    }
    void this.router.navigate(['/bookings', h.bookingCode]);
  }

  private async openRazorpayCheckout(h: BookingHoldResponse): Promise<void> {
    try {
      await this.loadRazorpayScript();
      const win = globalThis as { Razorpay?: new (opts: Record<string, unknown>) => { open(): void } };
      if (!win.Razorpay) {
        await this.router.navigate(['/bookings', h.bookingCode]);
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
          void this.router.navigate(['/bookings', h.bookingCode]);
        },
      });
      rzp.open();
    } catch {
      await this.router.navigate(['/bookings', h.bookingCode]);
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
