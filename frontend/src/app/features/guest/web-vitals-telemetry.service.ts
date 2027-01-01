import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { AuthStateService, TelemetryEventRequest, TelemetryMetricName } from '@homestay/shared-models';

@Injectable({ providedIn: 'root' })
export class WebVitalsTelemetryService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly auth = inject(AuthStateService);
  private initialized = false;
  private clsValue = 0;

  startObservers(): void {
    if (this.initialized || !isPlatformBrowser(this.platformId)) return;
    this.initialized = true;
    if (typeof PerformanceObserver === 'undefined') return;

    this.observe('largest-contentful-paint', (entries) => {
      const last = entries[entries.length - 1];
      if (last) {
        this.send('LCP', last.startTime);
      }
    });

    this.observe('paint', (entries) => {
      const fcp = entries.find((e) => e.name === 'first-contentful-paint');
      if (fcp) {
        this.send('FCP', fcp.startTime);
      }
    });

    this.observe('layout-shift', (entries) => {
      for (const entry of entries as (PerformanceEntry & { hadRecentInput?: boolean; value?: number })[]) {
        if (!entry.hadRecentInput && typeof entry.value === 'number') {
          this.clsValue += entry.value;
        }
      }
    });

    if (typeof document !== 'undefined') {
      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.visibilityState === 'hidden' && this.clsValue > 0) {
            this.send('CLS', Number((this.clsValue * 1000).toFixed(2)));
          }
        },
        { once: true },
      );
    }
  }

  trackFunnel(step: Extract<TelemetryMetricName, 'FUNNEL_SEARCH' | 'FUNNEL_PDP' | 'FUNNEL_HOLD' | 'FUNNEL_CONFIRMED'>): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.send(step, 1);
  }

  private observe(type: string, cb: (entries: PerformanceEntry[]) => void): void {
    try {
      const po = new PerformanceObserver((list) => cb(list.getEntries()));
      po.observe({ type, buffered: true });
    } catch {
      // Browser does not support this PerformanceObserver entryType
    }
  }

  private send(metricName: TelemetryMetricName, rawValue: number): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const bounded = Math.max(0, Math.min(600_000, Number(rawValue.toFixed(2)) || 0));
    const route = (window.location?.pathname || '/').slice(0, 120);
    const width = window.innerWidth || 1280;
    const deviceType: TelemetryEventRequest['deviceType'] =
      width < 640 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';

    const payload: TelemetryEventRequest = {
      metricName,
      value: bounded,
      route,
      deviceType,
    };
    const body = JSON.stringify(payload);
    const endpoint = `${this.auth.apiBaseUrl}/api/v1/telemetry/web-vitals`;
    try {
      if (navigator.sendBeacon) {
        const blob = new Blob([body], { type: 'application/json' });
        if (navigator.sendBeacon(endpoint, blob)) {
          return;
        }
      }
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      // Non-blocking RUM telemetry
    }
  }
}
