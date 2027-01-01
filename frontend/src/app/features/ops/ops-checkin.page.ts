import { isPlatformBrowser } from '@angular/common';
import { Component, PLATFORM_ID, effect, inject, input, signal, untracked } from '@angular/core';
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
import { LuxuryFileDropzoneComponent } from '../../shared/ui/luxury-file-dropzone.component';
import { LuxurySelectComponent, LuxurySelectOption } from '../../shared/ui/luxury-select.component';

@Component({
  selector: 'app-ops-checkin',
  imports: [
    FormsModule,
    MatCardModule,
    MatButtonModule,
    RouterLink,
    LuxurySelectComponent,
    LuxuryFileDropzoneComponent,
  ],
  template: `
    <div class="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <div class="flex items-center justify-between">
        <a routerLink="/ops/today" class="text-xs font-semibold text-[#1F3A32] hover:underline">← Back to Today</a>
        <span class="tabular-nums rounded-full border border-[#E7E0D6] bg-white px-3 py-1 text-[11px] font-medium text-[#57534E]">
          Queued Offline: {{ offlineQueue.queuedCount() }}
        </span>
      </div>

      @if (statusMsg()) {
        <div class="rounded-2xl border border-[#166534]/25 bg-emerald-50/80 p-3.5 text-xs font-medium text-[#166534]">{{ statusMsg() }}</div>
      }
      @if (errorMsg()) {
        <div class="rounded-2xl border border-[#B91C1C]/30 bg-red-50/80 p-3.5 text-xs font-medium text-[#B91C1C]" role="alert">{{ errorMsg() }}</div>
      }

      @if (loading()) {
        <div class="space-y-3">
          <div class="h-24 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          <div class="h-36 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
        </div>
      } @else if (detail(); as b) {
        <mat-card class="luxury-card p-5">
          <p class="eyebrow-luxury text-[#9A4E2A]">Guest Arrival &amp; KYC</p>
          <h1 class="tabular-nums mt-1 font-display text-3xl font-semibold text-[#1C1917]">Check-In: {{ b.bookingCode }}</h1>
          <p class="mt-1 text-xs text-[#57534E]">{{ b.propertyName }} · {{ b.unitName }} · {{ b.checkIn }} → {{ b.checkOut }}</p>
          <p class="mt-1 text-xs text-[#1C1917]">
            Primary Guest: <strong>{{ b.guestName }}</strong> ({{ b.guestPhone }}) · Status:
            <span class="ml-1 rounded-full bg-[#F2ECE4] px-2.5 py-0.5 text-[11px] font-semibold text-[#1F3A32]">{{ b.status }}</span>
          </p>
        </mat-card>

        <mat-card class="luxury-card p-5">
          <h2 class="font-display text-xl font-semibold text-[#1C1917]">Uploaded KYC Documents ({{ b.kycRecords.length }})</h2>
          <div class="mt-3 space-y-2.5">
            @for (k of b.kycRecords; track k.id) {
              <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-3.5 text-xs">
                <div>
                  <div class="flex flex-wrap items-center gap-2">
                    <p class="font-semibold text-[#1C1917]">{{ k.guestName }} · {{ k.idType }}</p>
                    <span
                      class="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                      [class.bg-emerald-50]="k.verified"
                      [class.text-[#166534]]="k.verified"
                      [class.bg-[#FEF3C7]]="!k.verified"
                      [class.text-[#B45309]]="!k.verified"
                    >
                      {{ k.verified ? 'Verified' : 'Pending Verification' }}
                    </span>
                  </div>
                  @if (k.foreignNational) {
                    <p class="mt-0.5 text-[11px] font-medium text-[#9A4E2A]">FRRO Form C Required</p>
                  }
                </div>
                <div class="flex flex-wrap gap-2">
                  <button mat-stroked-button type="button" (click)="fetchSignedUrl(k.id)" data-testid="ops-kyc-signed-url-btn" class="!rounded-full">
                    5-min Signed URL
                  </button>
                  @if (!k.verified) {
                    <button mat-flat-button color="primary" type="button" (click)="verifyKyc(k.id)" data-testid="ops-kyc-verify-btn" class="!rounded-full">
                      Verify ID
                    </button>
                  }
                </div>
              </div>
            } @empty {
              <p class="text-xs text-[#57534E]">No pre-arrival IDs uploaded yet. Collect ID below before check-in.</p>
            }
          </div>

          @if (signedUrlInfo(); as sig) {
            <div class="mt-3 rounded-xl border border-[#E7E0D6] bg-[#F2ECE4]/70 p-3 text-[11px] text-[#1C1917]" data-testid="ops-signed-url-box">
              <p class="font-semibold">Pre-Signed Private URL (Expires in {{ sig.expiresInSeconds }}s):</p>
              <a
                [href]="sig.url"
                target="_blank"
                rel="noopener noreferrer"
                class="mt-1 inline-block break-all font-mono text-[#1F3A32] underline"
              >
                {{ sig.url }}
              </a>
            </div>
          }
        </mat-card>

        <mat-card class="luxury-card p-5">
          <h2 class="font-display text-xl font-semibold text-[#1C1917]">Collect Missing Guest ID</h2>
          <form (ngSubmit)="uploadKyc()" class="mt-3 space-y-3">
            <div>
              <label for="ops-kyc-name" class="luxury-label">Guest Full Name</label>
              <input id="ops-kyc-name" type="text" [(ngModel)]="guestName" name="guestName" required class="luxury-input mt-1 w-full px-3 py-2 text-sm" />
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label for="ops-kyc-type" class="luxury-label">ID Type</label>
                <div class="mt-1">
                  <app-luxury-select
                    [(value)]="idType"
                    [options]="kycIdOptions"
                    ariaLabel="ID Type"
                    inputId="ops-kyc-type"
                    triggerTestId="ops-kyc-type"
                  />
                </div>
              </div>
              <div class="flex items-end pb-2">
                <label for="ops-kyc-frro" class="relative inline-flex cursor-pointer items-center gap-2.5 text-xs text-[#1C1917]">
                  <input
                    id="ops-kyc-frro"
                    type="checkbox"
                    [(ngModel)]="foreignNational"
                    name="foreignNational"
                    class="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                  />
                  <span class="pointer-events-none flex h-4 w-4 shrink-0 items-center justify-center rounded border border-[#D6CDC0] bg-[#FAF8F5] transition peer-focus-visible:ring-2 peer-focus-visible:ring-[#1F3A32] peer-checked:border-[#1F3A32] peer-checked:bg-[#1F3A32] peer-checked:[&_svg]:opacity-100">
                    <svg class="h-3 w-3 text-[#FAF8F5] opacity-0 transition-opacity" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                  </span>
                  <span class="pointer-events-none">Foreign National</span>
                </label>
              </div>
            </div>
            <app-luxury-file-dropzone
              inputId="ops-kyc-file"
              label="ID Document Photo / PDF"
              accept="image/*,application/pdf"
              hint="Drag & drop guest ID or choose a photo/PDF."
              browseLabel="Choose ID File"
              inputTestId="ops-kyc-file"
              [selectedFile]="selectedFile()"
              (fileSelected)="selectedFile.set($event)"
            />
            <div class="flex flex-wrap gap-3 pt-1">
              <button mat-stroked-button type="submit" [disabled]="!selectedFile() || busy()" class="!rounded-full">Upload KYC ID</button>
              <button
                mat-flat-button
                color="primary"
                type="button"
                (click)="completeCheckin()"
                [disabled]="busy() || b.status !== 'CONFIRMED'"
                data-testid="ops-mark-checkin-btn"
                class="!rounded-full"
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
  readonly kycIdOptions: LuxurySelectOption<GuestIdType>[] = [
    { value: 'AADHAAR', label: 'Aadhaar' },
    { value: 'PASSPORT', label: 'Passport' },
    { value: 'DRIVING_LICENSE', label: 'Driving License' },
    { value: 'VOTER_ID', label: 'Voter ID' },
  ];
  foreignNational = false;

  constructor() {
    effect(() => {
      this.bookingCode();
      untracked(() => {
        this.detail.set(null);
        this.signedUrlInfo.set(null);
        this.statusMsg.set(null);
        this.errorMsg.set(null);
        this.guestName = '';
        this.loadDetail();
      });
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
