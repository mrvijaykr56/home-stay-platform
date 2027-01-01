import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { ActivatedRoute } from '@angular/router';
import { EMPTY, Subject, catchError, switchMap } from 'rxjs';
import {
  OwnerCalendarResponse,
  ToastService,
  addDaysLocal,
  currentMonthLocalIso,
  formatStayDateLabel,
  parseProblemError,
} from '@homestay/shared-models';
import { OwnerApiService } from './owner-api.service';
import { GuestAvailabilityCalendarComponent } from '../guest/components/guest-availability-calendar.component';
import { LuxuryMonthPickerComponent } from '../../shared/ui/luxury-month-picker.component';
import { LuxurySelectComponent, LuxurySelectOption } from '../../shared/ui/luxury-select.component';

@Component({
  selector: 'app-owner-calendar',
  imports: [
    FormsModule,
    MatCardModule,
    MatButtonModule,
    LuxurySelectComponent,
    LuxuryMonthPickerComponent,
    GuestAvailabilityCalendarComponent,
  ],
  template: `
    <div class="mx-auto max-w-6xl p-4 sm:p-6 lg:py-8">

      <div class="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-[#E7E0D6] pb-5">
        <div>
          <p class="eyebrow-luxury text-[#9A4E2A]">Leaf-Unit Inventory</p>
          <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917] sm:text-4xl">Property Availability Calendar</h1>
          <p class="mt-1 text-sm text-[#57534E]">Click two dates below or use the drawer to block personal stays across leaf rooms.</p>
        </div>

        <div class="flex flex-wrap items-end gap-3">
          <div class="min-w-52">
            <label for="cal-prop-select" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Property</label>
            <div class="mt-1">
              <app-luxury-select
                [value]="selectedPropertyId"
                (valueChange)="onPropertyChange($event)"
                [options]="propertyOptions()"
                ariaLabel="Property"
                inputId="cal-prop-select"
                triggerTestId="cal-prop-select"
                variant="white"
              />
            </div>
          </div>
          <div>
            <span class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Month</span>
            <div class="mt-1">
              <app-luxury-month-picker
                [value]="selectedMonth"
                (valueChange)="onMonthChange($event)"
                ariaLabel="Calendar Month"
                inputId="cal-month-input"
                testId="cal-month-input"
              />
            </div>
          </div>
        </div>
      </div>

      @if (feedbackMsg()) {
        <div class="mb-4 rounded-2xl border border-[#166534]/25 bg-emerald-50/80 p-3.5 text-sm text-[#166534]">{{ feedbackMsg() }}</div>
      }
      @if (errorMsg()) {
        <div class="mb-4 rounded-2xl border border-[#B91C1C]/30 bg-red-50/80 p-3.5 text-sm text-[#B91C1C]" role="alert">{{ errorMsg() }}</div>
      }

      @if (loading()) {
        <div class="grid gap-6 lg:grid-cols-3">
          <div class="h-80 animate-pulse rounded-2xl bg-[#F2ECE4] lg:col-span-2"></div>
          <div class="h-80 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
        </div>
      } @else if (calendar(); as cal) {
        <div class="grid gap-6 lg:grid-cols-3">
          <div class="min-w-0 space-y-6 lg:col-span-2">
            <mat-card class="luxury-card p-5 sm:p-6">
              <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 class="tabular-nums font-display text-2xl font-semibold text-[#1C1917]">{{ cal.propertyName }} · {{ cal.month }}</h2>
                <div class="flex flex-wrap gap-3 text-xs text-[#57534E]">
                  <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-full bg-[#166534]"></span> Direct</span>
                  <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-full bg-[#0D6B61]"></span> WhatsApp/OTA</span>
                  <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-full bg-[#57534E]"></span> Owner Block</span>
                  <span class="inline-flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-full bg-[#9A4E2A]"></span> Maintenance</span>
                </div>
              </div>

              <div class="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase tracking-wider text-[#57534E] sm:gap-2" data-testid="owner-cal-weekdays">
                <span>Mon</span>
                <span>Tue</span>
                <span>Wed</span>
                <span>Thu</span>
                <span>Fri</span>
                <span>Sat</span>
                <span>Sun</span>
              </div>

              <div class="mt-2 grid grid-cols-7 gap-1 text-center text-xs sm:gap-2">
                @for (blank of leadingBlanks(); track blank) {
                  <div class="min-h-12 sm:min-h-14"></div>
                }
                @for (day of dayCells(); track day.date) {
                  <button
                    type="button"
                    (click)="onDayCellClick(day.date)"
                    [attr.data-testid]="'cal-day-' + day.date"
                    class="flex min-h-12 min-w-0 flex-col items-center justify-center rounded-xl border p-1 transition hover:border-[#1F3A32]/60 sm:min-h-14 sm:p-2"
                    [class.ring-2]="isDateSelected(day.date)"
                    [class.ring-[#9A4E2A]]="isDateSelected(day.date)"
                    [class.border-[#166534]/35]="day.state === 'DIRECT'"
                    [class.bg-emerald-50]="day.state === 'DIRECT'"
                    [class.border-[#0D6B61]/35]="day.state === 'CHANNEL'"
                    [class.bg-teal-50]="day.state === 'CHANNEL'"
                    [class.border-[#E7E0D6]]="day.state === 'OWNER_BLOCK' || day.state === 'OPEN'"
                    [class.bg-[#F2ECE4]]="day.state === 'OWNER_BLOCK'"
                    [class.border-[#9A4E2A]/40]="day.state === 'MAINTENANCE'"
                    [class.bg-orange-50]="day.state === 'MAINTENANCE'"
                    [class.bg-white]="day.state === 'OPEN'"
                  >
                    <p class="tabular-nums font-semibold text-[#1C1917]">{{ day.dayNum }}</p>
                    <p class="mt-0.5 truncate text-[9px] text-[#57534E] sm:text-[10px]">{{ day.label }}</p>
                  </button>
                }
              </div>
            </mat-card>

            <mat-card class="luxury-card p-5 sm:p-6">
              <h2 class="font-display text-2xl font-semibold text-[#1C1917]">Active Blocks ({{ cal.blocks.length }})</h2>
              <div class="mt-3 divide-y divide-[#E7E0D6]">
                @for (blk of cal.blocks; track blk.id) {
                  <div class="flex items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p class="font-semibold text-[#1C1917]">{{ blk.unitName }} · {{ blk.blockType }}</p>
                      <p class="tabular-nums text-xs text-[#57534E]">{{ blk.startDate }} to {{ blk.endDate }} · {{ blk.reason || 'Blocked' }}</p>
                    </div>
                    @if (blk.blockType === 'OWNER_BLOCK') {
                      <button
                        mat-stroked-button
                        color="warn"
                        type="button"
                        (click)="removeBlock(blk.id)"
                        [disabled]="saving()"
                        data-testid="owner-unblock-btn"
                        class="!rounded-full"
                      >
                        Unblock
                      </button>
                    }
                  </div>
                } @empty {
                  <p class="py-3 text-sm text-[#57534E]">No blocks in this month.</p>
                }
              </div>
            </mat-card>
          </div>

          <mat-card class="luxury-card h-fit min-w-0 p-5 sm:p-6">
            <p class="eyebrow-luxury text-[#9A4E2A]">Self-Use Hold</p>
            <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">Block Personal Dates</h2>
            <p class="mt-1 text-xs text-[#57534E]">Blocking an Entire Villa atomically locks all child physical rooms.</p>
            <form (ngSubmit)="submitBlock()" class="mt-4 space-y-3">
              <div>
                <label for="owner-block-unit" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Unit</label>
                <div class="mt-1">
                  <app-luxury-select
                    [(value)]="blockForm.unitId"
                    [options]="unitOptions()"
                    ariaLabel="Unit to block"
                    inputId="owner-block-unit"
                    triggerTestId="owner-block-unit"
                  />
                </div>
              </div>
              <div>
                <span class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Block Dates (Start → End)</span>
                <button
                  type="button"
                  (click)="blockCalendarOpen.set(true)"
                  data-testid="owner-block-dates-btn"
                  class="mt-1 flex w-full items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-2.5 text-left transition hover:border-[#1F3A32]"
                >
                  <div class="grid min-w-0 flex-1 grid-cols-2 gap-2">
                    <div class="min-w-0">
                      <span class="block text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">Start</span>
                      <span
                        data-testid="owner-block-start-display"
                        class="tabular-nums block truncate text-xs font-semibold text-[#1C1917]"
                      >
                        {{ formatDateLabel(blockForm.startDate) }}
                      </span>
                    </div>
                    <div class="min-w-0 border-l border-[#E7E0D6] pl-2">
                      <span class="block text-[9px] font-semibold uppercase tracking-wider text-[#57534E]">Checkout</span>
                      <span
                        data-testid="owner-block-end-display"
                        class="tabular-nums block truncate text-xs font-semibold text-[#1C1917]"
                      >
                        {{ formatDateLabel(blockForm.endDate) }}
                      </span>
                    </div>
                  </div>
                  <svg class="h-4 w-4 shrink-0 text-[#1F3A32]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                  </svg>
                </button>
              </div>
              <div>
                <label for="owner-block-reason" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">Reason</label>
                <input
                  id="owner-block-reason"
                  type="text"
                  [(ngModel)]="blockForm.reason"
                  name="reason"
                  placeholder="Family holiday / Maintenance"
                  data-testid="owner-block-reason"
                  class="luxury-input mt-1 w-full px-3 py-2 text-sm"
                />
              </div>
              <button
                mat-flat-button
                color="primary"
                type="submit"
                [disabled]="saving() || !blockForm.unitId || !blockForm.startDate || !blockForm.endDate"
                data-testid="owner-block-submit"
                class="w-full !rounded-full"
              >
                {{ saving() ? 'Blocking...' : 'Confirm Date Block' }}
              </button>
            </form>
          </mat-card>
        </div>
      }
    </div>

    <app-guest-availability-calendar
      [(open)]="blockCalendarOpen"
      [(checkIn)]="blockForm.startDate"
      [(checkOut)]="blockForm.endDate"
      [maxMonthsAhead]="60"
    />
  `,
})
export class OwnerCalendarPageComponent implements OnInit {
  private readonly api = inject(OwnerApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly calendarLoad$ = new Subject<{ propertyId: string; month: string }>();
  private activeRequestKey = '';

  readonly properties = signal<{ id: string; name: string }[]>([]);
  readonly calendar = signal<OwnerCalendarResponse | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly blockCalendarOpen = signal(false);
  readonly feedbackMsg = signal<string | null>(null);
  readonly errorMsg = signal<string | null>(null);
  readonly propertyOptions = computed<LuxurySelectOption<string>[]>(() =>
    this.properties().map((p) => ({ value: p.id, label: p.name })),
  );
  readonly unitOptions = computed<LuxurySelectOption<string>[]>(() =>
    (this.calendar()?.units ?? []).map((u) => ({
      value: u.id,
      label: u.name,
      hint: u.unitType,
    })),
  );
  private rangeAnchorDate = '';

  formatDateLabel(iso: string): string {
    return formatStayDateLabel(iso, 'Select date');
  }

  selectedPropertyId = '';
  selectedMonth = currentMonthLocalIso();
  blockForm = { unitId: '', startDate: '', endDate: '', reason: '' };

  constructor() {
    this.calendarLoad$
      .pipe(
        switchMap(({ propertyId, month }) =>
          this.api.getCalendar(propertyId, month).pipe(
            catchError((err) => {
              this.loading.set(false);
              this.errorMsg.set(parseProblemError(err, 'Failed loading calendar').message);
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((res) => {
        this.calendar.set(res);
        this.loading.set(false);
        if (!res.units.some((u) => u.id === this.blockForm.unitId)) {
          this.blockForm.unitId = res.units[0]?.id ?? '';
        }
      });
  }

  readonly leadingBlanks = computed(() => {
    const cal = this.calendar();
    if (!cal) return [];
    const [yr, mo] = cal.month.split('-').map(Number);
    const dayOfWeek = new Date(yr, mo - 1, 1).getDay();
    const mondayOffset = (dayOfWeek + 6) % 7;
    return Array.from({ length: mondayOffset }, (_, idx) => idx);
  });

  readonly dayCells = computed(() => {
    const cal = this.calendar();
    if (!cal) return [];
    const [yr, mo] = cal.month.split('-').map(Number);
    const daysCount = new Date(yr, mo, 0).getDate();
    const cells: { dayNum: number; date: string; state: 'OPEN' | 'DIRECT' | 'CHANNEL' | 'OWNER_BLOCK' | 'MAINTENANCE'; label: string }[] = [];
    for (let d = 1; d <= daysCount; d++) {
      const iso = `${cal.month}-${String(d).padStart(2, '0')}`;
      const matchBlock = cal.blocks.find((b) => iso >= b.startDate && iso < b.endDate);
      const matchBooking = cal.bookings.find((b) => iso >= b.checkIn && iso < b.checkOut);
      let state: 'OPEN' | 'DIRECT' | 'CHANNEL' | 'OWNER_BLOCK' | 'MAINTENANCE' = 'OPEN';
      let label = 'Free';
      if (matchBlock?.blockType === 'OWNER_BLOCK') {
        state = 'OWNER_BLOCK';
        label = 'Owner';
      } else if (matchBlock?.blockType === 'MAINTENANCE') {
        state = 'MAINTENANCE';
        label = 'Maint';
      } else if (matchBlock || matchBooking) {
        if (matchBooking && (matchBooking.source === 'WHATSAPP' || matchBooking.source === 'OTA')) {
          state = 'CHANNEL';
          label = matchBooking.source === 'WHATSAPP' ? 'WA' : 'OTA';
        } else {
          state = 'DIRECT';
          label = 'Direct';
        }
      }
      cells.push({ dayNum: d, date: iso, state, label });
    }
    return cells;
  });

  ngOnInit(): void {
    const qProp = this.route.snapshot.queryParamMap.get('propertyId');
    this.api.getDashboard().subscribe({
      next: (dash) => {
        this.properties.set(dash.properties.map((p) => ({ id: p.id, name: p.name })));
        this.selectedPropertyId = qProp && dash.properties.some((p) => p.id === qProp)
          ? qProp
          : (dash.properties[0]?.id ?? '');
        if (this.selectedPropertyId) {
          this.loadCalendar();
        } else {
          this.loading.set(false);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(parseProblemError(err, 'Unable to load properties').message);
      },
    });
  }

  onPropertyChange(propertyId: string): void {
    const key = `${propertyId}:${this.selectedMonth}`;
    if (!propertyId || (propertyId === this.selectedPropertyId && this.activeRequestKey === key)) {
      return;
    }
    this.selectedPropertyId = propertyId;
    this.loadCalendar();
  }

  onMonthChange(month: string): void {
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return;
    }
    const key = `${this.selectedPropertyId}:${month}`;
    if (month === this.selectedMonth && this.activeRequestKey === key) {
      return;
    }
    this.selectedMonth = month;
    this.loadCalendar();
  }

  loadCalendar(): void {
    if (!this.selectedPropertyId) return;
    this.activeRequestKey = `${this.selectedPropertyId}:${this.selectedMonth}`;
    this.errorMsg.set(null);
    this.loading.set(true);
    this.calendarLoad$.next({ propertyId: this.selectedPropertyId, month: this.selectedMonth });
  }

  onDayCellClick(dateIso: string): void {
    if (!this.rangeAnchorDate || dateIso < this.rangeAnchorDate) {
      this.rangeAnchorDate = dateIso;
      this.blockForm.startDate = dateIso;
      this.blockForm.endDate = addDaysLocal(dateIso, 1);
      return;
    }
    this.blockForm.startDate = this.rangeAnchorDate;
    this.blockForm.endDate = addDaysLocal(dateIso, 1);
    this.rangeAnchorDate = '';
  }

  isDateSelected(dateIso: string): boolean {
    if (!this.blockForm.startDate || !this.blockForm.endDate) return false;
    return dateIso >= this.blockForm.startDate && dateIso < this.blockForm.endDate;
  }

  submitBlock(): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.feedbackMsg.set(null);
    this.errorMsg.set(null);
    this.api.createBlock(this.blockForm).subscribe({
      next: () => {
        this.saving.set(false);
        this.rangeAnchorDate = '';
        if (this.blockForm.startDate && this.blockForm.startDate.length >= 7) {
          this.selectedMonth = this.blockForm.startDate.slice(0, 7);
        }
        const msg = 'Personal stay dates blocked across leaf units.';
        this.feedbackMsg.set(msg);
        this.toast.success(msg);
        this.loadCalendar();
      },
      error: (err) => {
        this.saving.set(false);
        const msg = parseProblemError(err, 'Failed creating date block').message;
        this.errorMsg.set(msg);
        this.toast.error(msg);
      },
    });
  }

  removeBlock(blockId: string): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.feedbackMsg.set(null);
    this.errorMsg.set(null);
    this.api.deleteBlock(blockId).subscribe({
      next: () => {
        this.saving.set(false);
        const msg = 'Owner block released.';
        this.feedbackMsg.set(msg);
        this.toast.success(msg);
        this.loadCalendar();
      },
      error: (err) => {
        this.saving.set(false);
        const msg = parseProblemError(err, 'Failed releasing block').message;
        this.errorMsg.set(msg);
        this.toast.error(msg);
      },
    });
  }
}
