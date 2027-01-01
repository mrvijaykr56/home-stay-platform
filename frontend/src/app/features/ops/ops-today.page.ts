import { Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { Router, RouterLink } from '@angular/router';
import {
  AuthStateService,
  OpsTodayResponse,
  ToastService,
  formatStayDateLabel,
  parseProblemError,
  todayLocalIso,
} from '@homestay/shared-models';
import { OpsApiService } from './ops-api.service';
import { OpsOfflineQueueService } from './ops-offline-queue.service';
import { GuestAvailabilityCalendarComponent } from '../guest/components/guest-availability-calendar.component';

@Component({
  selector: 'app-ops-today',
  imports: [MatCardModule, MatButtonModule, RouterLink, GuestAvailabilityCalendarComponent],
  template: `
    <div class="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <div class="flex flex-wrap items-end justify-between gap-3 border-b border-[#E7E0D6] pb-4">
        <div>
          <p class="eyebrow-luxury text-[#9A4E2A]">Field Roster &amp; Kitchen Order Ticket</p>
          <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917]">Today's Operations</h1>
          <p class="mt-0.5 text-xs text-[#57534E]">Arrivals, departures &amp; Kitchen Order Ticket headcounts.</p>
        </div>
        <div class="flex items-center gap-2">
          <button
            id="ops-date-input"
            type="button"
            (click)="calendarOpen.set(true)"
            data-testid="ops-date-btn"
            class="tabular-nums inline-flex items-center gap-1.5 rounded-full border border-[#E7E0D6] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] transition hover:border-[#1F3A32]"
          >
            <svg class="h-3.5 w-3.5 text-[#1F3A32]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
            </svg>
            <span>{{ formatRosterDate(selectedDate) }}</span>
          </button>
          <button mat-stroked-button type="button" (click)="logout()" class="!rounded-full">Sign Out</button>
        </div>
      </div>

      <app-guest-availability-calendar
        [(open)]="calendarOpen"
        [singleDate]="selectedDate"
        mode="single"
        [allowPast]="true"
        [maxMonthsAhead]="60"
        (dateSelected)="onRosterDateSelected($event)"
      />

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
            <h2 class="eyebrow-luxury text-[#9A4E2A]">KOT Meal Headcounts ({{ r.date }})</h2>
          </div>
          <div class="mt-3 grid grid-cols-2 gap-2.5 text-center sm:grid-cols-5">
            <div class="rounded-xl border border-[#166534]/20 bg-emerald-50/70 p-3">
              <p class="text-[11px] font-medium text-[#166534]">Veg</p>
              <p class="tabular-nums font-display text-2xl font-semibold text-[#166534]">{{ r.mealHeadcounts.vegAdults }}</p>
            </div>
            <div class="rounded-xl border border-[#9A4E2A]/25 bg-[#FAF8F5] p-3">
              <p class="text-[11px] font-medium text-[#9A4E2A]">Non-Veg</p>
              <p class="tabular-nums font-display text-2xl font-semibold text-[#9A4E2A]">{{ r.mealHeadcounts.nonVegAdults }}</p>
            </div>
            <div class="rounded-xl border border-[#0D6B61]/25 bg-[#FAF8F5] p-3">
              <p class="text-[11px] font-medium text-[#0D6B61]">Jain</p>
              <p class="tabular-nums font-display text-2xl font-semibold text-[#0D6B61]">{{ r.mealHeadcounts.jainAdults }}</p>
            </div>
            <div class="rounded-xl border border-[#B45309]/25 bg-[#FEF3C7]/60 p-3">
              <p class="text-[11px] font-medium text-[#B45309]">Kids</p>
              <p class="tabular-nums font-display text-2xl font-semibold text-[#B45309]">{{ r.mealHeadcounts.children }}</p>
            </div>
            <div class="col-span-2 rounded-xl border border-[#1F3A32]/25 bg-[#F2ECE4] p-3 sm:col-span-1">
              <p class="text-[11px] font-medium text-[#1F3A32]">Total</p>
              <p class="tabular-nums font-display text-2xl font-semibold text-[#1F3A32]">{{ r.mealHeadcounts.totalMealGuests }}</p>
            </div>
          </div>
        </mat-card>

        <mat-card class="luxury-card p-5">
          <div class="flex items-center justify-between border-b border-[#E7E0D6] pb-3">
            <h2 class="font-display text-xl font-semibold text-[#1C1917]">Arrivals ({{ r.arrivals.length }})</h2>
            <span class="eyebrow-luxury text-[10px]">Ready for Check-In</span>
          </div>
          <div class="mt-3 space-y-3">
            @for (a of r.arrivals; track a.bookingCode) {
              <div class="rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-4 transition hover:border-[#1F3A32]/40" data-testid="ops-arrival-card">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <p class="font-semibold text-[#1C1917]">{{ a.guestName }} · <span class="tabular-nums">{{ a.bookingCode }}</span></p>
                      <span
                        class="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        [class.bg-emerald-50]="a.kycCount > 0 && a.verifiedKycCount === a.kycCount"
                        [class.text-[#166534]]="a.kycCount > 0 && a.verifiedKycCount === a.kycCount"
                        [class.bg-[#FEF3C7]]="!(a.kycCount > 0 && a.verifiedKycCount === a.kycCount)"
                        [class.text-[#B45309]]="!(a.kycCount > 0 && a.verifiedKycCount === a.kycCount)"
                      >
                        KYC {{ a.verifiedKycCount }}/{{ a.kycCount }}
                      </span>
                    </div>
                    <p class="mt-0.5 text-xs text-[#57534E]">{{ a.propertyName }} ({{ a.unitName }})</p>
                    <p class="mt-1 text-xs text-[#57534E]">
                      {{ a.adults }} adults, {{ a.children }} kids · Meal: <strong class="font-medium text-[#1C1917]">{{ a.mealPlanName || 'Room Only' }}</strong>
                    </p>
                  </div>
                  <a
                    [routerLink]="['/ops/checkin', a.bookingCode]"
                    data-testid="ops-checkin-link"
                    class="luxury-btn-primary px-4 py-2 text-xs"
                  >
                    Check-In
                  </a>
                </div>
              </div>
            } @empty {
              <p class="py-2 text-xs text-[#57534E]">No arrivals scheduled for {{ r.date }}.</p>
            }
          </div>
        </mat-card>

        <mat-card class="luxury-card p-5">
          <div class="flex items-center justify-between border-b border-[#E7E0D6] pb-3">
            <h2 class="font-display text-xl font-semibold text-[#1C1917]">Departures ({{ r.departures.length }})</h2>
            <span class="eyebrow-luxury text-[10px]">Turnaround</span>
          </div>
          <div class="mt-3 space-y-3">
            @for (d of r.departures; track d.bookingCode) {
              <div class="rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] p-4 transition hover:border-[#1F3A32]/40" data-testid="ops-departure-card">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <p class="font-semibold text-[#1C1917]">{{ d.guestName }} · <span class="tabular-nums">{{ d.bookingCode }}</span></p>
                      <span class="rounded-full bg-[#F2ECE4] px-2 py-0.5 text-[10px] font-semibold text-[#1F3A32]">{{ d.status }}</span>
                    </div>
                    <p class="mt-0.5 text-xs text-[#57534E]">{{ d.propertyName }} ({{ d.unitName }})</p>
                  </div>
                  <a
                    [routerLink]="['/ops/checkout', d.bookingCode]"
                    data-testid="ops-checkout-link"
                    class="luxury-btn-secondary"
                  >
                    Inspection
                  </a>
                </div>
              </div>
            } @empty {
              <p class="py-2 text-xs text-[#57534E]">No departures scheduled for {{ r.date }}.</p>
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
  readonly calendarOpen = signal(false);
  readonly errorMsg = signal<string | null>(null);
  selectedDate = todayLocalIso();

  formatRosterDate(iso: string): string {
    return formatStayDateLabel(iso, 'Today');
  }

  onRosterDateSelected(dateIso: string): void {
    this.selectedDate = dateIso || todayLocalIso();
    this.loadToday();
  }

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
      next: () => void this.router.navigate(['/partner/login']),
      error: () => {
        this.auth.clearSession();
        void this.router.navigate(['/partner/login']);
      },
    });
  }
}
