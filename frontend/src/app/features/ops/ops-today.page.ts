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
    <div class="mx-auto max-w-2xl space-y-4 p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 class="text-xl font-semibold text-slate-900">Today's Operations</h1>
          <p class="text-xs text-slate-600">Arrivals, departures &amp; Kitchen Order Ticket headcounts.</p>
        </div>
        <div class="flex items-center gap-2">
          <label for="ops-date-input" class="sr-only">Roster Date</label>
          <input
            id="ops-date-input"
            type="date"
            [(ngModel)]="selectedDate"
            (ngModelChange)="loadToday()"
            class="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <button mat-stroked-button type="button" (click)="logout()">Sign Out</button>
        </div>
      </div>

      @if (offlineQueue.queuedCount() > 0) {
        <div class="flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>{{ offlineQueue.queuedCount() }} upload(s) queued offline</span>
          <button
            type="button"
            (click)="syncQueue()"
            [disabled]="offlineQueue.syncing()"
            data-testid="ops-sync-queue-btn"
            class="rounded bg-amber-800 px-2.5 py-1 font-semibold text-white"
          >
            {{ offlineQueue.syncing() ? 'Syncing...' : 'Sync Now' }}
          </button>
        </div>
      }

      @if (usingCache()) {
        <div class="rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-700" data-testid="ops-cached-roster-notice">
          Displaying offline-cached roster snapshot.
        </div>
      }

      @if (errorMsg()) {
        <div class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">{{ errorMsg() }}</div>
      }

      @if (loading()) {
        <div class="space-y-3">
          <div class="h-24 animate-pulse rounded-xl bg-slate-200"></div>
          <div class="h-32 animate-pulse rounded-xl bg-slate-200"></div>
        </div>
      } @else if (roster(); as r) {
        <mat-card class="p-4" data-testid="ops-meal-headcounts">
          <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-700">KOT Meal Headcounts ({{ r.date }})</h2>
          <div class="mt-3 grid grid-cols-5 gap-2 text-center">
            <div class="rounded-lg bg-emerald-50 p-2">
              <p class="text-[11px] text-emerald-700">Veg</p>
              <p class="text-lg font-bold text-emerald-900">{{ r.mealHeadcounts.vegAdults }}</p>
            </div>
            <div class="rounded-lg bg-rose-50 p-2">
              <p class="text-[11px] text-rose-700">Non-Veg</p>
              <p class="text-lg font-bold text-rose-900">{{ r.mealHeadcounts.nonVegAdults }}</p>
            </div>
            <div class="rounded-lg bg-teal-50 p-2">
              <p class="text-[11px] text-teal-700">Jain</p>
              <p class="text-lg font-bold text-teal-900">{{ r.mealHeadcounts.jainAdults }}</p>
            </div>
            <div class="rounded-lg bg-amber-50 p-2">
              <p class="text-[11px] text-amber-700">Kids</p>
              <p class="text-lg font-bold text-amber-900">{{ r.mealHeadcounts.children }}</p>
            </div>
            <div class="rounded-lg bg-slate-100 p-2">
              <p class="text-[11px] text-slate-700">Total</p>
              <p class="text-lg font-bold text-slate-900">{{ r.mealHeadcounts.totalMealGuests }}</p>
            </div>
          </div>
        </mat-card>

        <mat-card class="p-4">
          <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-700">Arrivals ({{ r.arrivals.length }})</h2>
          <div class="mt-3 space-y-3">
            @for (a of r.arrivals; track a.bookingCode) {
              <div class="rounded-lg border border-slate-200 p-3" data-testid="ops-arrival-card">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <p class="font-semibold text-slate-900">{{ a.guestName }} · {{ a.bookingCode }}</p>
                    <p class="text-xs text-slate-600">{{ a.propertyName }} ({{ a.unitName }})</p>
                    <p class="mt-1 text-xs text-slate-500">
                      {{ a.adults }} adults, {{ a.children }} kids · Meal: {{ a.mealPlanName || 'Room Only' }} · KYC: {{ a.verifiedKycCount }}/{{ a.kycCount }} verified
                    </p>
                  </div>
                  <a
                    [routerLink]="['/ops/checkin', a.bookingCode]"
                    data-testid="ops-checkin-link"
                    class="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Check-In
                  </a>
                </div>
              </div>
            } @empty {
              <p class="text-xs text-slate-500">No arrivals scheduled for {{ r.date }}.</p>
            }
          </div>
        </mat-card>

        <mat-card class="p-4">
          <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-700">Departures ({{ r.departures.length }})</h2>
          <div class="mt-3 space-y-3">
            @for (d of r.departures; track d.bookingCode) {
              <div class="rounded-lg border border-slate-200 p-3" data-testid="ops-departure-card">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <p class="font-semibold text-slate-900">{{ d.guestName }} · {{ d.bookingCode }}</p>
                    <p class="text-xs text-slate-600">{{ d.propertyName }} ({{ d.unitName }}) · {{ d.status }}</p>
                  </div>
                  <a
                    [routerLink]="['/ops/checkout', d.bookingCode]"
                    data-testid="ops-checkout-link"
                    class="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800"
                  >
                    Inspection
                  </a>
                </div>
              </div>
            } @empty {
              <p class="text-xs text-slate-500">No departures scheduled for {{ r.date }}.</p>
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
