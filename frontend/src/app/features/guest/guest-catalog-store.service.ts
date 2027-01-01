import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import {
  AuthStateService,
  PageResponse,
  PropertyAvailabilityCalendarDto,
  PropertyReviewsPageDto,
  PublicPropertyDetailDto,
  PublicPropertyDto,
} from '@homestay/shared-models';
import { Observable, catchError, finalize, of, shareReplay, tap } from 'rxjs';

interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
}

const FRESH_MS = 45_000;
const STALE_MS = 300_000;

@Injectable({ providedIn: 'root' })
export class GuestCatalogStoreService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthStateService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  private readonly searchCache = new Map<string, CacheEntry<PageResponse<PublicPropertyDto>>>();
  private readonly searchInFlight = new Map<string, Observable<PageResponse<PublicPropertyDto>>>();

  private readonly detailCache = new Map<string, CacheEntry<PublicPropertyDetailDto>>();
  private readonly detailInFlight = new Map<string, Observable<PublicPropertyDetailDto>>();

  private readonly calendarCache = new Map<string, CacheEntry<PropertyAvailabilityCalendarDto>>();
  private readonly calendarInFlight = new Map<string, Observable<PropertyAvailabilityCalendarDto>>();

  private readonly reviewsCache = new Map<string, CacheEntry<PropertyReviewsPageDto>>();
  private readonly reviewsInFlight = new Map<string, Observable<PropertyReviewsPageDto>>();

  isSaveDataPreferred(): boolean {
    if (!this.isBrowser) return false;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!conn) return false;
    return Boolean(conn.saveData || conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g');
  }

  getPropertiesCached(params?: HttpParams): Observable<PageResponse<PublicPropertyDto>> {
    const queryStr = params?.toString() ?? '';
    const key = queryStr || '_default';
    const existing = this.searchCache.get(key);
    const now = Date.now();
    if (existing && now - existing.fetchedAt < FRESH_MS) {
      return of(existing.value);
    }
    const pending = this.searchInFlight.get(key);
    if (pending) return pending;

    const req$ = this.http
      .get<PageResponse<PublicPropertyDto>>(`${this.auth.apiBaseUrl}/api/v1/properties`, { params })
      .pipe(
        tap((res) => this.searchCache.set(key, { value: res, fetchedAt: Date.now() })),
        finalize(() => this.searchInFlight.delete(key)),
        shareReplay(1),
      );
    this.searchInFlight.set(key, req$);
    return req$;
  }

  getPropertyDetailCached(slug: string, params?: HttpParams, bypassFresh = false): Observable<PublicPropertyDetailDto> {
    const key = `${slug}::${params?.toString() ?? ''}`;
    const existing = this.detailCache.get(key);
    const now = Date.now();
    if (!bypassFresh && existing && now - existing.fetchedAt < FRESH_MS) {
      return of(existing.value);
    }
    const pending = this.detailInFlight.get(key);
    if (pending) return pending;

    const url = `${this.auth.apiBaseUrl}/api/v1/properties/${encodeURIComponent(slug)}`;
    const req$ = this.http.get<PublicPropertyDetailDto>(url, { params }).pipe(
      tap((res) => this.detailCache.set(key, { value: res, fetchedAt: Date.now() })),
      finalize(() => this.detailInFlight.delete(key)),
      shareReplay(1),
    );
    this.detailInFlight.set(key, req$);
    return req$;
  }

  prefetchPropertyDetail(slug: string, query?: Record<string, string | number>): void {
    if (!this.isBrowser || this.isSaveDataPreferred() || !slug) return;
    let params = new HttpParams()
      .set('adults', String(query?.['adults'] ?? 2))
      .set('children', String(query?.['children'] ?? 0));
    const checkIn = query?.['checkIn'];
    const checkOut = query?.['checkOut'];
    if (checkIn && checkOut) {
      params = params.set('checkIn', String(checkIn)).set('checkOut', String(checkOut));
    }
    this.getPropertyDetailCached(slug, params)
      .pipe(catchError(() => of(null)))
      .subscribe();
  }

  getAvailabilityCalendar(
    slug: string,
    unitId?: string | null,
    fromDate?: string,
    days = 62,
  ): Observable<PropertyAvailabilityCalendarDto> {
    let params = new HttpParams().set('days', String(days));
    if (unitId) params = params.set('unitId', unitId);
    if (fromDate) params = params.set('from', fromDate);
    const key = `${slug}::${params.toString()}`;
    const existing = this.calendarCache.get(key);
    if (existing && Date.now() - existing.fetchedAt < FRESH_MS) {
      return of(existing.value);
    }
    const pending = this.calendarInFlight.get(key);
    if (pending) return pending;

    const req$ = this.http
      .get<PropertyAvailabilityCalendarDto>(
        `${this.auth.apiBaseUrl}/api/v1/properties/${encodeURIComponent(slug)}/availability-calendar`,
        { params },
      )
      .pipe(
        tap((res) => this.calendarCache.set(key, { value: res, fetchedAt: Date.now() })),
        finalize(() => this.calendarInFlight.delete(key)),
        shareReplay(1),
      );
    this.calendarInFlight.set(key, req$);
    return req$;
  }

  getPropertyReviews(slug: string, bypassFresh = false): Observable<PropertyReviewsPageDto> {
    const key = slug.trim().toLowerCase();
    const existing = this.reviewsCache.get(key);
    if (!bypassFresh && existing && Date.now() - existing.fetchedAt < STALE_MS) {
      return of(existing.value);
    }
    const pending = this.reviewsInFlight.get(key);
    if (pending) return pending;

    const req$ = this.http
      .get<PropertyReviewsPageDto>(
        `${this.auth.apiBaseUrl}/api/v1/properties/${encodeURIComponent(slug)}/reviews`,
      )
      .pipe(
        tap((res) => this.reviewsCache.set(key, { value: res, fetchedAt: Date.now() })),
        finalize(() => this.reviewsInFlight.delete(key)),
        shareReplay(1),
      );
    this.reviewsInFlight.set(key, req$);
    return req$;
  }

  invalidateSlug(slug: string): void {
    const prefix = `${slug}::`;
    for (const key of this.detailCache.keys()) {
      if (key.startsWith(prefix)) this.detailCache.delete(key);
    }
    for (const key of this.calendarCache.keys()) {
      if (key.startsWith(prefix)) this.calendarCache.delete(key);
    }
    this.reviewsCache.delete(slug.trim().toLowerCase());
  }
}
