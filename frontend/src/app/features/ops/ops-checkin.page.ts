import { isPlatformBrowser } from '@angular/common';
import { Component, PLATFORM_ID, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import {
  GuestIdType,
  OpsBookingDetailResponse,
  OpsSignedUrlResponse,
  ToastService,
  parseProblemError,
} from '@homestay/shared-models';
import { OpsApiService } from './ops-api.service';
import { OpsOfflineQueueService } from './ops-offline-queue.service';

@Component({
  selector: 'app-ops-checkin',
  imports: [FormsModule, MatCardModule, MatButtonModule, RouterLink],
  template: `
    <div class="mx-auto max-w-2xl space-y-4 p-4">
      <div class="flex items-center justify-between">
        <a routerLink="/ops/today" class="text-xs font-semibold text-slate-700">← Back to Today</a>
        <span class="text-xs text-slate-500">Queued Offline: {{ offlineQueue.queuedCount() }}</span>
      </div>

      @if (statusMsg()) {
        <div class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{{ statusMsg() }}</div>
      }
      @if (errorMsg()) {
        <div class="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700" role="alert">{{ errorMsg() }}</div>
      }

      @if (loading()) {
        <div class="space-y-3">
          <div class="h-20 animate-pulse rounded-xl bg-slate-200"></div>
          <div class="h-32 animate-pulse rounded-xl bg-slate-200"></div>
        </div>
      } @else if (detail(); as b) {
        <mat-card class="p-4">
          <h1 class="text-lg font-semibold text-slate-900">Check-In: {{ b.bookingCode }}</h1>
          <p class="text-xs text-slate-600">{{ b.propertyName }} · {{ b.unitName }} · {{ b.checkIn }} → {{ b.checkOut }}</p>
          <p class="mt-1 text-xs text-slate-700">Primary Guest: {{ b.guestName }} ({{ b.guestPhone }}) · Status: <strong>{{ b.status }}</strong></p>
        </mat-card>

        <mat-card class="p-4">
          <h2 class="text-sm font-semibold text-slate-800">Uploaded KYC Documents ({{ b.kycRecords.length }})</h2>
          <div class="mt-3 space-y-2">
            @for (k of b.kycRecords; track k.id) {
              <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 text-xs">
                <div>
                  <p class="font-medium text-slate-900">{{ k.guestName }} · {{ k.idType }}</p>
                  <p class="text-[11px] text-slate-500">{{ k.verified ? 'Verified' : 'Pending Verification' }}{{ k.foreignNational ? ' · FRRO Form C' : '' }}</p>
                </div>
                <div class="flex gap-2">
                  <button mat-stroked-button type="button" (click)="fetchSignedUrl(k.id)" data-testid="ops-kyc-signed-url-btn">
                    5-min Signed URL
                  </button>
                  @if (!k.verified) {
                    <button mat-flat-button color="primary" type="button" (click)="verifyKyc(k.id)" data-testid="ops-kyc-verify-btn">
                      Verify ID
                    </button>
                  }
                </div>
              </div>
            } @empty {
              <p class="text-xs text-slate-500">No pre-arrival IDs uploaded yet. Collect ID below before check-in.</p>
            }
          </div>

          @if (signedUrlInfo(); as sig) {
            <div class="mt-3 rounded-lg bg-slate-100 p-3 text-[11px] text-slate-700" data-testid="ops-signed-url-box">
              <p class="font-semibold">Pre-Signed Private URL (Expires in {{ sig.expiresInSeconds }}s):</p>
              <a
                [href]="sig.url"
                target="_blank"
                rel="noopener noreferrer"
                class="mt-1 inline-block break-all font-mono text-sky-700 underline"
              >
                {{ sig.url }}
              </a>
            </div>
          }
        </mat-card>

        <mat-card class="p-4">
          <h2 class="text-sm font-semibold text-slate-800">Collect Missing Guest ID</h2>
          <form (ngSubmit)="uploadKyc()" class="mt-3 space-y-3">
            <div>
              <label for="ops-kyc-name" class="block text-[11px] font-semibold uppercase text-slate-500">Guest Full Name</label>
              <input id="ops-kyc-name" type="text" [(ngModel)]="guestName" name="guestName" required class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label for="ops-kyc-type" class="block text-[11px] font-semibold uppercase text-slate-500">ID Type</label>
                <select id="ops-kyc-type" [(ngModel)]="idType" name="idType" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
                  <option value="AADHAAR">Aadhaar</option>
                  <option value="PASSPORT">Passport</option>
                  <option value="DRIVING_LICENSE">Driving License</option>
                  <option value="VOTER_ID">Voter ID</option>
                </select>
              </div>
              <div class="flex items-end pb-1">
                <label for="ops-kyc-frro" class="inline-flex items-center gap-2 text-xs">
                  <input id="ops-kyc-frro" type="checkbox" [(ngModel)]="foreignNational" name="foreignNational" />
                  Foreign National
                </label>
              </div>
            </div>
            <div>
              <label for="ops-kyc-file" class="block text-[11px] font-semibold uppercase text-slate-500">ID Document Photo / PDF</label>
              <input id="ops-kyc-file" type="file" accept="image/*,application/pdf" (change)="onFileSelected($event)" class="mt-1 block w-full text-xs" />
            </div>
            <div class="flex flex-wrap gap-3">
              <button mat-stroked-button type="submit" [disabled]="!selectedFile() || busy()">Upload KYC ID</button>
              <button
                mat-flat-button
                color="primary"
                type="button"
                (click)="completeCheckin()"
                [disabled]="busy() || b.status !== 'CONFIRMED'"
                data-testid="ops-mark-checkin-btn"
              >
                Mark Checked In
              </button>
            </div>
          </form>
        </mat-card>
      }
    </div>
  `,
})
export class OpsCheckinPageComponent {
  private readonly api = inject(OpsApiService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly toast = inject(ToastService);
  readonly offlineQueue = inject(OpsOfflineQueueService);

  readonly bookingCode = input.required<string>();
  readonly loading = signal(true);
  readonly detail = signal<OpsBookingDetailResponse | null>(null);
  readonly signedUrlInfo = signal<OpsSignedUrlResponse | null>(null);
  readonly selectedFile = signal<File | null>(null);
  readonly busy = signal(false);
  readonly statusMsg = signal<string | null>(null);
  readonly errorMsg = signal<string | null>(null);

  guestName = '';
  idType: GuestIdType = 'AADHAAR';
  foreignNational = false;

  constructor() {
    effect(() => {
      this.bookingCode();
      this.detail.set(null);
      this.signedUrlInfo.set(null);
      this.statusMsg.set(null);
      this.errorMsg.set(null);
      this.guestName = '';
      this.loadDetail();
    });
  }

  loadDetail(): void {
    this.loading.set(true);
    this.api.getBookingDetail(this.bookingCode()).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.detail.set(res);
        if (!this.guestName) this.guestName = res.guestName;
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(parseProblemError(err, 'Failed to load check-in details').message);
      },
    });
  }

  fetchSignedUrl(kycId: string): void {
    this.api.getSignedKycUrl(kycId).subscribe({
      next: (res) => this.signedUrlInfo.set(res),
      error: (err) => this.errorMsg.set(parseProblemError(err, 'Failed loading 5-min signed URL').message),
    });
  }

  verifyKyc(kycId: string): void {
    this.api.verifyKyc(kycId).subscribe({
      next: () => {
        this.statusMsg.set('Guest KYC verified.');
        this.toast.success('Guest KYC verified.');
        this.loadDetail();
      },
      error: (err) => this.errorMsg.set(parseProblemError(err, 'Failed verifying KYC').message),
    });
  }

  onFileSelected(event: Event): void {
    const inp = event.target as HTMLInputElement;
    this.selectedFile.set(inp.files?.[0] ?? null);
  }

  async uploadKyc(): Promise<void> {
    const file = this.selectedFile();
    if (!file || !this.guestName.trim()) return;
    if (isPlatformBrowser(this.platformId) && !navigator.onLine) {
      await this.offlineQueue.enqueueFile('KYC', this.bookingCode(), file, {
        guestName: this.guestName.trim(),
        idType: this.idType,
        foreignNational: this.foreignNational,
      });
      this.statusMsg.set('Offline: KYC photo queued for automatic upload once online.');
      this.selectedFile.set(null);
      return;
    }

    this.busy.set(true);
    this.api.uploadKyc(this.bookingCode(), this.guestName.trim(), this.idType, this.foreignNational, file).subscribe({
      next: () => {
        this.busy.set(false);
        this.selectedFile.set(null);
        this.statusMsg.set('Guest KYC uploaded to private R2 vault.');
        this.toast.success('Guest KYC uploaded.');
        this.loadDetail();
      },
      error: async (err) => {
        this.busy.set(false);
        if (err?.status === 0) {
          await this.offlineQueue.enqueueFile('KYC', this.bookingCode(), file, {
            guestName: this.guestName.trim(),
            idType: this.idType,
            foreignNational: this.foreignNational,
          });
          this.statusMsg.set('Network interrupted: KYC queued for sync.');
          return;
        }
        this.errorMsg.set(parseProblemError(err, 'KYC upload failed').message);
      },
    });
  }

  completeCheckin(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.errorMsg.set(null);
    this.api.markCheckedIn(this.bookingCode()).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.detail.set(res);
        this.statusMsg.set('Guest marked CHECKED_IN.');
        this.toast.success('Guest checked in.');
      },
      error: (err) => {
        this.busy.set(false);
        this.errorMsg.set(parseProblemError(err, 'Unable to complete check-in').message);
      },
    });
  }
}
