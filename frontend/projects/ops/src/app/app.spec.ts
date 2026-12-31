import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { API_BASE_URL, API_BASE_URL_TOKEN } from '@homestay/shared-models';
import { App } from './app';
import { OpsApiService } from './ops-api.service';
import { OpsCheckoutPageComponent } from './ops-checkout.page';
import { OpsTodayPageComponent } from './ops-today.page';

describe('Caretaker Ops PWA', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App, OpsTodayPageComponent, OpsCheckoutPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('renders caretaker ops toolbar and offline banner state', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    window.dispatchEvent(new Event('offline'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Homestay Caretaker Ops');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="ops-offline-banner"]')).toBeTruthy();
  });

  it('caches /ops/today roster locally and serves cached snapshot on network error', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OpsTodayPageComponent);
    fixture.detectChanges();

    const okReq = httpMock.expectOne((r) => r.url === `${API_BASE_URL}/api/v1/ops/today`);
    okReq.flush({
      date: fixture.componentInstance.selectedDate,
      mealHeadcounts: { vegAdults: 4, nonVegAdults: 0, jainAdults: 0, children: 1, totalMealGuests: 5 },
      arrivals: [],
      departures: [],
    });
    await fixture.whenStable();

    // Simulate offline/network error reload -> displays cached roster notice cleanly
    fixture.componentInstance.loadToday();
    const failReq = httpMock.expectOne((r) => r.url === `${API_BASE_URL}/api/v1/ops/today`);
    failReq.error(new ProgressEvent('error'));
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.usingCache()).toBe(true);
    expect(el.querySelector('[data-testid="ops-cached-roster-notice"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="ops-meal-headcounts"]')?.textContent).toContain('5');
    httpMock.verify();
  });

  it('encodes booking codes and KYC IDs cleanly in OpsApiService', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: API_BASE_URL_TOKEN, useValue: 'https://ops-api.custom.local' },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const api = TestBed.inject(OpsApiService);
    api.getBookingDetail('HS/1').subscribe();
    httpMock.expectOne('https://ops-api.custom.local/api/v1/ops/bookings/HS%2F1').flush({});
    httpMock.verify();
  });

  it('loads booking details and signed URLs for uploaded inspection photos in OpsCheckoutPageComponent', async () => {
    const httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OpsCheckoutPageComponent);
    fixture.componentRef.setInput('bookingCode', 'HS-INSP1');
    fixture.detectChanges();

    const req = httpMock.expectOne(`${API_BASE_URL}/api/v1/ops/bookings/HS-INSP1`);
    req.flush({
      bookingCode: 'HS-INSP1',
      propertyId: 'p-1',
      propertyName: 'Naini Estate',
      unitId: 'u-1',
      unitName: 'Entire Villa',
      guestName: 'Meera',
      guestPhone: '+919800000001',
      checkIn: '2028-05-10',
      checkOut: '2028-05-12',
      adults: 2,
      children: 0,
      pets: 0,
      mealPlanName: null,
      status: 'CHECKED_IN',
      kycRecords: [],
      inspectionPhotos: [
        {
          photoId: 'ph-1',
          bookingCode: 'HS-INSP1',
          objectKey: 'inspections/1/ph-1.png',
          uploadedAt: new Date().toISOString(),
        },
      ],
    });
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const btn = el.querySelector('[data-testid="ops-insp-signed-url-btn"]') as HTMLButtonElement | null;
    expect(btn).toBeTruthy();
    btn!.click();
    const urlReq = httpMock.expectOne(`${API_BASE_URL}/api/v1/ops/inspection-photos/ph-1/signed-url`);
    urlReq.flush({
      kycId: 'ph-1',
      bookingCode: 'HS-INSP1',
      url: 'https://private.example/ph-1.png',
      expiresInSeconds: 300,
      expiresAt: new Date().toISOString(),
    });
    httpMock.verify();
  });
});
