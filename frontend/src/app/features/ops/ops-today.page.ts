import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { Router, RouterLink } from '@angular/router';
import {
  AuthStateService,
  OpsTodayResponse,
  ToastService,
  parseProblemError,
  todayLocalIso,
} from '@homestay/shared-models';
import { OpsApiService } from './ops-api.service';
import { OpsOfflineQueueService } from './ops-offline-queue.service';

@Component({
  selector: 'app-ops-today',
  imports: [FormsModule, MatCardModule, MatButtonModule, RouterLink],
  template: `
    <div class="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <div class="flex flex-wrap items-end justify-between gap-3 border-b border-[#E7E0D6] pb-4">
        <div>
          <p class="eyebrow-luxury text-[#B4653E]">Field Roster &amp; Kitchen Order Ticket</p>
          <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917]">Today's Operations</h1>
          <p class="mt-0.5 text-xs text-[#57534E]">Arrivals, departures &amp; Kitchen Order Ticket headcounts.</p>
        </div>
        <div class="flex items-center gap-2">
          <label for="ops-date-input" class="sr-only">Roster Date</label>
          <input
            id="ops-date-input"
            type="date"
            [(ngModel)]="selectedDate"
            (ngModelChange)="loadToday()"
            class="luxury-input tabular-nums px-3 py-1.5 text-xs"
          />
          <button mat-stroked-button type="button" (click)="logout()" class="!rounded-full">Sign Out</button>
        </div>
      </div>

      @if (offlineQueue.queuedCount() > 0) {
        <div class="flex items-center justify-between rounded-2xl border border-[#B45309]/30 bg-[#FEF3C7] px-4 py-2.5 text-xs text-[#B45309]">
          <span class="font-medium">{{ offlineQueue.queuedCount() }} upload(s) queued offline</span>
          <button
            type="button"
            (click)="syncQueue()"
            [disabled]="offlineQueue.syncing()"
            data-testid="ops-sync-queue-btn"
            class="rounded-full bg-[#1F3A32] px-3.5 py-1 font-semibold text-[#FAF8F5]"
          >
            {{ offlineQueue.syncing() ? 'Syncing...' : 'Sync Now' }}
          </button>
        </div>
      }

      @if (usingCache()) {
        <div class="rounded-2xl border border-[#E7E0D6] bg-[#F2ECE4] px-4 py-2.5 text-xs font-medium text-[#57534E]" data-testid="ops-cached-roster-notice">
          Displaying offline-cached roster snapshot.
        </div>
      }

      @if (errorMsg()) {
        <div class="rounded-2xl border border-[#B91C1C]/30 bg-red-50/80 px-4 py-3 text-xs text-[#B91C1C]" role="alert">{{ errorMsg() }}</div>
      }

      @if (loading()) {
        <div class="space-y-3">
          <div class="h-24 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          <div class="h-32 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
        </div>
      } @else if (roster(); as r) {
        <mat-card class="luxury-card p-5" data-testid="ops-meal-headcounts">
          <div class="flex items-center justify-between">
            <h2 class="eyebrow-luxury text-[#B4653E]">KOT Meal Headcounts ({{ r.date }})</h2>
          </div>
          <div class="mt-3 grid grid-cols-5 gap-2 text-center">
            <div class="rounded-xl border border-[#15803D]/20 bg-emerald-50/70 p-2.5">
              <p class="text-[11px] font-medium text-[#15803D]">Veg</p>
              <p class="tabular-nums font-display text-2xl font-semibold text-[#15803D]">{{ r.mealHeadcounts.vegAdults }}</p>
            </div>
            <div class="rounded-xl border border-[#B4653E]/25 bg-[#FAF8F5] p-2.5">
              <p class="text-[11px] font-medium text-[#B4653E]">Non-Veg</p>
              <p class="tabular-nums font-display text-2xl font-semibold text-[#B4653E]">{{ r.mealHeadcounts.nonVegAdults }}</p>
            </div>
            <div class="rounded-xl border border-[#128C7E]/25 bg-[#FAF8F5] p-2.5">
              <p class="text-[11px] font-medium text-[#128C7E]">Jain</p>
              <p class="tabular-nums font-display text-2xl font-semibold text-[#128C7E]">{{ r.mealHeadcounts.jainAdults }}</p>
            </div>
            <div class="rounded-xl border border-[#B45309]/25 bg-[#FEF3C7]/60 p-2.5">
              <p class="text-[11px] font-medium text-[#B45309]">Kids</p>
              <p class="tabular-nums font-display text-2xl font-semibold text-[#B45309]">{{ r.mealHeadcounts.children }}</p>
            </div>
            <div class="rounded-xl border border-[#1F3A32]/25 bg-[#F2ECE4] p-2.5">
              <p class="text-[11px] font-medium text-[#1F3A32]">Total</p>
              <p class="tabular-nums font-display text-2xl font-semibold text-[#1F3A32]">{{ r.mealHeadcounts.totalMealGuests }}</p>
            </div>
          </div>
        </mat-card>

        <mat-card class="luxury-card p-5">
          <h2 class="font-display text-xl font-semibold text-[#1C1917]">Arrivals ({{ r.arrivals.length }})</h2>
          <div class="mt-3 space-y-3">
            @for (a of r.arrivals; track a.bookingCode) {
              <div class="rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-3.5" data-testid="ops-arrival-card">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p class="font-semibold text-[#1C1917]">{{ a.guestName }} · <span class="tabular-nums">{{ a.bookingCode }}</span></p>
                    <p class="text-xs text-[#57534E]">{{ a.propertyName }} ({{ a.unitName }})</p>
                    <p class="mt-1 text-xs text-[#57534E]">
                      {{ a.adults }} adults, {{ a.children }} kids · Meal: {{ a.mealPlanName || 'Room Only' }} · KYC: <span class="tabular-nums font-medium">{{ a.verifiedKycCount }}/{{ a.kycCount }}</span> verified
                    </p>
                  </div>
                  <a
                    [routerLink]="['/ops/checkin', a.bookingCode]"
                    data-testid="ops-checkin-link"
                    class="rounded-full bg-[#1F3A32] px-4 py-1.5 text-xs font-semibold text-[#FAF8F5] transition hover:bg-[#162B25]"
                  >
                    Check-In
                  </a>
                </div>
              </div>
            } @empty {
              <p class="text-xs text-[#57534E]">No arrivals scheduled for {{ r.date }}.</p>
            }
          </div>
        </mat-card>

        <mat-card class="luxury-card p-5">
          <h2 class="font-display text-xl font-semibold text-[#1C1917]">Departures ({{ r.departures.length }})</h2>
          <div class="mt-3 space-y-3">
            @for (d of r.departures; track d.bookingCode) {
              <div class="rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-3.5" data-testid="ops-departure-card">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p class="font-semibold text-[#1C1917]">{{ d.guestName }} · <span class="tabular-nums">{{ d.bookingCode }}</span></p>
                    <p class="text-xs text-[#57534E]">{{ d.propertyName }} ({{ d.unitName }}) · {{ d.status }}</p>
                  </div>
                  <a
                    [routerLink]="['/ops/checkout', d.bookingCode]"
                    data-testid="ops-checkout-link"
                    class="rounded-full border border-[#E7E0D6] bg-white px-4 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:border-[#1F3A32]"
                  >
                    Inspection
                  </a>
                </div>
              </div>
            } @empty {
              <p class="text-xs text-[#57534E]">No departures scheduled for {{ r.date }}.</p>
            }
          </div>
        </mat-card>
      }
    </div>
  `,
})
export class OpsTodayPageComponent implements OnInit {
  private readonly api = inject(OpsApiService);
  private readonly auth = inject(AuthStateService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  readonly offlineQueue = inject(OpsOfflineQueueService);

  readonly loading = signal(true);
  readonly roster = signal<OpsTodayResponse | null>(null);
  readonly usingCache = signal(false);
  readonly errorMsg = signal<string | null>(null);
  selectedDate = todayLocalIso();

  ngOnInit(): void {
    this.loadToday();
  }

  loadToday(): void {
    this.loading.set(true);
    this.errorMsg.set(null);
    this.api.getToday(this.selectedDate).subscribe({
      next: (res) => {
        this.roster.set(res);
        this.usingCache.set(false);
        this.loading.set(false);
        this.offlineQueue.cacheTodayRoster(res);
      },
      error: (err) => {
        this.loading.set(false);
        const cached = this.offlineQueue.readCachedTodayRoster(this.selectedDate);
        if (cached) {
          this.roster.set(cached);
          this.usingCache.set(true);
        } else {
          this.errorMsg.set(parseProblemError(err, 'Unable to load daily roster').message);
        }
      },
    });
  }

  async syncQueue(): Promise<void> {
    await this.offlineQueue.flushQueue();
    this.toast.success('Offline uploads synchronized.');
    this.loadToday();
  }

  logout(): void {
    this.offlineQueue.clearAllLocalData();
    this.auth.logout().subscribe({
      next: () => void this.router.navigate(['/login']),
      error: () => {
        this.auth.clearSession();
        void this.router.navigate(['/login']);
      },
    });
  }
}
