import { isPlatformBrowser } from '@angular/common';
import { Injectable, OnDestroy, PLATFORM_ID, inject, signal } from '@angular/core';
import { AuthStateService, GuestIdType, OpsTodayResponse } from '@homestay/shared-models';
import { firstValueFrom } from 'rxjs';
import { OpsApiService } from './ops-api.service';

export interface QueuedOpsUpload {
  id: string;
  kind: 'KYC' | 'INSPECTION_PHOTO';
  bookingCode: string;
  guestName?: string;
  idType?: GuestIdType;
  foreignNational?: boolean;
  fileName: string;
  contentType: string;
  base64Data: string;
  queuedAt: string;
}

const QUEUE_KEY = 'homestay_ops_upload_queue';
const TODAY_CACHE_PREFIX = 'homestay_ops_today_cache:';

@Injectable({ providedIn: 'root' })
export class OpsOfflineQueueService implements OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly api = inject(OpsApiService);
  private readonly auth = inject(AuthStateService);

  readonly queuedCount = signal(0);
  readonly syncing = signal(false);

  private readonly unbindSessionClear: () => void;
  private readonly onOnline = () => {
    void this.flushQueue();
  };

  constructor() {
    this.refreshCount();
    this.unbindSessionClear = this.auth.onSessionCleared(() => this.clearAllLocalData());
    if (isPlatformBrowser(this.platformId)) {
      window.addEventListener('online', this.onOnline);
    }
  }

  ngOnDestroy(): void {
    this.unbindSessionClear();
    if (isPlatformBrowser(this.platformId)) {
      window.removeEventListener('online', this.onOnline);
    }
  }

  cacheTodayRoster(roster: OpsTodayResponse): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      sessionStorage.setItem(`${TODAY_CACHE_PREFIX}${roster.date}`, JSON.stringify(roster));
    } catch {
      // Ignore storage quota errors for non-critical roster cache
    }
  }

  readCachedTodayRoster(date?: string): OpsTodayResponse | null {
    if (!isPlatformBrowser(this.platformId) || !date) return null;
    const raw = sessionStorage.getItem(`${TODAY_CACHE_PREFIX}${date}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as OpsTodayResponse;
    } catch {
      return null;
    }
  }

  clearAllLocalData(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      sessionStorage.removeItem(QUEUE_KEY);
      localStorage.removeItem(QUEUE_KEY);
      localStorage.removeItem('homestay_ops_today_cache');
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i);
        if (key && key.startsWith(TODAY_CACHE_PREFIX)) {
          sessionStorage.removeItem(key);
        }
      }
    } catch {
      // Ignore storage cleanup errors
    }
    this.queuedCount.set(0);
  }

  async enqueueFile(
    kind: 'KYC' | 'INSPECTION_PHOTO',
    bookingCode: string,
    file: File,
    meta?: { guestName?: string; idType?: GuestIdType; foreignNational?: boolean },
  ): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    const base64Data = await this.fileToBase64(file);
    const items = this.readQueue();
    items.push({
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      kind,
      bookingCode,
      guestName: meta?.guestName,
      idType: meta?.idType,
      foreignNational: meta?.foreignNational,
      fileName: file.name,
      contentType: file.type || 'image/png',
      base64Data,
      queuedAt: new Date().toISOString(),
    });
    try {
      sessionStorage.setItem(QUEUE_KEY, JSON.stringify(items));
    } catch {
      throw new Error('Offline storage quota exceeded; please connect to the network to upload this file');
    }
    this.queuedCount.set(items.length);
  }

  async flushQueue(): Promise<number> {
    if (
      !isPlatformBrowser(this.platformId) ||
      this.syncing() ||
      !navigator.onLine ||
      !this.auth.isAuthenticated()
    ) {
      return 0;
    }
    const items = this.readQueue();
    if (items.length === 0) return 0;

    this.syncing.set(true);
    const remaining: QueuedOpsUpload[] = [];
    let synced = 0;

    for (const item of items) {
      let file: File;
      try {
        file = this.base64ToFile(item.base64Data, item.fileName, item.contentType);
      } catch {
        // Drop permanently corrupted base64 item instead of retrying forever
        continue;
      }
      try {
        if (item.kind === 'KYC') {
          await firstValueFrom(
            this.api.uploadKyc(
              item.bookingCode,
              item.guestName ?? 'Guest',
              item.idType ?? 'AADHAAR',
              Boolean(item.foreignNational),
              file,
              item.id,
            ),
          );
        } else {
          await firstValueFrom(this.api.uploadInspectionPhoto(item.bookingCode, file, item.id));
        }
        synced += 1;
      } catch {
        remaining.push(item);
      }
    }

    try {
      sessionStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
    } catch {
      // Ignore quota failure during queue shrink
    }
    this.queuedCount.set(remaining.length);
    this.syncing.set(false);
    return synced;
  }

  private readQueue(): QueuedOpsUpload[] {
    if (!isPlatformBrowser(this.platformId)) return [];
    const raw = sessionStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    try {
      return JSON.parse(raw) as QueuedOpsUpload[];
    } catch {
      return [];
    }
  }

  private refreshCount(): void {
    this.queuedCount.set(this.readQueue().length);
  }

  private fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Failed encoding offline file'));
      reader.readAsDataURL(file);
    });
  }

  private base64ToFile(dataUrl: string, fileName: string, contentType: string): File {
    const parts = dataUrl.split(',');
    const rawB64 = parts.length > 1 ? parts[1] : parts[0];
    const binary = atob(rawB64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], fileName, { type: contentType });
  }
}
