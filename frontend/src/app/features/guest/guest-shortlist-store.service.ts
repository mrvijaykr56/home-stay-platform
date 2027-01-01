import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { AuthStateService, ShortlistCreateRequest, ShortlistDto, ShortlistVoteRequest } from '@homestay/shared-models';
import { Observable } from 'rxjs';

const SAVED_VILLAS_KEY = 'homestay_saved_villas';

@Injectable({ providedIn: 'root' })
export class GuestShortlistStoreService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthStateService);

  private readonly savedSetSignal = signal<Set<string>>(this.readSavedIds());

  readonly savedIds = computed(() => [...this.savedSetSignal()]);
  readonly savedCount = computed(() => this.savedSetSignal().size);

  isSaved(propertyId: string): boolean {
    return this.savedSetSignal().has(propertyId);
  }

  toggle(propertyId: string): boolean {
    const next = new Set(this.savedSetSignal());
    let added = false;
    if (next.has(propertyId)) {
      next.delete(propertyId);
    } else {
      next.add(propertyId);
      added = true;
    }
    this.savedSetSignal.set(next);
    if (isPlatformBrowser(this.platformId)) {
      try {
        localStorage.setItem(SAVED_VILLAS_KEY, JSON.stringify([...next]));
      } catch {
        // Ignore storage restrictions
      }
    }
    return added;
  }

  clear(): void {
    this.savedSetSignal.set(new Set());
    if (isPlatformBrowser(this.platformId)) {
      try {
        localStorage.removeItem(SAVED_VILLAS_KEY);
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  createShortlist(req: ShortlistCreateRequest): Observable<ShortlistDto> {
    return this.http.post<ShortlistDto>(`${this.auth.apiBaseUrl}/api/v1/shortlists`, req);
  }

  getShortlist(token: string): Observable<ShortlistDto> {
    return this.http.get<ShortlistDto>(
      `${this.auth.apiBaseUrl}/api/v1/shortlists/${encodeURIComponent(token)}`,
    );
  }

  vote(token: string, propertyId: string): Observable<ShortlistDto> {
    const body: ShortlistVoteRequest = { propertyId };
    return this.http.post<ShortlistDto>(
      `${this.auth.apiBaseUrl}/api/v1/shortlists/${encodeURIComponent(token)}/vote`,
      body,
    );
  }

  private readSavedIds(): Set<string> {
    if (!isPlatformBrowser(this.platformId)) return new Set();
    try {
      const raw = localStorage.getItem(SAVED_VILLAS_KEY);
      if (!raw) return new Set();
      return new Set(JSON.parse(raw) as string[]);
    } catch {
      return new Set();
    }
  }
}
