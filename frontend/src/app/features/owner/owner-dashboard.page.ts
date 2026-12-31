import { Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { InrCurrencyPipe, OwnerDashboardResponse, parseProblemError } from '@homestay/shared-models';
import { OwnerApiService } from './owner-api.service';

@Component({
  selector: 'app-owner-dashboard',
  imports: [MatCardModule, MatButtonModule, RouterLink, InrCurrencyPipe],
  template: `
    <div class="mx-auto max-w-6xl p-4 sm:p-6 lg:py-8">

      @if (errorMsg()) {
        <div class="mb-5 rounded-2xl border border-[#B91C1C]/30 bg-red-50/80 p-3.5 text-sm text-[#B91C1C]">{{ errorMsg() }}</div>
      }

      @if (loading()) {
        <div class="grid gap-4 sm:grid-cols-4">
          <div class="h-24 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          <div class="h-24 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          <div class="h-24 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          <div class="h-24 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
        </div>
      } @else if (dashboard(); as d) {
        <div class="mb-6 border-b border-[#E7E0D6] pb-5">
          <p class="eyebrow-luxury text-[#B4653E]">Estate Performance &amp; Settlements</p>
          <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917] sm:text-4xl">Welcome, {{ d.ownerName }}</h1>
          <p class="mt-1 text-sm text-[#57534E]">Live 30-day portfolio occupancy and net owner settlement metrics.</p>
        </div>

        <div class="grid gap-4 sm:grid-cols-4">
          <mat-card class="luxury-card p-5">
            <span class="eyebrow-luxury text-[10px]">Live Occupancy (30d)</span>
            <p class="tabular-nums mt-2 font-display text-3xl font-semibold text-[#1C1917]" data-testid="owner-occupancy-pct">{{ d.occupancyPct }}%</p>
          </mat-card>
          <mat-card class="luxury-card p-5">
            <span class="eyebrow-luxury text-[10px]">MTD Net Payout</span>
            <p class="tabular-nums mt-2 font-display text-3xl font-semibold text-[#15803D]" data-testid="owner-mtd-payout">{{ d.mtdNetPayout | inr }}</p>
          </mat-card>
          <mat-card class="luxury-card p-5">
            <span class="eyebrow-luxury text-[10px]">YTD Net Payout</span>
            <p class="tabular-nums mt-2 font-display text-3xl font-semibold text-[#1C1917]" data-testid="owner-ytd-payout">{{ d.ytdNetPayout | inr }}</p>
          </mat-card>
          <mat-card class="luxury-card p-5">
            <span class="eyebrow-luxury text-[10px]">Owned Villas</span>
            <p class="tabular-nums mt-2 font-display text-3xl font-semibold text-[#1F3A32]">{{ d.propertyCount }}</p>
          </mat-card>
        </div>

        <div class="mt-6 grid gap-6 lg:grid-cols-2">
          <mat-card class="luxury-card min-w-0 p-5 sm:p-6">
            <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Your Properties</h2>
            <div class="mt-4 divide-y divide-[#E7E0D6]">
              @for (p of d.properties; track p.id) {
                <div class="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div>
                    <p class="font-semibold text-[#1C1917]">{{ p.name }}</p>
                    <p class="text-xs text-[#57534E]">{{ p.city }} · {{ p.roomCount }} physical rooms · {{ p.gstRegistered ? 'Section 52 (GST)' : 'Section 9(5)' }}</p>
                  </div>
                  <a
                    [routerLink]="['/owner/calendar']"
                    [queryParams]="{ propertyId: p.id }"
                    class="rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-4 py-1.5 text-xs font-semibold text-[#1F3A32] transition hover:border-[#1F3A32]"
                  >
                    Manage Calendar
                  </a>
                </div>
              } @empty {
                <p class="py-4 text-sm text-[#57534E]">No properties linked to this owner account.</p>
              }
            </div>
          </mat-card>

          <mat-card class="luxury-card min-w-0 p-5 sm:p-6">
            <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Upcoming Check-Ins</h2>
            <div class="mt-4 divide-y divide-[#E7E0D6]">
              @for (b of d.upcomingCheckIns; track b.bookingCode) {
                <div class="flex items-center justify-between py-3.5 text-sm">
                  <div>
                    <p class="font-semibold text-[#1C1917]"><span class="tabular-nums">{{ b.bookingCode }}</span> · {{ b.unitName }}</p>
                    <p class="tabular-nums text-xs text-[#57534E]">{{ b.checkIn }} → {{ b.checkOut }} · {{ b.guests }} guests</p>
                  </div>
                  <div class="text-right">
                    <span class="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D]">{{ b.status }}</span>
                    <p class="tabular-nums mt-1 text-xs font-semibold text-[#1C1917]">{{ b.netAmount | inr }}</p>
                  </div>
                </div>
              } @empty {
                <p class="py-4 text-sm text-[#57534E]">No upcoming arrivals scheduled.</p>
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
