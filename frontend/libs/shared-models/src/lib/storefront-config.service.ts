import { HttpClient } from '@angular/common/http';
import { Injectable, PLATFORM_ID, TransferState, inject, makeStateKey, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap } from 'rxjs';
import { API_BASE_URL_TOKEN } from './auth.service';
import { PublicStorefrontConfigResponse } from './models';

const STOREFRONT_CONFIG_STATE_KEY = makeStateKey<PublicStorefrontConfigResponse>(
  'homestay.storefront.config',
);

const DEFAULT_STOREFRONT_CONFIG: PublicStorefrontConfigResponse = {
  onlinePaymentsEnabled: true,
  conciergeWhatsappNumber: '919800000000',
};

@Injectable({ providedIn: 'root' })
export class StorefrontConfigService {
  private readonly http = inject(HttpClient);
  private readonly transferState = inject(TransferState);
  private readonly apiBaseUrl = inject(API_BASE_URL_TOKEN);
  private readonly _platformId = inject(PLATFORM_ID);

  private readonly _config = signal<PublicStorefrontConfigResponse>(
    this.transferState.get(STOREFRONT_CONFIG_STATE_KEY, DEFAULT_STOREFRONT_CONFIG),
  );
  private loadOnce$?: Observable<void>;

  readonly config = this._config.asReadonly();

  onlinePaymentsEnabled(): boolean {
    return this._config().onlinePaymentsEnabled;
  }

  conciergeWhatsappNumber(): string {
    const digits = (this._config().conciergeWhatsappNumber || '').replace(/\D/g, '');
    return digits || DEFAULT_STOREFRONT_CONFIG.conciergeWhatsappNumber;
  }

  buildWhatsappUrl(message: string): string {
    return `https://wa.me/${this.conciergeWhatsappNumber()}?text=${encodeURIComponent(message)}`;
  }

  applyConfig(cfg: Partial<PublicStorefrontConfigResponse>): void {
    this._config.update((curr) => ({
      onlinePaymentsEnabled: cfg.onlinePaymentsEnabled ?? curr.onlinePaymentsEnabled,
      conciergeWhatsappNumber:
        cfg.conciergeWhatsappNumber && cfg.conciergeWhatsappNumber.trim()
          ? cfg.conciergeWhatsappNumber.replace(/\D/g, '') || curr.conciergeWhatsappNumber
          : curr.conciergeWhatsappNumber,
    }));
  }

  loadConfig(): Observable<void> {
    if (this.transferState.hasKey(STOREFRONT_CONFIG_STATE_KEY)) {
      const transferred = this.transferState.get(STOREFRONT_CONFIG_STATE_KEY, DEFAULT_STOREFRONT_CONFIG);
      this._config.set(transferred);
      this.transferState.remove(STOREFRONT_CONFIG_STATE_KEY);
      return of(void 0);
    }
    if (this.loadOnce$) {
      return this.loadOnce$;
    }
    const url = `${this.apiBaseUrl}/api/v1/public/config`;
    this.loadOnce$ = this.http.get<PublicStorefrontConfigResponse>(url).pipe(
      tap((cfg) => {
        const normalized: PublicStorefrontConfigResponse = {
          onlinePaymentsEnabled: Boolean(cfg?.onlinePaymentsEnabled ?? true),
          conciergeWhatsappNumber:
            (cfg?.conciergeWhatsappNumber || '').replace(/\D/g, '') ||
            DEFAULT_STOREFRONT_CONFIG.conciergeWhatsappNumber,
        };
        this._config.set(normalized);
        if (typeof window === 'undefined' && this._platformId) {
          this.transferState.set(STOREFRONT_CONFIG_STATE_KEY, normalized);
        }
      }),
      map(() => void 0),
      catchError(() => of(void 0)),
      shareReplay(1),
    );
    return this.loadOnce$;
  }
}
