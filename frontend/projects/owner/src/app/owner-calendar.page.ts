import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute } from '@angular/router';
import {
  OwnerCalendarResponse,
  ToastService,
  addDaysLocal,
  currentMonthLocalIso,
  parseProblemError,
} from '@homestay/shared-models';
import { OwnerApiService } from './owner-api.service';
import { OwnerNavComponent } from './owner-nav.component';

@Component({
  selector: 'app-owner-calendar',
  imports: [OwnerNavComponent, FormsModule, MatCardModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `
    <div class="mx-auto max-w-6xl p-4 sm:p-6">
      <app-owner-nav />

      <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-stone-900">Property Availability Calendar</h1>
          <p class="text-sm text-stone-600">Click two dates below or use the drawer to block personal stays across leaf rooms.</p>
        </div>

        <div class="flex flex-wrap gap-3">
          <div>
            <label for="cal-prop-select" class="block text-[11px] font-semibold uppercase text-stone-500">Property</label>
            <select
              id="cal-prop-select"
              [(ngModel)]="selectedPropertyId"
              (ngModelChange)="loadCalendar()"
              class="mt-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              @for (p of properties(); track p.id) {
                <option [value]="p.id">{{ p.name }}</option>
              }
            </select>
          </div>
          <div>
            <label for="cal-month-input" class="block text-[11px] font-semibold uppercase text-stone-500">Month</label>
            <input
              id="cal-month-input"
              type="month"
              [(ngModel)]="selectedMonth"
              (ngModelChange)="loadCalendar()"
              class="mt-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </div>
        </div>
      </div>

      @if (feedbackMsg()) {
        <div class="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{{ feedbackMsg() }}</div>
      }
      @if (errorMsg()) {
        <div class="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{{ errorMsg() }}</div>
      }

      @if (loading()) {
        <div class="grid gap-6 lg:grid-cols-3">
          <div class="h-80 animate-pulse rounded-xl bg-stone-200 lg:col-span-2"></div>
          <div class="h-80 animate-pulse rounded-xl bg-stone-200"></div>
        </div>
      } @else if (calendar(); as cal) {
        <div class="grid gap-6 lg:grid-cols-3">
          <div class="min-w-0 space-y-6 lg:col-span-2">
            <mat-card class="p-5">
              <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 class="text-lg font-medium text-stone-900">{{ cal.propertyName }} · {{ cal.month }}</h2>
                <div class="flex flex-wrap gap-3 text-xs">
                  <span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded-full bg-emerald-500"></span> Direct</span>
                  <span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded-full bg-sky-500"></span> WhatsApp/OTA</span>
                  <span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded-full bg-stone-400"></span> Owner Block</span>
                  <span class="inline-flex items-center gap-1"><span class="h-2.5 w-2.5 rounded-full bg-orange-500"></span> Maintenance</span>
                </div>
              </div>

              <div class="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase text-stone-500 sm:gap-2" data-testid="owner-cal-weekdays">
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
                  <div class="min-h-10"></div>
                }
                @for (day of dayCells(); track day.date) {
                  <button
                    type="button"
                    (click)="onDayCellClick(day.date)"
                    [attr.data-testid]="'cal-day-' + day.date"
                    class="min-w-0 rounded-lg border p-1 transition sm:p-2"
                    [class.ring-2]="isDateSelected(day.date)"
                    [class.ring-amber-700]="isDateSelected(day.date)"
                    [class.border-emerald-300]="day.state === 'DIRECT'"
                    [class.bg-emerald-50]="day.state === 'DIRECT'"
                    [class.border-sky-300]="day.state === 'CHANNEL'"
                    [class.bg-sky-50]="day.state === 'CHANNEL'"
                    [class.border-stone-300]="day.state === 'OWNER_BLOCK'"
                    [class.bg-stone-100]="day.state === 'OWNER_BLOCK'"
                    [class.border-orange-300]="day.state === 'MAINTENANCE'"
                    [class.bg-orange-50]="day.state === 'MAINTENANCE'"
                    [class.border-stone-200]="day.state === 'OPEN'"
                    [class.bg-white]="day.state === 'OPEN'"
                  >
                    <p class="font-semibold text-stone-900">{{ day.dayNum }}</p>
                    <p class="mt-0.5 truncate text-[9px] text-stone-600 sm:text-[10px]">{{ day.label }}</p>
                  </button>
                }
              </div>
            </mat-card>

            <mat-card class="p-5">
              <h2 class="text-lg font-medium text-stone-900">Active Blocks ({{ cal.blocks.length }})</h2>
              <div class="mt-3 divide-y divide-stone-100">
                @for (blk of cal.blocks; track blk.id) {
                  <div class="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <p class="font-medium text-stone-900">{{ blk.unitName }} · {{ blk.blockType }}</p>
                      <p class="text-xs text-stone-500">{{ blk.startDate }} to {{ blk.endDate }} · {{ blk.reason || 'Blocked' }}</p>
                    </div>
                    @if (blk.blockType === 'OWNER_BLOCK') {
                      <button
                        mat-stroked-button
                        color="warn"
                        type="button"
                        (click)="removeBlock(blk.id)"
                        [disabled]="saving()"
                        data-testid="owner-unblock-btn"
                      >
                        Unblock
                      </button>
                    }
                  </div>
                } @empty {
                  <p class="py-3 text-sm text-stone-500">No blocks in this month.</p>
                }
              </div>
            </mat-card>
          </div>

          <mat-card class="h-fit min-w-0 p-5">
            <h2 class="text-lg font-medium text-stone-900">Block Personal Dates</h2>
            <p class="mt-1 text-xs text-stone-600">Blocking an Entire Villa atomically locks all child physical rooms.</p>
            <form (ngSubmit)="submitBlock()" class="mt-4 space-y-3">
              <div>
                <label for="owner-block-unit" class="block text-[11px] font-semibold uppercase text-stone-500">Unit</label>
                <select
                  id="owner-block-unit"
                  [(ngModel)]="blockForm.unitId"
                  name="unitId"
                  required
                  data-testid="owner-block-unit"
                  class="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                >
                  @for (u of cal.units; track u.id) {
                    <option [value]="u.id">{{ u.name }} ({{ u.unitType }})</option>
                  }
                </select>
              </div>
              <div>
                <label for="owner-block-start" class="block text-[11px] font-semibold uppercase text-stone-500">Start Date</label>
                <input
                  id="owner-block-start"
                  type="date"
                  [(ngModel)]="blockForm.startDate"
                  name="startDate"
                  required
                  data-testid="owner-block-start"
                  class="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label for="owner-block-end" class="block text-[11px] font-semibold uppercase text-stone-500">End Date (Checkout)</label>
                <input
                  id="owner-block-end"
                  type="date"
                  [(ngModel)]="blockForm.endDate"
                  name="endDate"
                  required
                  data-testid="owner-block-end"
                  class="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label for="owner-block-reason" class="block text-[11px] font-semibold uppercase text-stone-500">Reason</label>
                <input
                  id="owner-block-reason"
                  type="text"
                  [(ngModel)]="blockForm.reason"
                  name="reason"
                  placeholder="Family holiday / Maintenance"
                  data-testid="owner-block-reason"
                  class="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                mat-flat-button
                color="primary"
                type="submit"
                [disabled]="saving() || !blockForm.unitId || !blockForm.startDate || !blockForm.endDate"
                data-testid="owner-block-submit"
                class="w-full"
              >
                {{ saving() ? 'Blocking...' : 'Confirm Date Block' }}
              </button>
            </form>
          </mat-card>
        </div>
      }
    </div>
  `,
})
export class OwnerCalendarPageComponent implements OnInit {
  private readonly api = inject(OwnerApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);

  readonly properties = signal<{ id: string; name: string }[]>([]);
  readonly calendar = signal<OwnerCalendarResponse | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly feedbackMsg = signal<string | null>(null);
  readonly errorMsg = signal<string | null>(null);
  private rangeAnchorDate = '';

  selectedPropertyId = '';
  selectedMonth = currentMonthLocalIso();
  blockForm = { unitId: '', startDate: '', endDate: '', reason: '' };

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

  loadCalendar(): void {
    if (!this.selectedPropertyId) return;
    this.loading.set(true);
    this.api.getCalendar(this.selectedPropertyId, this.selectedMonth).subscribe({
      next: (res) => {
        this.calendar.set(res);
        this.loading.set(false);
        if (!res.units.some((u) => u.id === this.blockForm.unitId)) {
          this.blockForm.unitId = res.units[0]?.id ?? '';
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(parseProblemError(err, 'Failed loading calendar').message);
      },
    });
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
