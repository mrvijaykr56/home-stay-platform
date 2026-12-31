import { isPlatformBrowser } from '@angular/common';
import { Component, PLATFORM_ID, effect, inject, input, signal } from '@angular/core';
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

@Component({
  selector: 'app-ops-checkout',
  imports: [FormsModule, MatCardModule, MatButtonModule, MatCheckboxModule, RouterLink],
  template: `
    <div class="mx-auto max-w-2xl space-y-4 p-4">
      <a routerLink="/ops/today" class="text-xs font-semibold text-slate-700">← Back to Today</a>

      @if (statusMsg()) {
        <div class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{{ statusMsg() }}</div>
      }
      @if (errorMsg()) {
        <div class="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700" role="alert">{{ errorMsg() }}</div>
      }

      @if (detail(); as b) {
        <mat-card class="p-4">
          <p class="text-xs text-slate-600">{{ b.propertyName }} · {{ b.unitName }} · {{ b.guestName }} · Status: <strong>{{ b.status }}</strong></p>
        </mat-card>

        @if ((b.inspectionPhotos?.length ?? 0) > 0) {
          <mat-card class="p-4">
            <h2 class="text-sm font-semibold text-slate-800">Uploaded Inspection Photos ({{ b.inspectionPhotos!.length }})</h2>
            <div class="mt-2 space-y-2">
              @for (p of b.inspectionPhotos!; track p.photoId ?? p.objectKey) {
                <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-xs">
                  <span class="truncate font-mono text-slate-700">{{ p.objectKey }}</span>
                  @if (p.photoId) {
                    <button
                      mat-stroked-button
                      type="button"
                      (click)="fetchInspectionSignedUrl(p.photoId)"
                      data-testid="ops-insp-signed-url-btn"
                    >
                      5-min Signed URL
                    </button>
                  }
                </div>
              }
            </div>
            @if (photoSignedUrl(); as psig) {
              <div class="mt-3 rounded-lg bg-slate-100 p-3 text-[11px] text-slate-700" data-testid="ops-insp-signed-url-box">
                <p class="font-semibold">Inspection Photo URL (Expires in {{ psig.expiresInSeconds }}s):</p>
                <a [href]="psig.url" target="_blank" rel="noopener noreferrer" class="mt-1 inline-block break-all font-mono text-sky-700 underline">
                  {{ psig.url }}
                </a>
              </div>
            }
          </mat-card>
        }
      }

      <mat-card class="p-4">
        <h1 class="text-lg font-semibold text-slate-900">Checkout Inspection: {{ bookingCode() }}</h1>
        <form (ngSubmit)="submitCheckout()" class="mt-4 space-y-3 text-sm">
          <div class="flex flex-col gap-2">
            <mat-checkbox [(ngModel)]="form.roomCleaned" name="roomCleaned">All suites inspected &amp; housekeeping cleared</mat-checkbox>
            <mat-checkbox [(ngModel)]="form.poolChecked" name="poolChecked">Pool, deck &amp; outdoor electronics checked</mat-checkbox>
            <mat-checkbox [(ngModel)]="form.keysReturned" name="keysReturned">All Villa keys &amp; gate fobs returned</mat-checkbox>
          </div>
          <div>
            <label for="ops-linen-count" class="block text-[11px] font-semibold uppercase text-slate-500">Fresh Linen Sets Count</label>
            <input id="ops-linen-count" type="number" min="0" [(ngModel)]="form.linenCount" name="linenCount" class="mt-1 w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          </div>
          <mat-checkbox [(ngModel)]="form.damageReported" name="damageReported">Report property damage / security deposit hold</mat-checkbox>
          <div>
            <label for="ops-damage-notes" class="block text-[11px] font-semibold uppercase text-slate-500">Turnover / Damage Notes</label>
            <textarea id="ops-damage-notes" rows="2" [(ngModel)]="form.damageNotes" name="damageNotes" class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"></textarea>
          </div>
          <div>
            <label for="ops-insp-photo" class="block text-[11px] font-semibold uppercase text-slate-500">Inspection Photo (Offline Queue Supported)</label>
            <input id="ops-insp-photo" type="file" accept="image/*" (change)="onPhotoSelected($event)" class="mt-1 block w-full text-xs" />
            <button mat-stroked-button type="button" (click)="uploadPhoto()" [disabled]="!photoFile()" class="mt-2">
              Upload Inspection Photo
            </button>
          </div>

          <button
            mat-flat-button
            color="primary"
            type="submit"
            [disabled]="busy()"
            data-testid="ops-mark-checkout-btn"
            class="w-full"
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
      this.detail.set(null);
      this.photoSignedUrl.set(null);
      this.statusMsg.set(null);
      this.errorMsg.set(null);
      this.loadDetail();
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
