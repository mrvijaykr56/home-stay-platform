import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import {
  API_BASE_URL,
  API_BASE_URL_TOKEN,
  AuthStateService,
  StorefrontConfigService,
  todayLocalIso,
} from '@homestay/shared-models';
import { BookingStatusPageComponent } from './booking-status.page';
import { CheckoutPageComponent } from './checkout.page';
import { GuestAvailabilityCalendarComponent } from './components/guest-availability-calendar.component';
import { GuestNumberStepperComponent } from './components/guest-number-stepper.component';
import { LightboxModalComponent } from './components/lightbox-modal.component';
import { SearchPillComponent } from './components/search-pill.component';
import { StaysMapComponent } from './components/stays-map.component';
import { VillaCardComponent } from './components/villa-card.component';
import { GuestCatalogStoreService } from './guest-catalog-store.service';
import { GuestShellComponent } from './guest-shell.component';
import { HomePageComponent } from './home.page';
import { SeoJsonLdService } from './seo-jsonld.service';
import { ShortlistPageComponent } from './shortlist.page';
import { StaysPageComponent } from './stays.page';
import { VillaDetailPageComponent } from './villa-detail.page';

describe('Guest Storefront Feature', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        GuestShellComponent,
        HomePageComponent,
        StaysPageComponent,
        VillaDetailPageComponent,
        CheckoutPageComponent,
        BookingStatusPageComponent,
        ShortlistPageComponent,
        VillaCardComponent,
        SearchPillComponent,
        LightboxModalComponent,
        GuestNumberStepperComponent,
        GuestAvailabilityCalendarComponent,
        StaysMapComponent,
      ],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('renders GuestShell brand header and WhatsApp Concierge footer cleanly without hydration errors', async () => {
    const fixture = TestBed.createComponent(GuestShellComponent);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const headerText = compiled.querySelector('header')?.textContent ?? '';
    expect(headerText).toContain('Haven & Hearth');
    expect(headerText).not.toContain('Collections');
    expect(headerText).not.toContain('The Experience');
    expect(headerText).not.toContain('List Your Home');
    expect(compiled.querySelector('[data-testid="guest-login-link"]')).toBeTruthy();
    expect(compiled.querySelector('[data-testid="guest-footer-whatsapp"]')?.getAttribute('href')).toContain(
      'https://wa.me/',
    );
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
      (r) => r.url === `${API_BASE_URL}/api/v1/properties` && r.params.get('checkIn') === today,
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

    const detailReq = httpMock.expectOne(
      (req) => req.url.endsWith('/api/v1/properties/deodar-crest-nainital') && req.params.get('adults') === '4',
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

    const refreshDetailReq = httpMock.expectOne(
      (req) => req.url.endsWith('/api/v1/properties/deodar-crest-nainital') && req.params.get('adults') === '2',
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
    httpMock.match(`${API_BASE_URL}/api/v1/bookings/quote`).forEach((req) => {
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
    httpMock
      .match((r) => r.url.includes('/availability-calendar') || r.url.includes('/reviews'))
      .forEach((r) =>
        r.flush(
          r.request.url.includes('/reviews')
            ? { summary: { averageRating: null, reviewCount: 0 }, reviews: [] }
            : { unitId: 'u-villa', unitName: 'Deodar Entire Estate', unitType: 'ENTIRE_VILLA', currency: 'INR', days: [] },
        ),
      );
    httpMock.verify();
  });

  it('renders VillaCardComponent luxury badges, per-guest split, slide cycling, shortlist save, and share action', async () => {
    localStorage.removeItem('homestay_saved_villas');
    const fixture = TestBed.createComponent(VillaCardComponent);
    fixture.componentRef.setInput('property', {
      id: 'prop-card-1',
      name: 'Deodar Crest',
      slug: 'deodar-crest-nainital',
      city: 'Nainital',
      state: 'Uttarakhand',
      address: 'Ayarpatta Ridge',
      latitude: 29.38,
      longitude: 79.46,
      securityDepositDefault: 15000,
      amenities: ['Private Pool', 'Chef on Call'],
      policies: { altitudeFt: 6850, regionGroup: 'Kumaon' },
      heroImageUrl: 'https://cdn.example.com/1.jpg',
      bedroomCount: 4,
      maxGuests: 8,
      startingNightlyPrice: 24000,
      stayTotal: null,
      nights: null,
      availableUnitCount: 4,
    });
    fixture.componentRef.setInput('images', ['https://cdn.example.com/2.jpg', 'https://cdn.example.com/3.jpg']);
    fixture.componentRef.setInput('guestCount', 8);
    fixture.detectChanges();
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Managed & Verified');
    expect(el.textContent).not.toContain('Private Pool');
    expect(el.querySelector('div.mt-3.flex.flex-wrap')).toBeNull();
    expect(el.querySelector('[data-testid="card-altitude-badge"]')?.textContent).toContain('6,850 ft');
    expect(el.querySelector('[data-testid="card-per-guest-split"]')?.textContent).toContain('3,000');

    expect(fixture.componentInstance.activeImageUrl()).toBe('https://cdn.example.com/1.jpg');
    fixture.componentInstance.nextSlide();
    expect(fixture.componentInstance.activeImageUrl()).toBe('https://cdn.example.com/2.jpg');
    fixture.componentInstance.prevSlide();
    expect(fixture.componentInstance.activeImageUrl()).toBe('https://cdn.example.com/1.jpg');

    expect(fixture.componentInstance.isSaved()).toBe(false);
    fixture.componentInstance.toggleSaved();
    expect(fixture.componentInstance.isSaved()).toBe(true);
    fixture.componentInstance.shareProperty();
  });

  it('supports SearchPillComponent quick destination selection and search submission', async () => {
    const fixture = TestBed.createComponent(SearchPillComponent);
    let submitted = 0;
    fixture.componentInstance.searchSubmitted.subscribe(() => {
      submitted += 1;
    });
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.pickCity('Mussoorie');
    expect(fixture.componentInstance.city()).toBe('Mussoorie');
    expect(fixture.componentInstance.showCitySuggestions()).toBe(false);

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="search-city-input"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="search-open-calendar-btn"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="search-checkin-display"]')?.textContent?.trim()).toBe('Add date');
    expect(el.querySelector('[data-testid="search-checkout-display"]')?.textContent?.trim()).toBe('Add date');
    expect(el.querySelector('input[type="date"]')).toBeNull();
    expect(el.querySelector('[data-testid="search-adults-input"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="search-children-input"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="search-pets-input"]')).toBeTruthy();

    fixture.componentInstance.checkIn.set('2027-01-14');
    fixture.componentInstance.checkOut.set('2027-01-16');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="search-checkin-display"]')?.textContent?.trim()).toBe('14 Jan 2027');
    expect(el.querySelector('[data-testid="search-checkout-display"]')?.textContent?.trim()).toBe('16 Jan 2027');

    (el.querySelector('[data-testid="search-open-calendar-btn"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.calendarOpen()).toBe(true);
    expect(el.querySelector('[data-testid="availability-calendar-modal"]')).toBeTruthy();
    expect(fixture.componentInstance.quickCities).toEqual([
      'Mukteshwar',
      'Nainital',
      'Mussoorie',
      'Rishikesh',
      'Jim Corbett',
      'Almora',
      'Kanatal',
    ]);

    fixture.componentInstance.onCityFocus();
    expect(fixture.componentInstance.showCitySuggestions()).toBe(true);
    fixture.componentInstance.onCityInput('Mu');
    expect(fixture.componentInstance.visibleCitySuggestions()).toEqual(['Mukteshwar', 'Mussoorie']);
    expect(fixture.componentInstance.showCitySuggestions()).toBe(true);
    fixture.componentInstance.onCityInput('Lonavala');
    expect(fixture.componentInstance.showCitySuggestions()).toBe(false);
    fixture.componentInstance.onCityInput('Mukteshwar');
    expect(fixture.componentInstance.showCitySuggestions()).toBe(false);

    (el.querySelector('[data-testid="search-submit-btn"]') as HTMLButtonElement).click();
    expect(submitted).toBe(1);
  });

  it('navigates photos and closes on Escape inside LightboxModalComponent', async () => {
    const fixture = TestBed.createComponent(LightboxModalComponent);
    fixture.componentRef.setInput('media', [
      { id: 'm1', cdnUrl: 'https://cdn.example.com/a.jpg', caption: 'Facade', hero: true, displayOrder: 0 },
      { id: 'm2', cdnUrl: 'https://cdn.example.com/b.jpg', caption: 'Poolside', hero: false, displayOrder: 1 },
    ]);
    fixture.componentRef.setInput('propertyName', 'Deodar Crest');
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="pdp-lightbox-modal"]')).toBeTruthy();
    expect(el.textContent).toContain('1 / 2');

    fixture.componentInstance.onArrowRight();
    fixture.detectChanges();
    expect(el.textContent).toContain('2 / 2');
    expect(el.textContent).toContain('Poolside');

    fixture.componentInstance.onArrowLeft();
    fixture.detectChanges();
    expect(el.textContent).toContain('1 / 2');

    fixture.componentInstance.onEscape();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(el.querySelector('[data-testid="pdp-lightbox-modal"]')).toBeNull();
  });

  it('renders PDP per-person split, cancellation timeline, and opens bento lightbox from view-all button', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(VillaDetailPageComponent);
    fixture.componentRef.setInput('slug', 'deodar-crest-nainital');
    fixture.componentInstance.adults = 4;
    fixture.detectChanges();

    httpMock.expectOne((req) => req.url.endsWith('/api/v1/properties/deodar-crest-nainital')).flush({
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
        amenities: ['Private Pool', 'Wi-Fi', 'Chef on Call'],
        policies: {
          checkInTime: '2:00 PM',
          checkOutTime: '11:00 AM',
          altitudeFt: 6850,
          regionGroup: 'Kumaon',
          nearestHubDrive: '1h 15m from Kathgodam',
          roadAccess: 'Paved ridge drive',
          heatingType: 'Oak fireplace',
        },
        bedroomCount: 3,
        maxGuests: 9,
        heroImageUrl: 'https://cdn.example.com/hero.jpg',
      },
      media: [
        { id: 'm1', cdnUrl: 'https://cdn.example.com/hero.jpg', caption: 'Hero', hero: true, displayOrder: 0 },
        { id: 'm2', cdnUrl: 'https://cdn.example.com/deck.jpg', caption: 'Deck', hero: false, displayOrder: 1 },
      ],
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

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="pdp-altitude-badge"]')?.textContent).toContain('6,850 ft');
    expect(el.querySelector('[data-testid="pdp-transparency-grid"]')?.textContent).toContain('Oak fireplace');
    expect(el.querySelector('[data-testid="pdp-travel-time"]')?.textContent).toContain('1h 15m from Kathgodam');
    expect(el.querySelector('[data-testid="pdp-cancellation-timeline"]')?.textContent).toContain('100% Refund');
    expect(el.querySelector('[data-testid="pdp-house-rules-panel"]')).toBeNull();
    (el.querySelector('[data-testid="pdp-house-rules-toggle"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="pdp-house-rules-panel"]')?.textContent).toContain('2:00 PM');
    expect(el.querySelector('[data-testid="pdp-per-person-split"]')?.textContent).toContain('17,910');
    expect(el.innerHTML).not.toContain('15803D');
    expect(el.innerHTML).toContain('166534');

    const galleryBtn = el.querySelector('[data-testid="pdp-view-all-photos-btn"]') as HTMLButtonElement;
    expect(galleryBtn).toBeTruthy();
    galleryBtn.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="pdp-lightbox-modal"]')).toBeTruthy();
    httpMock
      .match((r) => r.url.includes('/availability-calendar') || r.url.includes('/reviews'))
      .forEach((r) =>
        r.flush(
          r.request.url.includes('/reviews')
            ? { summary: { averageRating: null, reviewCount: 0 }, reviews: [] }
            : { unitId: 'u-villa', unitName: 'Deodar Entire Estate', unitType: 'ENTIRE_VILLA', currency: 'INR', days: [] },
        ),
      );
    httpMock.verify();
  });

  it('filters HomePageComponent featured estates across Uttarakhand experience chips cleanly', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(HomePageComponent);
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/properties`).flush({
      content: [
        {
          id: 'p1',
          name: 'Nanda Skyglass Chalet',
          slug: 'nanda-skyglass-mukteshwar',
          city: 'Mukteshwar',
          state: 'Uttarakhand',
          address: 'Sitla',
          latitude: 29.47,
          longitude: 79.64,
          securityDepositDefault: 14000,
          amenities: ['Nanda Devi Snow-Peak View', 'Suspended Hearth Fireplace'],
          policies: { altitudeFt: 7200, regionGroup: 'Kumaon' },
          heroImageUrl: null,
          bedroomCount: 3,
          maxGuests: 9,
          startingNightlyPrice: 6900,
          stayTotal: null,
          nights: null,
          availableUnitCount: 3,
        },
        {
          id: 'p2',
          name: 'Amrai Safari Homestead',
          slug: 'amrai-safari-jim-corbett',
          city: 'Jim Corbett',
          state: 'Uttarakhand',
          address: 'Dhikuli',
          latitude: 29.46,
          longitude: 79.13,
          securityDepositDefault: 15000,
          amenities: ['Private Pool', 'Safari Gypsy Transfers'],
          policies: { altitudeFt: 1280, regionGroup: 'Kumaon' },
          heroImageUrl: null,
          bedroomCount: 4,
          maxGuests: 12,
          startingNightlyPrice: 9200,
          stayTotal: null,
          nights: null,
          availableUnitCount: 4,
        },
      ],
      totalElements: 2,
      totalPages: 1,
      size: 20,
      number: 0,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.experienceChips.length).toBe(9);
    expect(el.querySelectorAll('[data-testid="villa-card"]').length).toBe(2);

    (el.querySelector('[data-testid="exp-chip-snow"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="villa-card"]').length).toBe(1);
    expect(el.textContent).toContain('Nanda Skyglass Chalet');

    (el.querySelector('[data-testid="exp-chip-corbett"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="villa-card"]').length).toBe(1);
    expect(el.textContent).toContain('Amrai Safari Homestead');
    httpMock.verify();
  });

  it('shows dev simulation button on stub holds and invokes /api/v1/dev/payments/simulate-success', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CheckoutPageComponent);
    fixture.componentRef.setInput('holdId', 'new');
    fixture.componentInstance.unitId = 'u-1';
    fixture.componentInstance.checkIn = '2027-10-10';
    fixture.componentInstance.checkOut = '2027-10-12';
    fixture.componentInstance.hold.set({
      bookingId: 'b-dev-1',
      bookingCode: 'HS-DEV1234',
      status: 'PENDING',
      source: 'DIRECT',
      holdTtlMinutes: 10,
      razorpayOrderId: 'order_stub_abc123',
      razorpayKeyId: 'rzp_test_stub',
      amountInPaise: 1620000,
      totalPayable: 16200,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      paymentLinkUrl: null,
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const simBtn = el.querySelector('[data-testid="dev-simulate-payment-btn"]') as HTMLButtonElement;
    expect(simBtn).toBeTruthy();
    simBtn.click();

    const simReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/dev/payments/simulate-success`);
    expect(simReq.request.method).toBe('POST');
    expect(simReq.request.body).toEqual({ bookingCode: 'HS-DEV1234' });
    simReq.flush({ bookingCode: 'HS-DEV1234', status: 'CONFIRMED', paymentId: 'pay_dev_1' });
    expect(navSpy).toHaveBeenCalledWith(['/bookings', 'HS-DEV1234'], expect.any(Object));
    httpMock.verify();
  });

  it('loads BookingDetailResponse receipt, KYC list, upload progress, and /invoice/pdf on BookingStatusPageComponent', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const fixture = TestBed.createComponent(BookingStatusPageComponent);
    fixture.componentRef.setInput('code', 'HS-DEV1234');
    fixture.detectChanges();

    const statusReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/bookings/HS-DEV1234/status`);
    statusReq.flush({
      bookingCode: 'HS-DEV1234',
      status: 'CONFIRMED',
      source: 'DIRECT',
      propertyId: 'p-1',
      unitId: 'u-1',
      checkIn: '2027-10-10',
      checkOut: '2027-10-12',
      adults: 2,
      children: 0,
      totalPayable: 16200,
      securityDeposit: 5000,
      razorpayOrderId: 'order_stub_abc123',
      expiresAt: null,
      invoiceNumber: 'INV/2026-27/00009',
    });

    const detailReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/bookings/HS-DEV1234`);
    detailReq.flush({
      bookingCode: 'HS-DEV1234',
      status: 'CONFIRMED',
      source: 'DIRECT',
      propertyId: 'p-1',
      propertyName: 'Nanda Skyglass Chalet',
      propertySlug: 'nanda-skyglass-mukteshwar',
      propertyCity: 'Mukteshwar',
      propertyAddress: 'Sitla',
      latitude: 29.47,
      longitude: 79.64,
      unitId: 'u-1',
      unitName: 'Nanda Room 1',
      checkIn: '2027-10-10',
      checkOut: '2027-10-12',
      adults: 2,
      children: 0,
      pets: 0,
      baseTariff: 10000,
      extraGuestTotal: 0,
      mealTotal: 0,
      discountAmount: 0,
      cgstAmount: 600,
      sgstAmount: 600,
      igstAmount: 0,
      gstAmount: 1200,
      securityDeposit: 5000,
      totalPayable: 16200,
      razorpayOrderId: 'order_stub_abc123',
      expiresAt: null,
      invoiceNumber: 'INV/2026-27/00009',
    });

    const kycListReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/bookings/HS-DEV1234/kyc`);
    kycListReq.flush([
      {
        id: 'kyc-0',
        bookingId: 'b-1',
        guestName: 'Meera Kapoor',
        idType: 'AADHAAR',
        foreignNational: false,
        verified: false,
        createdAt: '2026-10-01T10:00:00Z',
      },
    ]);

    fixture.detectChanges();
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="booking-itemized-summary"]')?.textContent).toContain('Nanda Skyglass Chalet');
    expect(el.querySelector('[data-testid="kyc-uploaded-list"]')?.textContent).toContain('Meera Kapoor');

    fixture.componentInstance.guestName = 'Aarav Sen';
    fixture.componentInstance.selectedFile.set(new File(['id-bytes'], 'id.png', { type: 'image/png' }));
    fixture.componentInstance.uploadKyc();

    const uploadReq = httpMock.expectOne(
      (r) => r.url === `${API_BASE_URL}/api/v1/bookings/HS-DEV1234/kyc` && r.method === 'POST',
    );
    expect(uploadReq.request.reportProgress).toBe(true);
    uploadReq.flush({
      id: 'kyc-1',
      bookingId: 'b-1',
      guestName: 'Aarav Sen',
      idType: 'AADHAAR',
      foreignNational: false,
      verified: false,
      createdAt: '2026-10-01T10:05:00Z',
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="kyc-uploaded-list"]')?.textContent).toContain('Aarav Sen');

    fixture.componentInstance.downloadInvoice();
    const pdfReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/bookings/HS-DEV1234/invoice/pdf`);
    expect(pdfReq.request.responseType).toBe('blob');
    pdfReq.flush(new Blob(['%PDF-1.4'], { type: 'application/pdf' }));
    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
    httpMock.verify();
  });

  it('validates invalid checkout guest email before sending POST /api/v1/bookings/hold (ISS-060)', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const auth = TestBed.inject(AuthStateService);
    auth.setSession({
      accessToken: 'guest-jwt',
      user: { id: 'g-1', fullName: 'Rohan Sharma', email: null, phone: '+919900010001', role: 'GUEST' },
    });
    const route = TestBed.inject(ActivatedRoute);
    vi.spyOn(route.snapshot.queryParamMap, 'get').mockImplementation((k: string) => {
      const m: Record<string, string> = {
        unitId: 'u-1',
        checkIn: '2027-10-10',
        checkOut: '2027-10-12',
        adults: '2',
      };
      return m[k] ?? null;
    });

    const fixture = TestBed.createComponent(CheckoutPageComponent);
    fixture.componentRef.setInput('holdId', 'new');
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/bookings/quote`).flush({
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

    fixture.componentInstance.guestEmail = 'not-a-valid-email';
    fixture.componentInstance.lockAndProceedToPay();
    fixture.detectChanges();

    expect(fixture.componentInstance.fieldErrors()['guestEmail']).toBeTruthy();
    httpMock.expectNone(`${API_BASE_URL}/api/v1/bookings/hold`);
    httpMock.verify();
  });

  it('selects city dropdown suggestion via accessible click activation in SearchPillComponent (ISS-061)', async () => {
    const fixture = TestBed.createComponent(SearchPillComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.showCitySuggestions.set(true);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const almoraBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Almora'),
    ) as HTMLButtonElement | undefined;
    expect(almoraBtn).toBeTruthy();
    almoraBtn!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.city()).toBe('Almora');
    expect(fixture.componentInstance.showCitySuggestions()).toBe(false);
  });

  it('triggers manual status refresh when Refresh Status is clicked after poll timeout (B-141)', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BookingStatusPageComponent);
    fixture.componentRef.setInput('code', 'HS-RETRY1');
    fixture.detectChanges();

    const statusUrl = `${API_BASE_URL}/api/v1/bookings/HS-RETRY1/status`;
    const initialReq = httpMock.expectOne(statusUrl);
    initialReq.flush({
      bookingCode: 'HS-RETRY1',
      status: 'PENDING',
      propertyId: 'p-1',
      unitId: 'u-1',
      checkIn: '2028-06-10',
      checkOut: '2028-06-12',
      adults: 2,
      children: 0,
      baseTariff: 10000,
      extraGuestTotal: 0,
      mealTotal: 0,
      discountAmount: 0,
      gstAmount: 1200,
      securityDeposit: 5000,
      totalPayable: 16200,
      invoiceNumber: null,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    });
    await fixture.whenStable();
    fixture.detectChanges();

    fixture.componentInstance.pollTimedOut.set(true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const refreshBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Refresh Status'),
    );
    expect(refreshBtn).toBeTruthy();
    refreshBtn!.click();

    const retryReq = httpMock.expectOne(statusUrl);
    retryReq.flush({
      bookingCode: 'HS-RETRY1',
      status: 'CONFIRMED',
      propertyId: 'p-1',
      unitId: 'u-1',
      checkIn: '2028-06-10',
      checkOut: '2028-06-12',
      adults: 2,
      children: 0,
      baseTariff: 10000,
      extraGuestTotal: 0,
      mealTotal: 0,
      discountAmount: 0,
      gstAmount: 1200,
      securityDeposit: 5000,
      totalPayable: 16200,
      invoiceNumber: 'INV-2026-1',
      expiresAt: new Date().toISOString(),
    });
    httpMock.match((r) => r.url.includes('/api/v1/bookings/HS-RETRY1') || r.url.includes('/api/v1/properties')).forEach((r) => r.flush([]));
    await fixture.whenStable();
    expect(fixture.componentInstance.booking()?.status).toBe('CONFIRMED');
  });

  it('uses WCAG 2.1 AA high-contrast WhatsApp green (#0D6B61) on light backgrounds (ISS-063)', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(HomePageComponent);
    fixture.detectChanges();
    httpMock.match((req) => req.url.includes('/api/v1/properties')).forEach((req) => req.flush({ content: [] }));
    await fixture.whenStable();
    fixture.detectChanges();

    const html = (fixture.nativeElement as HTMLElement).innerHTML;
    expect(html).not.toContain('128C7E');
    expect(html).not.toContain('B4653E');
    expect(html).toContain('0D6B61');
    expect(html).toContain('9A4E2A');
  });

  it('caches and deduplicates requests in GuestCatalogStoreService and handles interactive stepper/calendar', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const store = TestBed.inject(GuestCatalogStoreService);

    let count = 0;
    store.getPropertiesCached().subscribe(() => (count += 1));
    store.getPropertiesCached().subscribe(() => (count += 1));
    const reqs = httpMock.match(`${API_BASE_URL}/api/v1/properties`);
    expect(reqs.length).toBe(1);
    reqs[0].flush({ content: [], totalElements: 0, totalPages: 0, size: 20, number: 0 });
    expect(count).toBe(2);

    const stepperFixture = TestBed.createComponent(GuestNumberStepperComponent);
    stepperFixture.componentRef.setInput('min', 1);
    stepperFixture.componentRef.setInput('max', 5);
    stepperFixture.componentRef.setInput('inputTestId', 'step-test');
    stepperFixture.componentInstance.value.set(2);
    stepperFixture.detectChanges();
    const el = stepperFixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="step-test-inc"]') as HTMLButtonElement).click();
    expect(stepperFixture.componentInstance.value()).toBe(3);
    (el.querySelector('[data-testid="step-test-dec"]') as HTMLButtonElement).click();
    expect(stepperFixture.componentInstance.value()).toBe(2);

    const calFixture = TestBed.createComponent(GuestAvailabilityCalendarComponent);
    const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
    const dayAfter = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
    const threeDays = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
    calFixture.componentInstance.open.set(true);
    calFixture.componentRef.setInput('availabilityDays', [
      { date: tomorrow, available: true, nightlyPrice: 18000, minNights: 1, rateSource: 'WEEKDAY' },
      { date: dayAfter, available: true, nightlyPrice: 18000, minNights: 1, rateSource: 'WEEKDAY' },
      { date: threeDays, available: false, nightlyPrice: 18000, minNights: 1, rateSource: 'WEEKDAY' },
    ]);
    calFixture.detectChanges();
    await calFixture.whenStable();
    const calEl = calFixture.nativeElement as HTMLElement;
    expect(calEl.querySelector('[data-testid="availability-calendar-modal"]')).toBeTruthy();

    // Pick check-in (tomorrow) -> turnover checkout (threeDays even if occupied for incoming stay)
    (calEl.querySelector(`[data-testid="cal-day-${tomorrow}"]`) as HTMLButtonElement).click();
    calFixture.detectChanges();
    expect(calFixture.componentInstance.pickingMode()).toBe('checkout');
    const checkoutBtn = calEl.querySelector(`[data-testid="cal-day-${threeDays}"]`) as HTMLButtonElement;
    expect(checkoutBtn.disabled).toBe(false);
    checkoutBtn.click();
    calFixture.detectChanges();
    expect(calFixture.componentInstance.checkIn()).toBe(tomorrow);
    expect(calFixture.componentInstance.checkOut()).toBe(threeDays);
    expect(calFixture.componentInstance.open()).toBe(false);

    // Reopen and verify Clear Dates resets selection cleanly
    calFixture.componentInstance.open.set(true);
    calFixture.detectChanges();
    await calFixture.whenStable();
    (calEl.querySelector('[data-testid="calendar-clear-btn"]') as HTMLButtonElement).click();
    calFixture.detectChanges();
    expect(calFixture.componentInstance.checkIn()).toBe('');
    expect(calFixture.componentInstance.checkOut()).toBe('');
    httpMock.verify();
  });

  it('renders StaysMapComponent pins, emits visible geo bounds, and renders ShortlistPageComponent + Completed Review', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const mapFixture = TestBed.createComponent(StaysMapComponent);
    mapFixture.componentRef.setInput('properties', [
      {
        id: 'p-muk',
        name: 'Nanda Skyglass Chalet',
        slug: 'nanda-skyglass-mukteshwar',
        city: 'Mukteshwar',
        state: 'Uttarakhand',
        address: 'Sitla',
        latitude: 29.47,
        longitude: 79.64,
        securityDepositDefault: 14000,
        amenities: ['Snow View'],
        policies: { altitudeFt: 7200 },
        heroImageUrl: null,
        bedroomCount: 3,
        maxGuests: 9,
        startingNightlyPrice: 22000,
        stayTotal: null,
        nights: null,
        availableUnitCount: 3,
      },
    ]);
    let emittedBounds: unknown = null;
    mapFixture.componentInstance.boundsSearched.subscribe((b) => (emittedBounds = b));
    mapFixture.detectChanges();
    await mapFixture.whenStable();

    const mapEl = mapFixture.nativeElement as HTMLElement;
    expect(mapEl.querySelector('[data-testid="map-pin-nanda-skyglass-mukteshwar"]')?.textContent).toContain('₹22k');
    (mapEl.querySelector('[data-testid="map-search-area-btn"]') as HTMLButtonElement).click();
    expect(emittedBounds).toBeTruthy();

    const shortlistFixture = TestBed.createComponent(ShortlistPageComponent);
    shortlistFixture.componentRef.setInput('token', 'ABC123XYZ');
    shortlistFixture.detectChanges();
    httpMock.expectOne(`${API_BASE_URL}/api/v1/shortlists/ABC123XYZ`).flush({
      shareToken: 'ABC123XYZ',
      title: 'Kumaon Family Plan',
      checkIn: null,
      checkOut: null,
      adults: 4,
      children: 0,
      properties: [
        {
          id: 'p-muk',
          name: 'Nanda Skyglass Chalet',
          slug: 'nanda-skyglass-mukteshwar',
          city: 'Mukteshwar',
          state: 'Uttarakhand',
          address: 'Sitla',
          latitude: 29.47,
          longitude: 79.64,
          securityDepositDefault: 14000,
          amenities: [],
          policies: {},
          heroImageUrl: null,
          bedroomCount: 3,
          maxGuests: 9,
          startingNightlyPrice: 22000,
          stayTotal: null,
          nights: null,
          availableUnitCount: 3,
          averageRating: 4.9,
          reviewCount: 2,
        },
      ],
      votes: { 'p-muk': 1 },
      createdAt: new Date().toISOString(),
    });
    shortlistFixture.detectChanges();
    await shortlistFixture.whenStable();

    const sEl = shortlistFixture.nativeElement as HTMLElement;
    (sEl.querySelector('[data-testid="shortlist-vote-btn-nanda-skyglass-mukteshwar"]') as HTMLButtonElement).click();
    const voteReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/shortlists/ABC123XYZ/vote`);
    voteReq.flush({
      shareToken: 'ABC123XYZ',
      title: 'Kumaon Family Plan',
      checkIn: null,
      checkOut: null,
      adults: 4,
      children: 0,
      properties: [],
      votes: { 'p-muk': 2 },
      createdAt: new Date().toISOString(),
    });

    const statusFixture = TestBed.createComponent(BookingStatusPageComponent);
    statusFixture.componentRef.setInput('code', 'HS-COMP1');
    statusFixture.detectChanges();
    httpMock.expectOne(`${API_BASE_URL}/api/v1/bookings/HS-COMP1/status`).flush({
      bookingCode: 'HS-COMP1',
      status: 'COMPLETED',
      source: 'DIRECT',
      propertyId: 'p-1',
      unitId: 'u-1',
      checkIn: '2026-10-10',
      checkOut: '2026-10-12',
      adults: 2,
      children: 0,
      totalPayable: 16200,
      securityDeposit: 5000,
      razorpayOrderId: 'order_1',
      expiresAt: null,
      invoiceNumber: null,
    });
    httpMock.match((r) => r.url.includes('/api/v1/bookings/HS-COMP1') || r.url.includes('/api/v1/properties')).forEach((r) =>
      r.flush(r.request.url.endsWith('/kyc') ? [] : { propertySlug: 'nanda-skyglass-mukteshwar' }),
    );
    statusFixture.detectChanges();
    await statusFixture.whenStable();

    statusFixture.componentInstance.reviewComment = 'Warm Pahadi hospitality and crisp views.';
    statusFixture.componentInstance.submitStayReview();
    const revReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/bookings/HS-COMP1/review`);
    revReq.flush({
      id: 'rev-1',
      guestDisplayName: 'Rohan S.',
      overallRating: 5,
      caretakerScore: 5,
      cleanlinessScore: 5,
      connectivityScore: 5,
      warmthScore: 5,
      comment: 'Warm Pahadi hospitality and crisp views.',
      stayMonth: 'October 2026',
      verifiedStay: true,
      createdAt: new Date().toISOString(),
    });
    statusFixture.detectChanges();
    expect((statusFixture.nativeElement as HTMLElement).querySelector('[data-testid="review-submitted-banner"]')).toBeTruthy();
    httpMock.verify();
  });

  it('does not re-fetch BookingStatusPageComponent on logout accessToken clear and cancels polling on destroy (ISS-089)', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const auth = TestBed.inject(AuthStateService);
    auth.setSession({
      accessToken: 'guest-jwt-1',
      user: { id: 'g-1', fullName: 'Aarav', email: null, phone: '+919876543210', role: 'GUEST' },
    });

    const fixture = TestBed.createComponent(BookingStatusPageComponent);
    fixture.componentRef.setInput('code', 'HS-LOGOUT1');
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/bookings/HS-LOGOUT1/status`).flush({
      bookingCode: 'HS-LOGOUT1',
      status: 'CONFIRMED',
      source: 'DIRECT',
      propertyId: 'p-1',
      unitId: 'u-1',
      checkIn: '2026-10-10',
      checkOut: '2026-10-12',
      adults: 2,
      children: 0,
      totalPayable: 16200,
      securityDeposit: 5000,
      razorpayOrderId: 'order_1',
      expiresAt: null,
      invoiceNumber: 'INV-1',
    });
    httpMock
      .match((r) => r.url.includes('/api/v1/bookings/HS-LOGOUT1') || r.url.includes('/api/v1/properties'))
      .forEach((r) => r.flush(r.request.url.endsWith('/kyc') ? [] : { propertySlug: 's-1' }));
    await fixture.whenStable();

    // Clearing auth session (simulating logout before component teardown completes) must not re-fire status effect
    auth.clearSession();
    fixture.detectChanges();
    await fixture.whenStable();
    httpMock.expectNone(`${API_BASE_URL}/api/v1/bookings/HS-LOGOUT1/status`);

    fixture.destroy();
    httpMock.verify();
  });

  it('uses custom LuxurySelect, LuxuryStarRating, LuxuryFileDropzone, and custom checkboxes without native select/date inputs', async () => {
    const httpMock = TestBed.inject(HttpTestingController);

    const staysFixture = TestBed.createComponent(StaysPageComponent);
    staysFixture.componentRef.setInput('city', 'mukteshwar');
    staysFixture.detectChanges();
    httpMock.expectOne((r) => r.url === `${API_BASE_URL}/api/v1/properties`).flush({
      content: [],
      totalElements: 0,
      totalPages: 0,
      size: 20,
      number: 0,
    });
    await staysFixture.whenStable();
    staysFixture.detectChanges();
    const staysEl = staysFixture.nativeElement as HTMLElement;
    expect(staysEl.querySelector('select')).toBeNull();
    expect(staysEl.querySelector('input[type="date"]')).toBeNull();
    expect(staysEl.querySelector('[data-testid="stays-sort-select"]')).toBeTruthy();
    (staysEl.querySelector('[data-testid="stays-sort-select"]') as HTMLButtonElement).click();
    staysFixture.detectChanges();
    expect(staysEl.querySelector('[data-testid="stays-sort-select-listbox"]')).toBeTruthy();

    const kycFixture = TestBed.createComponent(BookingStatusPageComponent);
    kycFixture.componentRef.setInput('code', 'HS-UI-CONF');
    kycFixture.detectChanges();
    httpMock.expectOne(`${API_BASE_URL}/api/v1/bookings/HS-UI-CONF/status`).flush({
      bookingCode: 'HS-UI-CONF',
      status: 'CONFIRMED',
      source: 'DIRECT',
      propertyId: 'p-1',
      unitId: 'u-1',
      checkIn: '2026-10-10',
      checkOut: '2026-10-12',
      adults: 2,
      children: 0,
      totalPayable: 16200,
      securityDeposit: 5000,
      razorpayOrderId: 'order_1',
      expiresAt: null,
      invoiceNumber: 'INV-1',
    });
    httpMock
      .match((r) => r.url.includes('/api/v1/bookings/HS-UI-CONF') || r.url.includes('/api/v1/properties'))
      .forEach((r) => r.flush(r.request.url.endsWith('/kyc') ? [] : { propertySlug: 's-1' }));
    kycFixture.detectChanges();
    await kycFixture.whenStable();
    const kycEl = kycFixture.nativeElement as HTMLElement;
    expect(kycEl.querySelector('select')).toBeNull();
    expect(kycEl.querySelector('[data-testid="kyc-id-type-select"]')).toBeTruthy();

    const statusFixture = TestBed.createComponent(BookingStatusPageComponent);
    statusFixture.componentRef.setInput('code', 'HS-UI-1');
    statusFixture.detectChanges();
    httpMock.expectOne(`${API_BASE_URL}/api/v1/bookings/HS-UI-1/status`).flush({
      bookingCode: 'HS-UI-1',
      status: 'COMPLETED',
      source: 'DIRECT',
      propertyId: 'p-1',
      unitId: 'u-1',
      checkIn: '2026-10-10',
      checkOut: '2026-10-12',
      adults: 2,
      children: 0,
      totalPayable: 16200,
      securityDeposit: 5000,
      razorpayOrderId: 'order_1',
      expiresAt: null,
      invoiceNumber: null,
    });
    httpMock
      .match((r) => r.url.includes('/api/v1/bookings/HS-UI-1') || r.url.includes('/api/v1/properties'))
      .forEach((r) => r.flush(r.request.url.endsWith('/kyc') ? [] : { propertySlug: 's-1' }));
    statusFixture.detectChanges();
    await statusFixture.whenStable();

    const statusEl = statusFixture.nativeElement as HTMLElement;
    expect(statusEl.querySelector('select')).toBeNull();
    const star4 = statusEl.querySelector('[data-testid="review-overall-4"]') as HTMLButtonElement;
    expect(star4).toBeTruthy();
    star4.click();
    statusFixture.detectChanges();
    expect(statusFixture.componentInstance.reviewOverall).toBe(4);
    httpMock.verify();
  });

  it('switches VillaDetail and Checkout cleanly to WhatsApp-only mode when onlinePaymentsEnabled is false', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const cfg = TestBed.inject(StorefrontConfigService);
    cfg.applyConfig({ onlinePaymentsEnabled: false, conciergeWhatsappNumber: '919988776655' });

    const pdpFixture = TestBed.createComponent(VillaDetailPageComponent);
    pdpFixture.componentRef.setInput('slug', 'nanda-skyglass-mukteshwar');
    pdpFixture.detectChanges();

    httpMock.expectOne((r) => r.url.endsWith('/api/v1/properties/nanda-skyglass-mukteshwar')).flush({
      property: {
        id: 'p-wa',
        name: 'Nanda Skyglass Chalet',
        slug: 'nanda-skyglass-mukteshwar',
        city: 'Mukteshwar',
        state: 'Uttarakhand',
        address: 'Sitla',
        latitude: 29.47,
        longitude: 79.64,
        securityDepositDefault: 12000,
        amenities: ['Snow View'],
        policies: { altitudeFt: 7200 },
        heroImageUrl: null,
        bedroomCount: 3,
        maxGuests: 8,
        startingNightlyPrice: 20000,
        stayTotal: 40000,
        nights: 2,
        availableUnitCount: 3,
        averageRating: 4.9,
        reviewCount: 1,
      },
      units: [
        {
          id: 'u-wa',
          propertyId: 'p-wa',
          parentUnitId: null,
          name: 'Entire Chalet',
          unitType: 'ENTIRE_VILLA',
          baseGuests: 6,
          maxGuests: 8,
          weekdayPrice: 20000,
          weekendPrice: 22000,
          extraGuestPrice: 1500,
          active: true,
        },
      ],
      mealPlans: [],
      media: [],
      availableUnitIds: ['u-wa'],
    });
    httpMock.match((r) => r.url.includes('/availability-calendar') || r.url.includes('/reviews')).forEach((r) =>
      r.flush(r.request.url.includes('/reviews') ? { summary: null, reviews: [] } : { days: [] }),
    );
    httpMock.expectOne((r) => r.url.endsWith('/api/v1/bookings/quote')).flush({
      unitId: 'u-wa',
      checkIn: '2028-05-01',
      checkOut: '2028-05-03',
      nights: 2,
      baseTariff: 40000,
      extraGuestTotal: 0,
      mealTotal: 0,
      discountAmount: 0,
      appliedCouponCode: null,
      cgstAmount: 2400,
      sgstAmount: 2400,
      igstAmount: 0,
      gstAmount: 4800,
      securityDeposit: 12000,
      totalPayable: 56800,
      unitAvailable: true,
      available: true,
      gstSlabPercentage: 12,
    });

    await pdpFixture.whenStable();
    pdpFixture.detectChanges();

    const pdpEl = pdpFixture.nativeElement as HTMLElement;
    expect(pdpEl.querySelector('[data-testid="proceed-to-pay-btn"]')).toBeNull();
    const waCta = pdpEl.querySelector('[data-testid="whatsapp-concierge-btn"]') as HTMLAnchorElement;
    expect(waCta).toBeTruthy();
    expect(waCta.textContent?.trim()).toBe('Book via WhatsApp Concierge');
    expect(waCta.href).toContain('https://wa.me/919988776655');

    const checkoutFixture = TestBed.createComponent(CheckoutPageComponent);
    checkoutFixture.componentRef.setInput('holdId', 'new');
    checkoutFixture.detectChanges();
    await checkoutFixture.whenStable();
    checkoutFixture.detectChanges();

    const checkoutEl = checkoutFixture.nativeElement as HTMLElement;
    expect(checkoutEl.querySelector('[data-testid="checkout-whatsapp-only-notice"]')).toBeTruthy();
    expect(checkoutEl.querySelector('[data-testid="proceed-to-pay-btn"]')).toBeNull();
    httpMock.verify();
  });
});
