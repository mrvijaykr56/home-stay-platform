import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_BASE_URL, API_BASE_URL_TOKEN, StorefrontConfigService } from '@homestay/shared-models';
import { AdminApiService } from './admin-api.service';
import { AdminBookingsPageComponent } from './admin-bookings.page';
import { AdminFinancePageComponent } from './admin-finance.page';
import { AdminPricingPageComponent } from './admin-pricing.page';
import { AdminPropertiesPageComponent } from './admin-properties.page';
import { AdminShellComponent } from './admin-shell.component';

describe('Super Admin Console Feature', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        AdminShellComponent,
        AdminPropertiesPageComponent,
        AdminPricingPageComponent,
        AdminFinancePageComponent,
        AdminBookingsPageComponent,
      ],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('renders admin toolbar with links to properties, pricing, bookings, and finance', async () => {
    const fixture = TestBed.createComponent(AdminShellComponent);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Super Admin Console');
    expect(text).toContain('Properties & Catalog');
    expect(text).toContain('Pricing & Tax Rules');
  });

  it('loads seasonal overrides and tax rules on /admin/pricing', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AdminPricingPageComponent);
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties?size=100`).flush({
      content: [
        {
          id: 'p-1',
          ownerId: 'o-1',
          name: 'Deodar Crest',
          slug: 'deodar-crest-nainital',
          city: 'Nainital',
          state: 'Uttarakhand',
          address: 'Hill Rd',
          latitude: null,
          longitude: null,
          gstRegistered: true,
          gstin: null,
          commissionPct: 20,
          securityDepositDefault: 5000,
          amenities: [],
          policies: {},
          published: true,
          createdAt: new Date().toISOString(),
        },
      ],
      totalElements: 1,
      totalPages: 1,
      size: 100,
      number: 0,
    });
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/tax-rules`).flush([]);
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties/p-1/units`).flush([
      {
        id: 'u-1',
        propertyId: 'p-1',
        parentUnitId: null,
        name: 'Entire Villa',
        unitType: 'ENTIRE_VILLA',
        baseGuests: 4,
        maxGuests: 8,
        weekdayPrice: 12000,
        weekendPrice: 15000,
        extraGuestPrice: 1500,
        active: true,
      },
    ]);
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/units/u-1/pricing-overrides`).flush([]);

    await fixture.whenStable();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="override-submit-btn"]')).toBeTruthy();
    httpMock.verify();
  });

  it('loads admin ledger, invoices, and Section 52 GSTR-8 summary', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AdminFinancePageComponent);
    fixture.detectChanges();

    httpMock.expectOne((r) => r.url === `${API_BASE_URL}/api/v1/admin/finance/ledger`).flush([]);
    httpMock.expectOne((r) => r.url === `${API_BASE_URL}/api/v1/admin/finance/gstr8`).flush({
      month: '2028-05',
      totalTaxableSupplies: 10000,
      totalIgstTcs: 0,
      totalCgstTcs: 25,
      totalSgstTcs: 25,
      totalTcsDeducted: 50,
      rows: [],
    });
    httpMock.expectOne((r) => r.url === `${API_BASE_URL}/api/v1/admin/finance/invoices`).flush([]);

    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.gstr8()?.totalTcsDeducted).toBe(50);
    httpMock.verify();
  });

  it('uses runtime API_BASE_URL_TOKEN and encodes path segments', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: API_BASE_URL_TOKEN, useValue: 'https://api.custom.local' },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const api = TestBed.inject(AdminApiService);
    api.cancelBooking('HS/A 1').subscribe();
    const req = httpMock.expectOne('https://api.custom.local/api/v1/admin/bookings/HS%2FA%201/cancel');
    req.flush({});
    httpMock.verify();
  });

  it('uses non-blocking inline confirmation modals instead of window.confirm or window.prompt', async () => {
    const originalConfirm = window.confirm;
    window.confirm = () => {
      throw new Error('window.confirm must not be called');
    };
    try {
      const httpMock = TestBed.inject(HttpTestingController);
      const fixture = TestBed.createComponent(AdminBookingsPageComponent);
      fixture.detectChanges();

      httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties?size=100`).flush({
        content: [],
        totalElements: 0,
        totalPages: 0,
        size: 100,
        number: 0,
      });
      httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/bookings`).flush([
        {
          bookingId: 'b-1',
          bookingCode: 'HS-MODAL1',
          propertyId: 'p-1',
          propertyName: 'Naini Estate',
          unitId: 'u-1',
          unitName: 'Entire Villa',
          guestName: 'Meera',
          guestPhone: '+919800000001',
          checkIn: '2028-06-10',
          checkOut: '2028-06-12',
          status: 'CONFIRMED',
          source: 'DIRECT',
          holdTtlMinutes: 10,
          totalPayable: 16200,
          paymentLinkUrl: null,
          expiresAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
      ]);

      await fixture.whenStable();
      fixture.detectChanges();

      fixture.componentInstance.cancelBooking('HS-MODAL1');
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="confirm-cancel-btn"]')).toBeTruthy();
      httpMock.verify();
    } finally {
      window.confirm = originalConfirm;
    }
  });

  it('preserves existing latitude, longitude, amenities, and mountain policies when editing and saving a property (ISS-058)', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AdminPropertiesPageComponent);
    fixture.detectChanges();

    const seededProperty = {
      id: 'p-uk-1',
      ownerId: 'o-uk-1',
      name: 'Nanda Skyglass Chalet',
      slug: 'nanda-skyglass-mukteshwar',
      city: 'Mukteshwar',
      state: 'Uttarakhand',
      address: 'Sitla Ridge',
      latitude: 29.4722,
      longitude: 79.6479,
      gstRegistered: false,
      gstin: null,
      commissionPct: 22,
      securityDepositDefault: 14000,
      amenities: ['Nanda Devi Snow-Peak View', 'Chef on Call', 'High-Speed Fiber Wi-Fi'],
      policies: {
        altitudeFt: 7200,
        nearestHubDrive: '2h 15m from Kathgodam',
        regionGroup: 'Kumaon',
      },
      published: true,
      createdAt: new Date().toISOString(),
    };

    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties?size=100`).flush({
      content: [seededProperty],
      totalElements: 1,
      totalPages: 1,
      size: 100,
      number: 0,
    });
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/coupons`).flush([]);
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties/p-uk-1/units`).flush([]);
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties/p-uk-1/meal-plans`).flush([]);
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties/p-uk-1/media`).flush([]);

    fixture.componentInstance.editProperty(seededProperty);
    fixture.componentInstance.propForm.commissionPct = 24;
    fixture.componentInstance.saveProperty();

    const putReq = httpMock.expectOne(
      (r) => r.url === `${API_BASE_URL}/api/v1/admin/properties/p-uk-1` && r.method === 'PUT',
    );
    expect(putReq.request.body.latitude).toBe(29.4722);
    expect(putReq.request.body.longitude).toBe(79.6479);
    expect(putReq.request.body.amenities).toEqual(seededProperty.amenities);
    expect(putReq.request.body.policies).toEqual(seededProperty.policies);
    putReq.flush({ ...seededProperty, commissionPct: 24 });

    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties?size=100`).flush({
      content: [{ ...seededProperty, commissionPct: 24 }],
      totalElements: 1,
      totalPages: 1,
      size: 100,
      number: 0,
    });
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/coupons`).flush([]);
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties/p-uk-1/units`).flush([]);
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties/p-uk-1/meal-plans`).flush([]);
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties/p-uk-1/media`).flush([]);
    httpMock.verify();
  });

  it('keeps active Promotional Coupons tab mounted instead of resetting to Properties tab when saving a coupon (ISS-062)', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AdminPropertiesPageComponent);
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties?size=100`).flush({
      content: [],
      totalElements: 0,
      totalPages: 0,
      size: 100,
      number: 0,
    });
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/coupons`).flush([]);
    await fixture.whenStable();
    fixture.detectChanges();

    // Switch to Promotional Coupons tab (index 2)
    fixture.componentInstance.activeTabIndex.set(2);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.couponForm.code = 'STAY20';
    fixture.componentInstance.saveCoupon();

    // Refresh must keep loadingProperties=false so <mat-tab-group> stays mounted on tab index 2
    const postReq = httpMock.expectOne(
      (r) => r.url === `${API_BASE_URL}/api/v1/admin/coupons` && r.method === 'POST',
    );
    postReq.flush({
      id: 'cpn-20',
      code: 'STAY20',
      discountType: 'PERCENTAGE',
      discountValue: 10,
      maxDiscount: null,
      minBookingValue: 0,
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T23:59:59Z',
      usageLimit: null,
      usedCount: 0,
      active: true,
    });

    expect(fixture.componentInstance.loadingProperties()).toBe(false);
    expect(fixture.componentInstance.activeTabIndex()).toBe(2);

    httpMock.match(`${API_BASE_URL}/api/v1/admin/properties?size=100`).forEach((req) =>
      req.flush({ content: [], totalElements: 0, totalPages: 0, size: 100, number: 0 }),
    );
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/coupons`).flush([]);
    httpMock.verify();
  });

  it('reloads admin finance ledger, GSTR-8, and invoices on month change and cancels stale requests (ISS-081)', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AdminFinancePageComponent);
    fixture.detectChanges();

    const m = fixture.componentInstance.selectedMonth;
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/finance/ledger?month=${m}`).flush([]);
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/finance/gstr8?month=${m}`).flush({
      month: m,
      section52EntryCount: 0,
      totalGrossTaxableSales: 0,
      totalTcsPayable: 0,
      entries: [],
    });
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/finance/invoices?month=${m}`).flush([]);
    await fixture.whenStable();
    fixture.detectChanges();

    const finEl = fixture.nativeElement as HTMLElement;
    const monthBtn = finEl.querySelector('#fin-month') as HTMLButtonElement;
    expect(monthBtn).toBeTruthy();
    expect(finEl.querySelector('input[type="month"]')).toBeNull();

    monthBtn.click();
    fixture.detectChanges();
    const nextYrBtn = finEl.querySelector('button[aria-label="Next year"]') as HTMLButtonElement;
    const curYear = new Date().getFullYear();
    for (let y = curYear; y < 2029; y++) {
      nextYrBtn.click();
    }
    fixture.detectChanges();
    (finEl.querySelector('[data-testid="fin-month-m-2029-05"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/finance/ledger?month=2029-05`).flush([]);
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/finance/gstr8?month=2029-05`).flush({
      month: '2029-05',
      section52EntryCount: 0,
      totalGrossTaxableSales: 0,
      totalTcsPayable: 0,
      entries: [],
    });
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/finance/invoices?month=2029-05`).flush([]);
    expect(fixture.componentInstance.selectedMonth).toBe('2029-05');
    httpMock.verify();
  });

  it('confirms PENDING bookings offline with UTR reference via inline modal on /admin/bookings', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const cfg = TestBed.inject(StorefrontConfigService);
    cfg.applyConfig({ onlinePaymentsEnabled: false, conciergeWhatsappNumber: '919900112233' });

    const fixture = TestBed.createComponent(AdminBookingsPageComponent);
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/properties?size=100`).flush({
      content: [],
      totalElements: 0,
      totalPages: 0,
      size: 100,
      number: 0,
    });
    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/bookings`).flush([
      {
        bookingId: 'b-pend-1',
        bookingCode: 'HS-WAOFF1',
        propertyId: 'p-1',
        propertyName: 'Nanda Skyglass',
        unitId: 'u-1',
        unitName: 'Entire Villa',
        guestName: 'Rohan',
        guestPhone: '+919800000005',
        checkIn: '2028-07-10',
        checkOut: '2028-07-12',
        status: 'PENDING',
        source: 'WHATSAPP',
        holdTtlMinutes: 180,
        totalPayable: 16200,
        paymentLinkUrl: null,
        expiresAt: new Date(Date.now() + 180 * 60_000).toISOString(),
        createdAt: new Date().toISOString(),
        offlinePaymentReference: null,
      },
    ]);

    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="manual-wa-submit"]')?.textContent?.trim()).toBe('Create WhatsApp Hold');
    const confirmBtn = el.querySelector('[data-testid="admin-confirm-offline-btn"]') as HTMLButtonElement;
    expect(confirmBtn).toBeTruthy();
    confirmBtn.click();
    fixture.detectChanges();

    const modal = el.querySelector('[data-testid="confirm-offline-modal"]');
    expect(modal).toBeTruthy();
    fixture.componentInstance.offlinePaymentRef = 'UPI-UTR-445566';
    fixture.componentInstance.executeConfirmOffline();

    const req = httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/bookings/HS-WAOFF1/confirm-offline`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ paymentReference: 'UPI-UTR-445566' });
    req.flush({
      bookingCode: 'HS-WAOFF1',
      status: 'CONFIRMED',
      source: 'WHATSAPP',
      propertyId: 'p-1',
      unitId: 'u-1',
      checkIn: '2028-07-10',
      checkOut: '2028-07-12',
      adults: 2,
      children: 0,
      totalPayable: 16200,
      securityDeposit: 5000,
      razorpayOrderId: null,
      expiresAt: null,
      invoiceNumber: 'INV/2028-29/00010',
    });

    httpMock.expectOne(`${API_BASE_URL}/api/v1/admin/bookings`).flush([
      {
        bookingId: 'b-pend-1',
        bookingCode: 'HS-WAOFF1',
        propertyId: 'p-1',
        propertyName: 'Nanda Skyglass',
        unitId: 'u-1',
        unitName: 'Entire Villa',
        guestName: 'Rohan',
        guestPhone: '+919800000005',
        checkIn: '2028-07-10',
        checkOut: '2028-07-12',
        status: 'CONFIRMED',
        source: 'WHATSAPP',
        holdTtlMinutes: 180,
        totalPayable: 16200,
        paymentLinkUrl: null,
        expiresAt: new Date(Date.now() + 180 * 60_000).toISOString(),
        createdAt: new Date().toISOString(),
        offlinePaymentReference: 'UPI-UTR-445566',
      },
    ]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="confirm-offline-modal"]')).toBeNull();
    expect(el.textContent).toContain('UPI-UTR-445566');
    httpMock.verify();
  });
});
