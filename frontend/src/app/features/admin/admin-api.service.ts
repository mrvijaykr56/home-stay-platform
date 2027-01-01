import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  ActiveToggleRequest,
  AdminBookingSummaryResponse,
  AdminManualBookingRequest,
  AdminOfflineConfirmRequest,
  AuthStateService,
  BookingCancellationResponse,
  BookingHoldResponse,
  BookingStatus,
  BookingStatusResponse,
  CouponDto,
  CouponUpsertRequest,
  Gstr8ReportResponse,
  InvoiceSummaryDto,
  MealPlanDto,
  MealPlanUpsertRequest,
  OpsCaretakerAssignmentRequest,
  OpsCaretakerAssignmentResponse,
  PageResponse,
  PayoutLedgerEntryDto,
  PricingOverrideDto,
  PricingOverrideUpsertRequest,
  PropertyDto,
  PropertyMediaDto,
  PropertyMediaType,
  PropertyMediaUpdateRequest,
  PropertyPublishRequest,
  PropertyUpsertRequest,
  SettlementStatus,
  SettleLedgerRequest,
  TaxRuleDto,
  TaxRuleUpsertRequest,
  UnitDto,
  UnitUpsertRequest,
} from '@homestay/shared-models';

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthStateService);

  private get base(): string {
    return `${this.auth.apiBaseUrl}/api/v1/admin`;
  }

  listProperties() {
    return this.http.get<PageResponse<PropertyDto>>(`${this.base}/properties?size=100`);
  }

  createProperty(payload: PropertyUpsertRequest) {
    return this.http.post<PropertyDto>(`${this.base}/properties`, payload);
  }

  updateProperty(propertyId: string, payload: PropertyUpsertRequest) {
    return this.http.put<PropertyDto>(`${this.base}/properties/${encodeURIComponent(propertyId)}`, payload);
  }

  publishProperty(propertyId: string, published: boolean) {
    const body: PropertyPublishRequest = { published };
    return this.http.patch<PropertyDto>(
      `${this.base}/properties/${encodeURIComponent(propertyId)}/publish`,
      body,
    );
  }

  listUnits(propertyId: string) {
    return this.http.get<UnitDto[]>(`${this.base}/properties/${encodeURIComponent(propertyId)}/units`);
  }

  createUnit(propertyId: string, payload: UnitUpsertRequest) {
    return this.http.post<UnitDto>(`${this.base}/properties/${encodeURIComponent(propertyId)}/units`, payload);
  }

  updateUnit(unitId: string, payload: UnitUpsertRequest) {
    return this.http.put<UnitDto>(`${this.base}/units/${encodeURIComponent(unitId)}`, payload);
  }

  toggleUnitActive(unitId: string, active: boolean) {
    const body: ActiveToggleRequest = { active };
    return this.http.patch<UnitDto>(`${this.base}/units/${encodeURIComponent(unitId)}/active`, body);
  }

  listPricingOverrides(unitId: string) {
    return this.http.get<PricingOverrideDto[]>(
      `${this.base}/units/${encodeURIComponent(unitId)}/pricing-overrides`,
    );
  }

  createPricingOverride(unitId: string, payload: PricingOverrideUpsertRequest) {
    return this.http.post<PricingOverrideDto>(
      `${this.base}/units/${encodeURIComponent(unitId)}/pricing-overrides`,
      payload,
    );
  }

  deletePricingOverride(overrideId: string) {
    return this.http.delete<void>(`${this.base}/pricing-overrides/${encodeURIComponent(overrideId)}`);
  }

  listMealPlans(propertyId: string) {
    return this.http.get<MealPlanDto[]>(
      `${this.base}/properties/${encodeURIComponent(propertyId)}/meal-plans`,
    );
  }

  createMealPlan(propertyId: string, payload: MealPlanUpsertRequest) {
    return this.http.post<MealPlanDto>(
      `${this.base}/properties/${encodeURIComponent(propertyId)}/meal-plans`,
      payload,
    );
  }

  updateMealPlan(mealPlanId: string, payload: MealPlanUpsertRequest) {
    return this.http.put<MealPlanDto>(`${this.base}/meal-plans/${encodeURIComponent(mealPlanId)}`, payload);
  }

  toggleMealPlanActive(mealPlanId: string, active: boolean) {
    const body: ActiveToggleRequest = { active };
    return this.http.patch<MealPlanDto>(
      `${this.base}/meal-plans/${encodeURIComponent(mealPlanId)}/active`,
      body,
    );
  }

  listCoupons() {
    return this.http.get<CouponDto[]>(`${this.base}/coupons`);
  }

  createCoupon(payload: CouponUpsertRequest) {
    return this.http.post<CouponDto>(`${this.base}/coupons`, payload);
  }

  updateCoupon(couponId: string, payload: CouponUpsertRequest) {
    return this.http.put<CouponDto>(`${this.base}/coupons/${encodeURIComponent(couponId)}`, payload);
  }

  toggleCouponActive(couponId: string, active: boolean) {
    const body: ActiveToggleRequest = { active };
    return this.http.patch<CouponDto>(`${this.base}/coupons/${encodeURIComponent(couponId)}/active`, body);
  }

  listTaxRules() {
    return this.http.get<TaxRuleDto[]>(`${this.base}/tax-rules`);
  }

  createTaxRule(payload: TaxRuleUpsertRequest) {
    return this.http.post<TaxRuleDto>(`${this.base}/tax-rules`, payload);
  }

  updateTaxRule(taxRuleId: string, payload: TaxRuleUpsertRequest) {
    return this.http.put<TaxRuleDto>(`${this.base}/tax-rules/${encodeURIComponent(taxRuleId)}`, payload);
  }

  deleteTaxRule(taxRuleId: string) {
    return this.http.delete<void>(`${this.base}/tax-rules/${encodeURIComponent(taxRuleId)}`);
  }

  listMedia(propertyId: string) {
    return this.http.get<PropertyMediaDto[]>(`${this.base}/properties/${encodeURIComponent(propertyId)}/media`);
  }

  uploadMedia(
    propertyId: string,
    file: File,
    caption: string,
    displayOrder: number,
    hero: boolean,
    mediaType: PropertyMediaType = 'IMAGE',
  ) {
    const form = new FormData();
    form.append('file', file);
    if (caption) {
      form.append('caption', caption);
    }
    form.append('displayOrder', String(displayOrder));
    form.append('hero', String(hero));
    form.append('mediaType', mediaType);
    return this.http.post<PropertyMediaDto>(
      `${this.base}/properties/${encodeURIComponent(propertyId)}/media`,
      form,
    );
  }

  updateMedia(mediaId: string, payload: PropertyMediaUpdateRequest) {
    return this.http.put<PropertyMediaDto>(`${this.base}/media/${encodeURIComponent(mediaId)}`, payload);
  }

  deleteMedia(mediaId: string) {
    return this.http.delete<void>(`${this.base}/media/${encodeURIComponent(mediaId)}`);
  }

  listCaretakers(propertyId: string) {
    return this.http.get<OpsCaretakerAssignmentResponse[]>(
      `${this.base}/properties/${encodeURIComponent(propertyId)}/caretakers`,
    );
  }

  assignCaretaker(propertyId: string, payload: OpsCaretakerAssignmentRequest) {
    return this.http.post<OpsCaretakerAssignmentResponse>(
      `${this.base}/properties/${encodeURIComponent(propertyId)}/caretakers`,
      payload,
    );
  }

  unassignCaretaker(propertyId: string, caretakerId: string) {
    return this.http.delete<void>(
      `${this.base}/properties/${encodeURIComponent(propertyId)}/caretakers/${encodeURIComponent(caretakerId)}`,
    );
  }

  listBookings(propertyId?: string, status?: BookingStatus) {
    let params = new HttpParams();
    if (propertyId) params = params.set('propertyId', propertyId);
    if (status) params = params.set('status', status);
    return this.http.get<AdminBookingSummaryResponse[]>(`${this.base}/bookings`, { params });
  }

  createManualBooking(payload: AdminManualBookingRequest) {
    return this.http.post<BookingHoldResponse>(`${this.base}/bookings/manual`, payload);
  }

  cancelBooking(bookingCode: string) {
    return this.http.post<BookingCancellationResponse>(
      `${this.base}/bookings/${encodeURIComponent(bookingCode)}/cancel`,
      {},
    );
  }

  confirmOfflinePayment(bookingCode: string, paymentReference: string) {
    const body: AdminOfflineConfirmRequest = { paymentReference };
    return this.http.post<BookingStatusResponse>(
      `${this.base}/bookings/${encodeURIComponent(bookingCode)}/confirm-offline`,
      body,
    );
  }

  listFinanceLedger(month?: string, status?: SettlementStatus) {
    let params = new HttpParams();
    if (month) params = params.set('month', month);
    if (status) params = params.set('status', status);
    return this.http.get<PayoutLedgerEntryDto[]>(`${this.base}/finance/ledger`, { params });
  }

  markLedgerSettled(ledgerId: string, settlementReference: string) {
    const body: SettleLedgerRequest = { settlementReference };
    return this.http.patch<PayoutLedgerEntryDto>(
      `${this.base}/finance/ledger/${encodeURIComponent(ledgerId)}/settle`,
      body,
    );
  }

  listInvoices(month?: string) {
    let params = new HttpParams();
    if (month) params = params.set('month', month);
    return this.http.get<InvoiceSummaryDto[]>(`${this.base}/finance/invoices`, { params });
  }

  downloadInvoicePdf(invoiceId: string) {
    return this.http.get(`${this.base}/finance/invoices/${encodeURIComponent(invoiceId)}/pdf`, {
      responseType: 'blob',
    });
  }

  getGstr8(month?: string) {
    let params = new HttpParams();
    if (month) params = params.set('month', month);
    return this.http.get<Gstr8ReportResponse>(`${this.base}/finance/gstr8`, { params });
  }

  exportGstr8Csv(month?: string) {
    let params = new HttpParams().set('format', 'csv');
    if (month) params = params.set('month', month);
    return this.http.get(`${this.base}/finance/gstr8`, { params, responseType: 'blob' });
  }
}
