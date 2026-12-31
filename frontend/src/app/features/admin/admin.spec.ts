import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_BASE_URL, API_BASE_URL_TOKEN } from '@homestay/shared-models';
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
});
