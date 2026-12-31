import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  AuthStateService,
  OwnerBlockRequest,
  OwnerBlockResponse,
  OwnerCalendarResponse,
  OwnerDashboardResponse,
  OwnerPayoutSummaryResponse,
} from '@homestay/shared-models';

@Injectable({ providedIn: 'root' })
export class OwnerApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthStateService);

  private get base(): string {
    return `${this.auth.apiBaseUrl}/api/v1/owner`;
  }

  getDashboard() {
    return this.http.get<OwnerDashboardResponse>(`${this.base}/dashboard`);
  }

  getCalendar(propertyId: string, month?: string) {
    let params = new HttpParams().set('propertyId', propertyId);
    if (month) {
      params = params.set('month', month);
    }
    return this.http.get<OwnerCalendarResponse>(`${this.base}/calendar`, { params });
  }

  createBlock(payload: OwnerBlockRequest) {
    return this.http.post<OwnerBlockResponse[]>(`${this.base}/blocks`, payload);
  }

  deleteBlock(blockId: string) {
    return this.http.delete<void>(`${this.base}/blocks/${encodeURIComponent(blockId)}`);
  }

  getPayouts(month?: string) {
    let params = new HttpParams();
    if (month) {
      params = params.set('month', month);
    }
    return this.http.get<OwnerPayoutSummaryResponse>(`${this.base}/payouts`, { params });
  }

  exportPayoutsCsv(month?: string) {
    let params = new HttpParams();
    if (month) {
      params = params.set('month', month);
    }
    return this.http.get(`${this.base}/payouts/export`, { params, responseType: 'blob' });
  }

  exportPayoutsPdf(month?: string) {
    let params = new HttpParams();
    if (month) {
      params = params.set('month', month);
    }
    return this.http.get(`${this.base}/payouts/export-pdf`, { params, responseType: 'blob' });
  }
}
