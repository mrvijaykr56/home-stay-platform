import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  API_BASE_URL,
  API_BASE_URL_TOKEN,
  AuthStateService,
  todayLocalIso,
} from '@homestay/shared-models';
import { App } from './app';
import { BookingStatusPageComponent } from './booking-status.page';
import { CheckoutPageComponent } from './checkout.page';
import { SeoJsonLdService } from './seo-jsonld.service';
import { StaysPageComponent } from './stays.page';
import { VillaDetailPageComponent } from './villa-detail.page';

describe('WWW Storefront App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App, StaysPageComponent, CheckoutPageComponent, BookingStatusPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('renders brand header cleanly without hydration errors', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('header')?.textContent).toContain('Haven & Hearth');
  });

  it('injects LodgingBusiness JSON-LD into document head safely', () => {
    const seo = TestBed.inject(SeoJsonLdService);
    seo.setLodgingBusinessSchema({
      name: 'Villa Sol',
      description: 'Luxury 4BHK Villa',
      city: 'Lonavala',
      state: 'Maharashtra',
      address: 'Tungarli Hills',
      url: 'https://www.yourdomain.com/villa/villa-sol',
    });
    const script = document.getElementById('homestay-jsonld');
    expect(script?.textContent).toContain('LodgingBusiness');
    expect(script?.textContent).toContain('Villa Sol');
  });

  it('renders empty search state with flexible dates and pre-filled WhatsApp Concierge CTA', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StaysPageComponent);
    fixture.componentRef.setInput('city', 'lonavala');
    fixture.detectChanges();

    const req = httpMock.expectOne((r) => r.url === `${API_BASE_URL}/api/v1/properties`);
    req.flush({ content: [], totalElements: 0, totalPages: 0, size: 20, number: 0 });
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="empty-search-state"]')?.textContent).toContain(
      'No villas available for these exact dates',
    );
    expect(el.querySelector('[data-testid="flexible-dates-minus2"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="flexible-dates-plus2"]')).toBeTruthy();
    const waHref = el.querySelector('[data-testid="whatsapp-concierge-btn"]')?.getAttribute('href') ?? '';
    expect(waHref).toContain('https://wa.me/');
    expect(waHref).toContain('Lonavala');
  });

  it('prevents double-click on Proceed to Pay and sends single Idempotency-Key request', () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const auth = TestBed.inject(AuthStateService);
    auth.setSession({
      accessToken: 'guest-jwt',
      user: { id: 'g-1', fullName: 'Guest', email: null, phone: '+919876543210', role: 'GUEST' },
    });

    const fixture = TestBed.createComponent(CheckoutPageComponent);
    fixture.componentRef.setInput('holdId', 'new');
    fixture.componentInstance.unitId = 'u-1';
    fixture.componentInstance.checkIn = '2027-10-10';
    fixture.componentInstance.checkOut = '2027-10-12';
    fixture.componentInstance.quote.set({
      propertyId: 'p-1',
      unitId: 'u-1',
      nights: 2,
      adults: 2,
      children: 0,
      unitAvailable: true,
      baseTariff: 10000,
      extraGuestTotal: 0,
      mealTotal: 0,
      discountAmount: 0,
      appliedCouponCode: null,
      taxableValue: 10000,
      appliedGstPct: 12,
      cgstAmount: 600,
      sgstAmount: 600,
      igstAmount: 0,
      gstAmount: 1200,
      securityDeposit: 5000,
      totalPayable: 16200,
      ecoMode: 'SECTION_9_5',
      nightlyBreakdown: [],
    });
    fixture.detectChanges();

    fixture.componentInstance.unitId = 'u-1';
    fixture.componentInstance.checkIn = '2027-05-01';
    fixture.componentInstance.checkOut = '2027-05-03';
    fixture.componentInstance.lockAndProceedToPay();
    fixture.componentInstance.lockAndProceedToPay();

    const holdCalls = httpMock.match(`${API_BASE_URL}/api/v1/bookings/hold`);
    expect(holdCalls.length).toBe(1);
    expect(holdCalls[0].request.headers.get('Idempotency-Key')).toBeTruthy();
    holdCalls[0].flush({
      bookingId: 'b-1',
      bookingCode: 'HS-TEST1234',
      status: 'PENDING',
      source: 'DIRECT',
      holdTtlMinutes: 10,
      razorpayOrderId: 'order_123',
      razorpayKeyId: 'rzp_test',
      amountInPaise: 1620000,
      totalPayable: 16200,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      paymentLinkUrl: null,
    });
  });

  it('shows guidance banner on /checkout/new when stay query params are missing and validates blank KYC name', () => {
    const fixture = TestBed.createComponent(CheckoutPageComponent);
    fixture.componentRef.setInput('holdId', 'new');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="checkout-missing-params"]')?.textContent).toContain(
      'Missing stay details',
    );

    const statusFixture = TestBed.createComponent(BookingStatusPageComponent);
    statusFixture.componentRef.setInput('code', 'HS-TEST1234');
    statusFixture.componentInstance.guestName = '   ';
    const file = new File(['abc'], 'id.png', { type: 'image/png' });
    statusFixture.componentInstance.selectedFile.set(file);
    statusFixture.componentInstance.uploadKyc();
    expect(statusFixture.componentInstance.errorMsg()).toContain('Full guest name is required');
  });

  it('refetches stays reactively on city change, shows retry banner on 500, and clamps negative date shift to today', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StaysPageComponent);
    fixture.componentRef.setInput('city', 'lonavala');
    fixture.detectChanges();

    const first = httpMock.expectOne((r) => r.url === `${API_BASE_URL}/api/v1/properties`);
    first.flush({ content: [], totalElements: 0, totalPages: 0, size: 20, number: 0 });

    fixture.componentRef.setInput('city', 'nainital');
    fixture.detectChanges();

    const second = httpMock.expectOne(
      (r) => r.url === `${API_BASE_URL}/api/v1/properties` && r.params.get('city') === 'Nainital',
    );
    second.flush({ detail: 'Database error' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="stays-error-banner"]')?.textContent).toContain('Database error');

    const today = todayLocalIso();
    fixture.componentInstance.checkIn = today;
    fixture.componentInstance.checkOut = today;
    fixture.componentInstance.shiftDates(-2);
    expect(fixture.componentInstance.checkIn >= today).toBe(true);
    const shiftedReq = httpMock.expectOne(
      (r) =>
        r.url === `${API_BASE_URL}/api/v1/properties` &&
        r.params.get('checkIn') === today,
    );
    shiftedReq.flush({ content: [], totalElements: 0, totalPages: 0, size: 20, number: 0 });
    httpMock.verify();
  });

  it('uses runtime API_BASE_URL_TOKEN and encoded slugs in VillaDetailPageComponent', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [VillaDetailPageComponent],
      providers: [
        provideRouter([]),
        { provide: API_BASE_URL_TOKEN, useValue: 'https://api.custom.local' },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(VillaDetailPageComponent);
    fixture.componentRef.setInput('slug', 'villa sol');
    fixture.detectChanges();

    const req = httpMock.expectOne(
      (r) => r.url === 'https://api.custom.local/api/v1/properties/villa%20sol',
    );
    req.flush({}, { status: 404, statusText: 'Not Found' });
    httpMock.verify();
  });

  it('formats checkout summary in en-IN INR and surfaces ProblemDetail Retry-After messages', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(CheckoutPageComponent);
    fixture.componentRef.setInput('holdId', 'new');
    fixture.componentInstance.unitId = 'u-1';
    fixture.componentInstance.checkIn = '2027-10-10';
    fixture.componentInstance.checkOut = '2027-10-12';
    fixture.componentInstance.quote.set({
      propertyId: 'p-1',
      unitId: 'u-1',
      nights: 2,
      adults: 2,
      children: 0,
      unitAvailable: true,
      baseTariff: 10000,
      extraGuestTotal: 0,
      mealTotal: 0,
      discountAmount: 0,
      appliedCouponCode: null,
      taxableValue: 10000,
      appliedGstPct: 12,
      cgstAmount: 600,
      sgstAmount: 600,
      igstAmount: 0,
      gstAmount: 1200,
      securityDeposit: 5000,
      totalPayable: 16200,
      ecoMode: 'SECTION_9_5',
      nightlyBreakdown: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="checkout-price-summary"]')?.textContent).toContain('₹16,200');

    fixture.componentInstance.phone = '9876543210';
    fixture.componentInstance.sendOtp();
    const otpReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/auth/otp/send`);
    otpReq.flush(
      { status: 429, detail: 'Too many OTP requests.', code: 'OTP_RATE_LIMIT_EXCEEDED' },
      { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '120' } },
    );
    expect(fixture.componentInstance.errorMsg()).toContain('Retry after 2m.');
    httpMock.verify();
  });

  it('refreshes unit availability on guest count edits and distinguishes capacity limits from unavailable dates', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(VillaDetailPageComponent);
    fixture.componentRef.setInput('slug', 'deodar-crest-nainital');
    fixture.componentInstance.adults = 4;
    fixture.detectChanges();

    const detailReq = httpMock.expectOne((req) =>
      req.url.includes('/api/v1/properties/deodar-crest-nainital') && req.params.get('adults') === '4',
    );
    detailReq.flush({
      property: {
        id: 'p1',
        name: 'Deodar Crest',
        slug: 'deodar-crest-nainital',
        city: 'Nainital',
        state: 'Uttarakhand',
        address: 'Ayarpatta Ridge',
        latitude: 29.38,
        longitude: 79.46,
        securityDepositDefault: 15000,
        amenities: ['Pet-Friendly'],
        policies: {},
        bedroomCount: 3,
        maxGuests: 9,
        heroImageUrl: null,
      },
      media: [],
      units: [
        {
          id: 'u-villa',
          propertyId: 'p1',
          parentUnitId: null,
          name: 'Deodar Entire Estate',
          unitType: 'ENTIRE_VILLA',
          baseGuests: 6,
          maxGuests: 9,
          weekdayPrice: 24000,
          weekendPrice: 28500,
          extraGuestPrice: 1500,
          active: true,
        },
        {
          id: 'u-room',
          propertyId: 'p1',
          parentUnitId: 'u-villa',
          name: 'Ayarpatta Pine Suite',
          unitType: 'ROOM',
          baseGuests: 2,
          maxGuests: 3,
          weekdayPrice: 8500,
          weekendPrice: 10500,
          extraGuestPrice: 1000,
          active: true,
        },
      ],
      mealPlans: [],
      availableUnitIds: ['u-villa'],
    });
    httpMock.expectOne(`${API_BASE_URL}/api/v1/bookings/quote`).flush({
      unitId: 'u-villa',
      unitName: 'Deodar Entire Estate',
      unitAvailable: true,
      unavailableReason: null,
      nights: 2,
      baseTariff: 48000,
      extraGuestFee: 0,
      mealTotal: 0,
      discountAmount: 0,
      appliedCouponCode: null,
      taxableValue: 48000,
      appliedGstPct: 18,
      cgstAmount: 4320,
      sgstAmount: 4320,
      igstAmount: 0,
      gstAmount: 8640,
      securityDeposit: 15000,
      totalPayable: 71640,
      ecoMode: 'SECTION_9_5',
      nightlyBreakdown: [],
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const roomBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="unit-option-room-u-room"]',
    ) as HTMLButtonElement;
    expect(roomBtn.disabled).toBe(true);
    expect(roomBtn.textContent).toContain('Fits up to 3 guests');
    expect(roomBtn.textContent).not.toContain('Unavailable for selected dates');

    fixture.componentInstance.adults = 2;
    fixture.componentInstance.onGuestCountsChanged();
    await new Promise((resolve) => setTimeout(resolve, 300));

    const refreshDetailReq = httpMock.expectOne((req) =>
      req.url.includes('/api/v1/properties/deodar-crest-nainital') && req.params.get('adults') === '2',
    );
    refreshDetailReq.flush({
      property: {
        id: 'p1',
        name: 'Deodar Crest',
        slug: 'deodar-crest-nainital',
        city: 'Nainital',
        state: 'Uttarakhand',
        address: 'Ayarpatta Ridge',
        latitude: 29.38,
        longitude: 79.46,
        securityDepositDefault: 15000,
        amenities: ['Pet-Friendly'],
        policies: {},
        bedroomCount: 3,
        maxGuests: 9,
        heroImageUrl: null,
      },
      media: [],
      units: [
        {
          id: 'u-villa',
          propertyId: 'p1',
          parentUnitId: null,
          name: 'Deodar Entire Estate',
          unitType: 'ENTIRE_VILLA',
          baseGuests: 6,
          maxGuests: 9,
          weekdayPrice: 24000,
          weekendPrice: 28500,
          extraGuestPrice: 1500,
          active: true,
        },
        {
          id: 'u-room',
          propertyId: 'p1',
          parentUnitId: 'u-villa',
          name: 'Ayarpatta Pine Suite',
          unitType: 'ROOM',
          baseGuests: 2,
          maxGuests: 3,
          weekdayPrice: 8500,
          weekendPrice: 10500,
          extraGuestPrice: 1000,
          active: true,
        },
      ],
      mealPlans: [],
      availableUnitIds: ['u-villa', 'u-room'],
    });
    httpMock
      .match(`${API_BASE_URL}/api/v1/bookings/quote`)
      .forEach((req) => {
        if (!req.cancelled) {
          req.flush({
          unitId: 'u-villa',
          unitName: 'Deodar Entire Estate',
          unitAvailable: true,
          unavailableReason: null,
          nights: 2,
          baseTariff: 48000,
          extraGuestFee: 0,
          mealTotal: 0,
          discountAmount: 0,
          appliedCouponCode: null,
          taxableValue: 48000,
          appliedGstPct: 18,
          cgstAmount: 4320,
          sgstAmount: 4320,
          igstAmount: 0,
          gstAmount: 8640,
          securityDeposit: 15000,
          totalPayable: 71640,
            ecoMode: 'SECTION_9_5',
            nightlyBreakdown: [],
          });
        }
      });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(roomBtn.disabled).toBe(false);
    httpMock.verify();
  });
});
