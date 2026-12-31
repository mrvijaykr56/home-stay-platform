import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  AuthStateService,
  GuestIdType,
  GuestKycResponse,
  OpsBookingDetailResponse,
  OpsCheckoutRequest,
  OpsInspectionPhotoResponse,
  OpsSignedUrlResponse,
  OpsTodayResponse,
} from '@homestay/shared-models';

@Injectable({ providedIn: 'root' })
export class OpsApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthStateService);
  private get base(): string {
    return `${this.auth.apiBaseUrl}/api/v1/ops`;
  }

  getToday(date?: string) {
    let params = new HttpParams();
    if (date) {
      params = params.set('date', date);
    }
    return this.http.get<OpsTodayResponse>(`${this.base}/today`, { params });
  }

  getBookingDetail(bookingCode: string) {
    return this.http.get<OpsBookingDetailResponse>(`${this.base}/bookings/${encodeURIComponent(bookingCode)}`);
  }

  uploadKyc(
    bookingCode: string,
    guestName: string,
    idType: GuestIdType,
    foreignNational: boolean,
    file: File,
    idempotencyKey?: string,
  ) {
    const form = new FormData();
    form.append('guestName', guestName);
    form.append('idType', idType);
    form.append('foreignNational', String(foreignNational));
    form.append('file', file);
    const headers = idempotencyKey ? new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) : undefined;
    return this.http.post<GuestKycResponse>(`${this.base}/bookings/${encodeURIComponent(bookingCode)}/kyc`, form, {
      headers,
    });
  }

  getSignedKycUrl(kycId: string) {
    return this.http.get<OpsSignedUrlResponse>(`${this.base}/kyc/${encodeURIComponent(kycId)}/signed-url`);
  }

  getInspectionPhotoSignedUrl(photoId: string) {
    return this.http.get<OpsSignedUrlResponse>(
      `${this.base}/inspection-photos/${encodeURIComponent(photoId)}/signed-url`,
    );
  }

  verifyKyc(kycId: string) {
    return this.http.post<GuestKycResponse>(`${this.base}/kyc/${encodeURIComponent(kycId)}/verify`, {});
  }

  markCheckedIn(bookingCode: string) {
    return this.http.post<OpsBookingDetailResponse>(
      `${this.base}/bookings/${encodeURIComponent(bookingCode)}/checkin`,
      {},
    );
  }

  markCheckedOut(bookingCode: string, payload: OpsCheckoutRequest) {
    return this.http.post<OpsBookingDetailResponse>(
      `${this.base}/bookings/${encodeURIComponent(bookingCode)}/checkout`,
      payload,
    );
  }

  uploadInspectionPhoto(bookingCode: string, file: File, idempotencyKey?: string) {
    const form = new FormData();
    form.append('file', file);
    const headers = idempotencyKey ? new HttpHeaders({ 'Idempotency-Key': idempotencyKey }) : undefined;
    return this.http.post<OpsInspectionPhotoResponse>(
      `${this.base}/bookings/${encodeURIComponent(bookingCode)}/inspection-photo`,
      form,
      { headers },
    );
  }
}
