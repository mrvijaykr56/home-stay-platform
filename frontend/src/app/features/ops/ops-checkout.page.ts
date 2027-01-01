import { isPlatformBrowser } from '@angular/common';
import { Component, PLATFORM_ID, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { RouterLink } from '@angular/router';
import {
  OpsBookingDetailResponse,
  OpsSignedUrlResponse,
  ToastService,
  parseProblemError,
} from '@homestay/shared-models';
import { OpsApiService } from './ops-api.service';
import { OpsOfflineQueueService } from './ops-offline-queue.service';
import { GuestNumberStepperComponent } from '../guest/components/guest-number-stepper.component';
import { LuxuryFileDropzoneComponent } from '../../shared/ui/luxury-file-dropzone.component';

@Component({
  selector: 'app-ops-checkout',
  imports: [
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatCheckboxModule,
    RouterLink,
    GuestNumberStepperComponent,
    LuxuryFileDropzoneComponent,
  ],
  template: `
    <div class="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <a routerLink="/ops/today" class="inline-block text-xs font-semibold text-[#1F3A32] hover:underline">← Back to Today</a>

      @if (statusMsg()) {
        <div class="rounded-2xl border border-[#166534]/25 bg-emerald-50/80 p-3.5 text-xs font-medium text-[#166534]">{{ statusMsg() }}</div>
      }
      @if (errorMsg()) {
        <div class="rounded-2xl border border-[#B91C1C]/30 bg-red-50/80 p-3.5 text-xs font-medium text-[#B91C1C]" role="alert">{{ errorMsg() }}</div>
      }

      @if (detail(); as b) {
        <mat-card class="luxury-card p-4">
          <p class="text-xs text-[#57534E]">
            {{ b.propertyName }} · {{ b.unitName }} · <strong class="text-[#1C1917]">{{ b.guestName }}</strong> · Status:
            <span class="ml-1 rounded-full bg-[#F2ECE4] px-2.5 py-0.5 text-[11px] font-semibold text-[#1F3A32]">{{ b.status }}</span>
          </p>
        </mat-card>

        @if ((b.inspectionPhotos?.length ?? 0) > 0) {
          <mat-card class="luxury-card p-5">
            <h2 class="font-display text-xl font-semibold text-[#1C1917]">Uploaded Inspection Photos ({{ b.inspectionPhotos!.length }})</h2>
            <div class="mt-3 space-y-2">
              @for (p of b.inspectionPhotos!; track p.photoId ?? p.objectKey) {
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-2.5 text-xs">
                  <span class="truncate font-mono text-[#57534E]">{{ p.objectKey }}</span>
                  @if (p.photoId) {
                    <button
                      mat-stroked-button
                      type="button"
                      (click)="fetchInspectionSignedUrl(p.photoId)"
                      data-testid="ops-insp-signed-url-btn"
                      class="!rounded-full"
                    >
                      5-min Signed URL
                    </button>
                  }
                </div>
              }
            </div>
            @if (photoSignedUrl(); as psig) {
              <div class="mt-3 rounded-xl border border-[#E7E0D6] bg-[#F2ECE4]/70 p-3 text-[11px] text-[#1C1917]" data-testid="ops-insp-signed-url-box">
                <p class="font-semibold">Inspection Photo URL (Expires in {{ psig.expiresInSeconds }}s):</p>
                <a [href]="psig.url" target="_blank" rel="noopener noreferrer" class="mt-1 inline-block break-all font-mono text-[#1F3A32] underline">
                  {{ psig.url }}
                </a>
              </div>
            }
          </mat-card>
        }
      }

      <mat-card class="luxury-card p-5">
        <p class="eyebrow-luxury text-[#9A4E2A]">Turnaround Readiness</p>
        <h1 class="tabular-nums mt-1 font-display text-2xl font-semibold text-[#1C1917]">Checkout Inspection: {{ bookingCode() }}</h1>
        <form (ngSubmit)="submitCheckout()" class="mt-4 space-y-3 text-sm">
          <div class="flex flex-col gap-2">
            <mat-checkbox [(ngModel)]="form.roomCleaned" name="roomCleaned">All suites inspected &amp; housekeeping cleared</mat-checkbox>
            <mat-checkbox [(ngModel)]="form.poolChecked" name="poolChecked">Pool, deck &amp; outdoor electronics checked</mat-checkbox>
            <mat-checkbox [(ngModel)]="form.keysReturned" name="keysReturned">All Villa keys &amp; gate fobs returned</mat-checkbox>
          </div>
          <div class="w-44">
            <app-guest-number-stepper
              [(value)]="form.linenCount"
              [min]="0"
              [max]="50"
              label="Fresh Linen Sets Count"
              ariaLabel="Fresh Linen Sets Count"
              inputId="ops-linen-count"
              name="linenCount"
              inputTestId="ops-linen-count"
            />
          </div>
          <mat-checkbox [(ngModel)]="form.damageReported" name="damageReported">Report property damage / security deposit hold</mat-checkbox>
          <div>
            <label for="ops-damage-notes" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Turnover / Damage Notes</label>
            <textarea id="ops-damage-notes" rows="2" [(ngModel)]="form.damageNotes" name="damageNotes" class="luxury-input mt-1 w-full px-3 py-1.5 text-sm"></textarea>
          </div>
          <div class="space-y-2.5">
            <app-luxury-file-dropzone
              inputId="ops-insp-photo"
              label="Inspection Photo (Offline Queue Supported)"
              accept="image/*"
              hint="Drag & drop inspection photo or select from device."
              browseLabel="Choose Photo"
              inputTestId="ops-insp-photo"
              [selectedFile]="photoFile()"
              (fileSelected)="photoFile.set($event)"
            />
            <button mat-stroked-button type="button" (click)="uploadPhoto()" [disabled]="!photoFile()" class="!rounded-full">
              Upload Inspection Photo
            </button>
          </div>

          <button
            mat-flat-button
            color="primary"
            type="submit"
            [disabled]="busy()"
            data-testid="ops-mark-checkout-btn"
            class="min-h-11 w-full !rounded-full"
          >
            Complete Checkout Inspection
          </button>
        </form>
      </mat-card>
    </div>
  `,
})
export class OpsCheckoutPageComponent {
  private readonly api = inject(OpsApiService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly toast = inject(ToastService);
  readonly offlineQueue = inject(OpsOfflineQueueService);

  readonly bookingCode = input.required<string>();
  readonly detail = signal<OpsBookingDetailResponse | null>(null);
  readonly photoSignedUrl = signal<OpsSignedUrlResponse | null>(null);
  readonly photoFile = signal<File | null>(null);
  readonly busy = signal(false);
  readonly statusMsg = signal<string | null>(null);
  readonly errorMsg = signal<string | null>(null);

  form = {
    roomCleaned: true,
    poolChecked: true,
    keysReturned: true,
    linenCount: 4,
    damageReported: false,
    damageNotes: '',
  };

  constructor() {
    effect(() => {
      this.bookingCode();
      untracked(() => {
        this.detail.set(null);
        this.photoSignedUrl.set(null);
        this.statusMsg.set(null);
        this.errorMsg.set(null);
        this.loadDetail();
      });
    });
  }

  loadDetail(): void {
    this.api.getBookingDetail(this.bookingCode()).subscribe({
      next: (res) => this.detail.set(res),
      error: (err) => this.errorMsg.set(parseProblemError(err, 'Failed loading booking details').message),
    });
  }

  fetchInspectionSignedUrl(photoId: string): void {
    this.api.getInspectionPhotoSignedUrl(photoId).subscribe({
      next: (res) => this.photoSignedUrl.set(res),
      error: (err) => this.errorMsg.set(parseProblemError(err, 'Failed loading inspection photo signed URL').message),
    });
  }

  onPhotoSelected(event: Event): void {
    const inp = event.target as HTMLInputElement;
    this.photoFile.set(inp.files?.[0] ?? null);
  }

  async uploadPhoto(): Promise<void> {
    const file = this.photoFile();
    if (!file) return;
    if (isPlatformBrowser(this.platformId) && !navigator.onLine) {
      await this.offlineQueue.enqueueFile('INSPECTION_PHOTO', this.bookingCode(), file);
      this.statusMsg.set('Offline: inspection photo queued for background upload.');
      this.photoFile.set(null);
      return;
    }
    this.api.uploadInspectionPhoto(this.bookingCode(), file).subscribe({
      next: () => {
        this.photoFile.set(null);
        this.statusMsg.set('Inspection photo uploaded to private vault.');
        this.toast.success('Inspection photo uploaded.');
        this.loadDetail();
      },
      error: async (err) => {
        if (err?.status === 0) {
          await this.offlineQueue.enqueueFile('INSPECTION_PHOTO', this.bookingCode(), file);
          this.statusMsg.set('Network interrupted: inspection photo queued for sync.');
          return;
        }
        this.errorMsg.set(parseProblemError(err, 'Photo upload failed').message);
      },
    });
  }

  submitCheckout(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.errorMsg.set(null);
    this.api.markCheckedOut(this.bookingCode(), this.form).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.detail.set(res);
        this.statusMsg.set('Checkout completed (status: COMPLETED).');
        this.toast.success('Checkout completed.');
      },
      error: (err) => {
        this.busy.set(false);
        this.errorMsg.set(parseProblemError(err, 'Checkout failed').message);
      },
    });
  }
}
