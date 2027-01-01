import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_BASE_URL, API_BASE_URL_TOKEN } from '@homestay/shared-models';
import { OwnerApiService } from './owner-api.service';
import { OwnerCalendarPageComponent } from './owner-calendar.page';
import { OwnerPayoutsPageComponent } from './owner-payouts.page';
import { OwnerShellComponent } from './owner-shell.component';

describe('Owner Portal Feature', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OwnerShellComponent, OwnerCalendarPageComponent, OwnerPayoutsPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('renders homeowner portal toolbar with /owner navigation links', async () => {
    const fixture = TestBed.createComponent(OwnerShellComponent);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Homeowner Portal');
    expect(text).toContain('Calendar & Blocks');
    expect(text).toContain('Payout Statements');
  });

  it('submits owner personal stay block via POST /api/v1/owner/blocks', () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OwnerCalendarPageComponent);
    fixture.detectChanges();

    const dashReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/dashboard`);
    dashReq.flush({
      ownerName: 'Owner Alpha',
      propertyCount: 1,
      occupancyPct: 50,
      mtdNetPayout: 10000,
      ytdNetPayout: 20000,
      properties: [
        {
          id: 'p-1',
          name: 'Villa Alpha',
          slug: 'villa-alpha',
          city: 'Lonavala',
          gstRegistered: true,
          published: true,
          roomCount: 2,
        },
      ],
      upcomingCheckIns: [],
    });

    const calReq = httpMock.expectOne((r) => r.url === `${API_BASE_URL}/api/v1/owner/calendar`);
    calReq.flush({
      propertyId: 'p-1',
      propertyName: 'Villa Alpha',
      month: '2028-05',
      units: [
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
      ],
      blocks: [],
      bookings: [],
    });
    fixture.detectChanges();

    fixture.componentInstance.blockForm = {
      unitId: 'u-1',
      startDate: '2028-05-20',
      endDate: '2028-05-22',
      reason: 'Personal holiday',
    };
    fixture.componentInstance.submitBlock();

    const blockReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/blocks`);
    expect(blockReq.request.method).toBe('POST');
    expect(blockReq.request.body).toEqual({
      unitId: 'u-1',
      startDate: '2028-05-20',
      endDate: '2028-05-22',
      reason: 'Personal holiday',
    });
    blockReq.flush([]);
    httpMock.expectOne((r) => r.url === `${API_BASE_URL}/api/v1/owner/calendar`).flush({
      propertyId: 'p-1',
      propertyName: 'Villa Alpha',
      month: '2028-05',
      units: [],
      blocks: [],
      bookings: [],
    });
    httpMock.verify();
  });

  it('uses runtime API_BASE_URL_TOKEN and encodes deleteBlock IDs', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: API_BASE_URL_TOKEN, useValue: 'https://owner-api.custom.local' },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const api = TestBed.inject(OwnerApiService);
    api.deleteBlock('blk/1').subscribe();
    const req = httpMock.expectOne('https://owner-api.custom.local/api/v1/owner/blocks/blk%2F1');
    req.flush(null);
    httpMock.verify();
  });

  it('renders INR and PDF export on Owner Payouts', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OwnerPayoutsPageComponent);
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/payouts`).flush({
      ownerId: 'o-1',
      month: 'ALL',
      totalGrossTariff: 20000,
      totalMealRevenue: 4500,
      totalCommission: 4000,
      totalGstOnCommission: 720,
      totalTcsDeducted: 122.5,
      totalNetPayout: 19657.5,
      settledPayout: 0,
      pendingPayout: 19657.5,
      entries: [],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="owner-payout-pdf-btn"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="owner-net-total"]')?.textContent).toContain('₹19,657.50');
    httpMock.verify();
  });

  it('switches selectedMonth to newly blocked future month so the created block displays immediately', () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OwnerCalendarPageComponent);
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/dashboard`).flush({
      ownerName: 'Owner',
      propertyCount: 1,
      occupancyPct: 0,
      mtdNetPayout: 0,
      ytdNetPayout: 0,
      properties: [
        {
          id: 'p-1',
          name: 'Villa',
          slug: 'villa',
          city: 'Nainital',
          gstRegistered: true,
          published: true,
          roomCount: 1,
        },
      ],
      upcomingCheckIns: [],
    });
    httpMock
      .expectOne(`${API_BASE_URL}/api/v1/owner/calendar?propertyId=p-1&month=${fixture.componentInstance.selectedMonth}`)
      .flush({
        propertyId: 'p-1',
        propertyName: 'Villa',
        month: fixture.componentInstance.selectedMonth,
        units: [{ id: 'u-1', name: 'Suite 1', unitType: 'ROOM', active: true }],
        blocks: [],
      });

    fixture.componentInstance.blockForm = {
      unitId: 'u-1',
      startDate: '2028-03-10',
      endDate: '2028-03-12',
      reason: 'Family trip',
    };
    fixture.componentInstance.submitBlock();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/blocks`).flush({});
    httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/calendar?propertyId=p-1&month=2028-03`).flush({
      propertyId: 'p-1',
      propertyName: 'Villa',
      month: '2028-03',
      units: [{ id: 'u-1', name: 'Suite 1', unitType: 'ROOM', active: true }],
      blocks: [
        {
          id: 'b-1',
          unitId: 'u-1',
          unitName: 'Suite 1',
          startDate: '2028-03-10',
          endDate: '2028-03-12',
          blockType: 'OWNER_BLOCK',
          reason: 'Family trip',
          bookingCode: null,
        },
      ],
    });
    expect(fixture.componentInstance.selectedMonth).toBe('2028-03');
    httpMock.verify();
  });

  it('makes overflow-x-auto payout ledger card keyboard focusable with role=region (ISS-066)', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OwnerPayoutsPageComponent);
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url.startsWith(`${API_BASE_URL}/api/v1/owner/payouts`))
      .flush({
        month: '2026-12',
        totalGrossTariff: 10000,
        totalMealRevenue: 0,
        totalCommission: 2200,
        totalGstOnCommission: 396,
        totalTcsDeducted: 0,
        totalNetPayout: 7404,
        settledPayout: 0,
        pendingPayout: 7404,
        entries: [],
      });
    await fixture.whenStable();
    fixture.detectChanges();

    const scrollRegion = (fixture.nativeElement as HTMLElement).querySelector('.overflow-x-auto');
    expect(scrollRegion).toBeTruthy();
    expect(scrollRegion?.getAttribute('tabindex')).toBe('0');
    expect(scrollRegion?.getAttribute('role')).toBe('region');
    httpMock.verify();
  });

  it('reloads calendar on native change event and cancels stale in-flight requests via switchMap (ISS-081)', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OwnerCalendarPageComponent);
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/dashboard`).flush({
      ownerName: 'Owner',
      propertyCount: 1,
      occupancyPct: 0,
      mtdNetPayout: 0,
      ytdNetPayout: 0,
      properties: [
        { id: 'p-1', name: 'Villa', slug: 'villa', city: 'Mukteshwar', gstRegistered: true, published: true, roomCount: 1 },
      ],
      upcomingCheckIns: [],
    });
    const initMonth = fixture.componentInstance.selectedMonth;
    httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/calendar?propertyId=p-1&month=${initMonth}`).flush({
      propertyId: 'p-1',
      propertyName: 'Villa',
      month: initMonth,
      units: [{ id: 'u-1', name: 'Suite 1', unitType: 'ROOM', active: true }],
      blocks: [],
      bookings: [],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    const calEl = fixture.nativeElement as HTMLElement;
    const calMonthBtn = calEl.querySelector('#cal-month-input') as HTMLButtonElement;
    expect(calMonthBtn).toBeTruthy();
    expect(calEl.querySelector('select')).toBeNull();
    expect(calEl.querySelector('input[type="month"]')).toBeNull();
    expect(calEl.querySelector('input[type="date"]')).toBeNull();

    fixture.componentInstance.onMonthChange('2029-04');
    const reqApr = httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/calendar?propertyId=p-1&month=2029-04`);

    fixture.componentInstance.onMonthChange('2029-05');
    expect(reqApr.cancelled).toBe(true);

    const reqMay = httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/calendar?propertyId=p-1&month=2029-05`);
    reqMay.flush({
      propertyId: 'p-1',
      propertyName: 'Villa',
      month: '2029-05',
      units: [{ id: 'u-1', name: 'Suite 1', unitType: 'ROOM', active: true }],
      blocks: [],
      bookings: [],
    });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.calendar()?.month).toBe('2029-05');
    httpMock.verify();
  });

  it('reloads owner payouts on native month change event without duplicate requests (ISS-081)', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OwnerPayoutsPageComponent);
    fixture.detectChanges();

    httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/payouts`).flush({
      month: 'all',
      totalGrossTariff: 0,
      totalMealRevenue: 0,
      totalCommission: 0,
      totalGstOnCommission: 0,
      totalTcsDeducted: 0,
      totalNetPayout: 0,
      settledPayout: 0,
      pendingPayout: 0,
      entries: [],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    const payEl = fixture.nativeElement as HTMLElement;
    const monthBtn = payEl.querySelector('#payout-month') as HTMLButtonElement;
    expect(monthBtn).toBeTruthy();
    expect(payEl.querySelector('input[type="month"]')).toBeNull();

    fixture.componentInstance.onMonthChange('2028-01');
    const janReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/payouts?month=2028-01`);

    fixture.componentInstance.onMonthChange('2028-02');
    expect(janReq.cancelled).toBe(true);

    const febReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/owner/payouts?month=2028-02`);
    febReq.flush({
      month: '2028-02',
      totalGrossTariff: 0,
      totalMealRevenue: 0,
      totalCommission: 0,
      totalGstOnCommission: 0,
      totalTcsDeducted: 0,
      totalNetPayout: 0,
      settledPayout: 0,
      pendingPayout: 0,
      entries: [],
    });
    expect(fixture.componentInstance.selectedMonth).toBe('2028-02');
    httpMock.verify();
  });
});
