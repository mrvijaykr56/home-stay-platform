import { Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { InrCurrencyPipe, OwnerDashboardResponse, parseProblemError } from '@homestay/shared-models';
import { OwnerApiService } from './owner-api.service';
import { OwnerNavComponent } from './owner-nav.component';

@Component({
  selector: 'app-owner-dashboard',
  imports: [OwnerNavComponent, MatCardModule, MatButtonModule, RouterLink, InrCurrencyPipe],
  template: `
    <div class="mx-auto max-w-6xl p-4 sm:p-6">
      <app-owner-nav />

      @if (errorMsg()) {
        <div class="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{{ errorMsg() }}</div>
      }

      @if (loading()) {
        <div class="grid gap-4 sm:grid-cols-4">
          <div class="h-24 animate-pulse rounded-xl bg-stone-200"></div>
          <div class="h-24 animate-pulse rounded-xl bg-stone-200"></div>
          <div class="h-24 animate-pulse rounded-xl bg-stone-200"></div>
          <div class="h-24 animate-pulse rounded-xl bg-stone-200"></div>
        </div>
      } @else if (dashboard(); as d) {
        <div class="mb-6">
          <h1 class="text-2xl font-semibold text-stone-900">Welcome, {{ d.ownerName }}</h1>
          <p class="text-sm text-stone-600">Live 30-day portfolio occupancy and net owner settlement metrics.</p>
        </div>

        <div class="grid gap-4 sm:grid-cols-4">
          <mat-card class="p-4">
            <span class="text-xs uppercase text-stone-500">Live Occupancy (30d)</span>
            <p class="mt-2 text-2xl font-semibold text-stone-900" data-testid="owner-occupancy-pct">{{ d.occupancyPct }}%</p>
          </mat-card>
          <mat-card class="p-4">
            <span class="text-xs uppercase text-stone-500">MTD Net Payout</span>
            <p class="mt-2 text-2xl font-semibold text-emerald-700" data-testid="owner-mtd-payout">{{ d.mtdNetPayout | inr }}</p>
          </mat-card>
          <mat-card class="p-4">
            <span class="text-xs uppercase text-stone-500">YTD Net Payout</span>
            <p class="mt-2 text-2xl font-semibold text-stone-900" data-testid="owner-ytd-payout">{{ d.ytdNetPayout | inr }}</p>
          </mat-card>
          <mat-card class="p-4">
            <span class="text-xs uppercase text-stone-500">Owned Villas</span>
            <p class="mt-2 text-2xl font-semibold text-stone-900">{{ d.propertyCount }}</p>
          </mat-card>
        </div>

        <div class="mt-6 grid gap-6 lg:grid-cols-2">
          <mat-card class="min-w-0 p-5">
            <h2 class="text-lg font-medium text-stone-900">Your Properties</h2>
            <div class="mt-3 divide-y divide-stone-100">
              @for (p of d.properties; track p.id) {
                <div class="flex items-center justify-between py-3">
                  <div>
                    <p class="font-medium text-stone-900">{{ p.name }}</p>
                    <p class="text-xs text-stone-500">{{ p.city }} · {{ p.roomCount }} physical rooms · {{ p.gstRegistered ? 'Section 52 (GST)' : 'Section 9(5)' }}</p>
                  </div>
                  <a
                    [routerLink]="['/calendar']"
                    [queryParams]="{ propertyId: p.id }"
                    class="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100"
                  >
                    Manage Calendar
                  </a>
                </div>
              } @empty {
                <p class="py-4 text-sm text-stone-500">No properties linked to this owner account.</p>
              }
            </div>
          </mat-card>

          <mat-card class="min-w-0 p-5">
            <h2 class="text-lg font-medium text-stone-900">Upcoming Check-Ins</h2>
            <div class="mt-3 divide-y divide-stone-100">
              @for (b of d.upcomingCheckIns; track b.bookingCode) {
                <div class="flex items-center justify-between py-3 text-sm">
                  <div>
                    <p class="font-medium text-stone-900">{{ b.bookingCode }} · {{ b.unitName }}</p>
                    <p class="text-xs text-stone-500">{{ b.checkIn }} → {{ b.checkOut }} · {{ b.guests }} guests</p>
                  </div>
                  <div class="text-right">
                    <span class="rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">{{ b.status }}</span>
                    <p class="mt-1 text-xs font-medium text-stone-700">{{ b.netAmount | inr }}</p>
                  </div>
                </div>
              } @empty {
                <p class="py-4 text-sm text-stone-500">No upcoming arrivals scheduled.</p>
              }
            </div>
          </mat-card>
        </div>
      }
    </div>
  `,
})
export class OwnerDashboardPageComponent implements OnInit {
  private readonly api = inject(OwnerApiService);
  readonly loading = signal(true);
  readonly dashboard = signal<OwnerDashboardResponse | null>(null);
  readonly errorMsg = signal<string | null>(null);

  ngOnInit(): void {
    this.api.getDashboard().subscribe({
      next: (res) => {
        this.dashboard.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(parseProblemError(err, 'Failed to load owner dashboard').message);
      },
    });
  }
}
