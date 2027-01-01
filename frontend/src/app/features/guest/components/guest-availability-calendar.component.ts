import { Component, HostListener, computed, effect, input, model, output, signal, untracked } from '@angular/core';
import {
  AvailabilityDayDto,
  addDaysLocal,
  diffDaysLocal,
  formatStayDateLabel,
  parseLocalDate,
  todayLocalIso,
} from '@homestay/shared-models';
import { LuxurySelectComponent, LuxurySelectOption } from '../../../shared/ui/luxury-select.component';

interface CalendarCell {
  iso: string;
  dayNum: number;
  disabled: boolean;
  unavailable: boolean;
  rateLabel: string | null;
  minNights: number;
  inRange: boolean;
  inPreviewRange: boolean;
  hasRange: boolean;
  isCheckIn: boolean;
  isCheckOut: boolean;
  isPreviewEnd: boolean;
}

interface CalendarMonthView {
  title: string;
  leadingEmpty: number[];
  cells: CalendarCell[];
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

@Component({
  selector: 'app-guest-availability-calendar',
  imports: [LuxurySelectComponent],
  template: `
    @if (open()) {
      <div
        class="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6"
        data-testid="availability-calendar-backdrop"
      >
        <button
          type="button"
          aria-label="Close availability calendar"
          (click)="close()"
          class="fixed inset-0 bg-[#1C1917]/40 backdrop-blur-[2px]"
        ></button>
        <div
          class="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[#E7E0D6] bg-white p-4 shadow-2xl sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Select Check-in and Check-out Dates"
          data-testid="availability-calendar-modal"
        >
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E0D6] pb-3.5">
            <div>
              <p class="eyebrow-luxury text-[#9A4E2A]">Select Stay Dates</p>
              <h3 class="font-display text-xl font-semibold text-[#1C1917]">
                @if (mode() === 'single') {
                  Choose date
                } @else if (pickingMode() === 'checkin') {
                  Choose your check-in date
                } @else {
                  Check-in {{ formatStayLabel(draftCheckIn()) }} → Choose check-out
                }
              </h3>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                (click)="shiftMonths(-1)"
                [disabled]="monthOffset() <= minMonthOffset()"
                aria-label="Previous month"
                data-testid="calendar-prev-month-btn"
                class="flex h-8 w-8 items-center justify-center rounded-full border border-[#E7E0D6] bg-[#FAF8F5] text-sm font-semibold text-[#1C1917] transition hover:border-[#1F3A32] disabled:opacity-35"
              >
                ‹
              </button>
              <div class="w-28">
                <app-luxury-select
                  [value]="monthOffset()"
                  (valueChange)="jumpToMonth($event)"
                  [options]="monthJumpOptions()"
                  ariaLabel="Jump to month"
                  triggerTestId="calendar-month-select"
                  size="sm"
                  [pill]="true"
                />
              </div>
              <button
                type="button"
                (click)="shiftMonths(1)"
                [disabled]="monthOffset() >= maxMonthsAhead()"
                aria-label="Next month"
                data-testid="calendar-next-month-btn"
                class="flex h-8 w-8 items-center justify-center rounded-full border border-[#E7E0D6] bg-[#FAF8F5] text-sm font-semibold text-[#1C1917] transition hover:border-[#1F3A32] disabled:opacity-35"
              >
                ›
              </button>
              <button
                type="button"
                (click)="close()"
                aria-label="Close calendar"
                data-testid="calendar-close-btn"
                class="ml-1 flex h-8 w-8 items-center justify-center rounded-full border border-[#E7E0D6] text-xs font-semibold text-[#57534E] transition hover:text-[#1C1917]"
              >
                ✕
              </button>
            </div>
          </div>

          @if (selectionHint(); as hint) {
            <p class="mt-3 rounded-xl bg-[#FEF3C7]/75 px-3 py-2 text-xs font-medium text-[#B45309]" data-testid="calendar-hint-banner">
              {{ hint }}
            </p>
          }

          <div class="mt-4 grid gap-6 md:grid-cols-2">
            @for (month of monthViews(); track month.title) {
              <div>
                <p class="text-center font-display text-lg font-semibold text-[#1C1917]">{{ month.title }}</p>
                <div class="mt-2.5 grid grid-cols-7 border-b border-[#E7E0D6]/70 pb-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                  <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
                </div>
                <div class="mt-1.5 grid grid-cols-7 gap-y-1">
                  @for (empty of month.leadingEmpty; track empty) {
                    <span aria-hidden="true"></span>
                  }
                  @for (cell of month.cells; track cell.iso) {
                    <button
                      type="button"
                      [disabled]="cell.disabled"
                      (click)="pickDay(cell)"
                      (mouseenter)="onHoverDay(cell)"
                      (focus)="onHoverDay(cell)"
                      [attr.data-testid]="'cal-day-' + cell.iso"
                      [attr.aria-label]="cell.iso + (cell.unavailable ? ' unavailable' : '')"
                      class="relative flex h-11 w-full items-center justify-center text-center transition focus:outline-none"
                      [class.opacity-35]="cell.disabled"
                      [class.cursor-not-allowed]="cell.disabled"
                    >
                      @if ((cell.isCheckIn && cell.hasRange) || (cell.isCheckIn && cell.inPreviewRange)) {
                        <span class="pointer-events-none absolute inset-y-0.5 right-0 w-1/2 bg-[#E8EFEA]" aria-hidden="true"></span>
                      }
                      @if ((cell.inRange || cell.inPreviewRange) && !cell.isCheckIn && !cell.isCheckOut && !cell.isPreviewEnd) {
                        <span class="pointer-events-none absolute inset-y-0.5 inset-x-0 bg-[#E8EFEA]" aria-hidden="true"></span>
                      }
                      @if ((cell.isCheckOut && cell.hasRange) || cell.isPreviewEnd) {
                        <span class="pointer-events-none absolute inset-y-0.5 left-0 w-1/2 bg-[#E8EFEA]" aria-hidden="true"></span>
                      }
                      <span
                        class="relative z-10 flex h-10 w-10 flex-col items-center justify-center rounded-full border transition"
                        [class.border-[#1F3A32]]="cell.isCheckIn || cell.isCheckOut || cell.isPreviewEnd"
                        [class.bg-[#1F3A32]]="cell.isCheckIn || cell.isCheckOut"
                        [class.text-[#FAF8F5]]="cell.isCheckIn || cell.isCheckOut"
                        [class.shadow-sm]="cell.isCheckIn || cell.isCheckOut"
                        [class.bg-[#D7E4DD]]="cell.isPreviewEnd && !cell.isCheckIn && !cell.isCheckOut"
                        [class.text-[#1F3A32]]="cell.isPreviewEnd && !cell.isCheckIn && !cell.isCheckOut"
                        [class.border-transparent]="!cell.isCheckIn && !cell.isCheckOut && !cell.isPreviewEnd"
                        [class.hover:border-[#1F3A32]]="!cell.disabled && !cell.isCheckIn && !cell.isCheckOut"
                        [class.line-through]="cell.unavailable"
                      >
                        <span class="tabular-nums text-xs font-semibold leading-none">{{ cell.dayNum }}</span>
                        @if (cell.rateLabel && !cell.disabled) {
                          <span
                            class="tabular-nums mt-0.5 text-[9px] leading-none"
                            [class.text-[#FAF8F5]/85]="cell.isCheckIn || cell.isCheckOut"
                            [class.text-[#57534E]]="!cell.isCheckIn && !cell.isCheckOut"
                          >
                            {{ cell.rateLabel }}
                          </span>
                        }
                      </span>
                    </button>
                  }
                </div>
              </div>
            }
          </div>

          <div class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E7E0D6] pt-3 text-[11px] text-[#57534E]">
            <div class="flex flex-wrap items-center gap-3">
              <span class="inline-flex items-center gap-1.5">
                <span class="h-2.5 w-2.5 rounded-full bg-[#1F3A32]"></span> Selected Stay
              </span>
              @if (availabilityDays().length > 0) {
                <span class="inline-flex items-center gap-1.5">
                  <span class="h-2.5 w-2.5 rounded-full bg-[#E7E0D6]"></span> Unavailable Night
                </span>
              }
              @if (draftSummary(); as summary) {
                <span class="tabular-nums font-semibold text-[#1C1917]" data-testid="calendar-range-summary">
                  {{ summary }}
                </span>
              }
            </div>
            <div class="flex items-center gap-2">
              @if (draftCheckIn() || checkIn() || singleDate()) {
                <button
                  type="button"
                  (click)="clearDates()"
                  data-testid="calendar-clear-btn"
                  class="rounded-full border border-[#E7E0D6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C1917] transition hover:border-[#1F3A32]"
                >
                  Clear Dates
                </button>
              }
              <button
                type="button"
                (click)="close()"
                class="rounded-full bg-[#1F3A32] px-4 py-1.5 text-xs font-semibold text-[#FAF8F5] transition hover:bg-[#162B25]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class GuestAvailabilityCalendarComponent {
  readonly open = model<boolean>(false);
  readonly checkIn = model<string>('');
  readonly checkOut = model<string>('');
  readonly singleDate = model<string>('');
  readonly mode = input<'range' | 'single'>('range');
  readonly allowPast = input<boolean>(false);
  readonly maxMonthsAhead = input<number>(36);
  readonly availabilityDays = input<AvailabilityDayDto[]>([]);
  readonly dateRangeSelected = output<{ checkIn: string; checkOut: string }>();
  readonly dateSelected = output<string>();

  readonly minMonthOffset = computed(() => (this.allowPast() ? -120 : 0));
  readonly monthOffset = signal(0);
  readonly pickingMode = signal<'checkin' | 'checkout'>('checkin');
  readonly selectionHint = signal<string | null>(null);
  readonly draftCheckIn = signal('');
  readonly draftCheckOut = signal('');
  readonly hoverIso = signal<string | null>(null);

  private readonly availabilityMap = computed(() => {
    const map = new Map<string, AvailabilityDayDto>();
    for (const d of this.availabilityDays()) {
      map.set(d.date, d);
    }
    return map;
  });

  readonly monthJumpOptions = computed<LuxurySelectOption<number>[]>(() => {
    const today = todayLocalIso();
    const [yStr, mStr] = today.split('-');
    const baseYear = Number(yStr);
    const baseMonthZero = Number(mStr) - 1;
    const minOff = this.minMonthOffset();
    const maxOff = this.maxMonthsAhead();
    const options: LuxurySelectOption<number>[] = [];
    for (let offset = minOff; offset <= maxOff; offset += 1) {
      const dt = new Date(Date.UTC(baseYear, baseMonthZero + offset, 1));
      options.push({
        value: offset,
        label: `${SHORT_MONTHS[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`,
      });
    }
    return options;
  });

  readonly monthViews = computed<CalendarMonthView[]>(() => {
    const today = todayLocalIso();
    const [yStr, mStr] = today.split('-');
    const baseYear = Number(yStr);
    const baseMonthZero = Number(mStr) - 1;
    const offset = this.monthOffset();
    return [0, 1].map((delta) =>
      this.buildMonth(baseYear, baseMonthZero + offset + delta, today),
    );
  });

  readonly draftSummary = computed(() => {
    const start = this.draftCheckIn();
    const end = this.draftCheckOut();
    if (!start) return null;
    if (this.mode() === 'single') {
      return `Selected: ${formatStayDateLabel(start)}`;
    }
    if (!end || end <= start) {
      return `Check-in: ${formatStayDateLabel(start)}`;
    }
    const nights = diffDaysLocal(start, end);
    return `${formatStayDateLabel(start)} → ${formatStayDateLabel(end)} (${nights} night${nights === 1 ? '' : 's'})`;
  });

  constructor() {
    effect(() => {
      const isOpen = this.open();
      if (!isOpen) return;
      untracked(() => {
        const isSingle = this.mode() === 'single';
        const curIn = isSingle ? this.singleDate() : this.checkIn();
        const curOut = isSingle ? '' : this.checkOut();
        this.draftCheckIn.set(curIn);
        this.draftCheckOut.set(curOut > curIn ? curOut : '');
        this.pickingMode.set('checkin');
        this.hoverIso.set(null);
        this.selectionHint.set(null);
        const today = parseLocalDate(todayLocalIso());
        const target = curIn ? parseLocalDate(curIn) : null;
        if (today && target) {
          const diffMonths =
            (target.getFullYear() - today.getFullYear()) * 12 +
            (target.getMonth() - today.getMonth());
          this.monthOffset.set(
            Math.max(this.minMonthOffset(), Math.min(this.maxMonthsAhead(), diffMonths)),
          );
        } else {
          this.monthOffset.set(0);
        }
      });
    });
  }

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.open()) this.close();
  }

  formatStayLabel(iso: string): string {
    return formatStayDateLabel(iso);
  }

  shiftMonths(delta: number): void {
    this.monthOffset.update((m) =>
      Math.max(this.minMonthOffset(), Math.min(this.maxMonthsAhead(), m + delta)),
    );
  }

  jumpToMonth(nextOffset: number | string): void {
    const parsed = Number(nextOffset);
    if (Number.isFinite(parsed)) {
      this.monthOffset.set(
        Math.max(this.minMonthOffset(), Math.min(this.maxMonthsAhead(), Math.trunc(parsed))),
      );
    }
  }

  onHoverDay(cell: CalendarCell): void {
    if (this.mode() === 'single' || cell.disabled || this.pickingMode() !== 'checkout') {
      return;
    }
    const start = this.draftCheckIn();
    if (start && cell.iso > start) {
      this.hoverIso.set(cell.iso);
    } else {
      this.hoverIso.set(null);
    }
  }

  clearDates(): void {
    this.draftCheckIn.set('');
    this.draftCheckOut.set('');
    this.hoverIso.set(null);
    this.pickingMode.set('checkin');
    this.selectionHint.set(null);
    if (this.mode() === 'single') {
      this.singleDate.set('');
      this.dateSelected.emit('');
      return;
    }
    this.checkIn.set('');
    this.checkOut.set('');
    this.dateRangeSelected.emit({ checkIn: '', checkOut: '' });
  }

  close(): void {
    this.open.set(false);
    this.pickingMode.set('checkin');
    this.hoverIso.set(null);
    this.selectionHint.set(null);
  }

  pickDay(cell: CalendarCell): void {
    if (cell.disabled) return;
    this.selectionHint.set(null);

    if (this.mode() === 'single') {
      this.draftCheckIn.set(cell.iso);
      this.singleDate.set(cell.iso);
      this.dateSelected.emit(cell.iso);
      this.close();
      return;
    }

    if (this.pickingMode() === 'checkin' || !this.draftCheckIn() || cell.iso <= this.draftCheckIn()) {
      if (cell.unavailable) {
        this.selectionHint.set('That check-in night is already booked.');
        return;
      }
      this.draftCheckIn.set(cell.iso);
      this.draftCheckOut.set('');
      this.hoverIso.set(null);
      this.pickingMode.set('checkout');
      return;
    }

    const start = this.draftCheckIn();
    const end = cell.iso;
    const nights = diffDaysLocal(start, end);
    const startDay = this.availabilityMap().get(start);
    const reqMin = startDay?.minNights ?? 1;
    if (nights < reqMin) {
      this.selectionHint.set(`Minimum stay starting ${formatStayDateLabel(start)} is ${reqMin} nights.`);
      return;
    }
    const availMap = this.availabilityMap();
    if (availMap.size > 0) {
      let cursor = start;
      while (cursor < end) {
        const day = availMap.get(cursor);
        if (day && !day.available) {
          this.selectionHint.set(`Night of ${formatStayDateLabel(cursor)} is unavailable in that range. Choose earlier checkout or new dates.`);
          return;
        }
        cursor = addDaysLocal(cursor, 1);
      }
    }

    this.draftCheckOut.set(end);
    this.checkIn.set(start);
    this.checkOut.set(end);
    this.pickingMode.set('checkin');
    this.dateRangeSelected.emit({ checkIn: start, checkOut: end });
    this.close();
  }

  private buildMonth(yearRaw: number, monthZeroRaw: number, today: string): CalendarMonthView {
    const dt = new Date(Date.UTC(yearRaw, monthZeroRaw, 1));
    const year = dt.getUTCFullYear();
    const monthZero = dt.getUTCMonth();
    const firstWeekdayMondayZero = (dt.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(year, monthZero + 1, 0)).getUTCDate();
    const availMap = this.availabilityMap();
    const curIn = this.draftCheckIn();
    const curOut = this.mode() === 'single' ? '' : this.draftCheckOut();
    const hover = this.mode() === 'range' && this.pickingMode() === 'checkout' ? this.hoverIso() : null;
    const hasConfirmedRange = Boolean(curIn && curOut && curOut > curIn);
    const hasPreview = Boolean(!hasConfirmedRange && curIn && hover && hover > curIn);

    const cells: CalendarCell[] = [];
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${year}-${String(monthZero + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const info = availMap.get(iso);
      const isPast = !this.allowPast() && iso < today;
      const unavailable = Boolean(info && !info.available);
      const disabled =
        isPast ||
        (unavailable && (this.mode() === 'single' || this.pickingMode() === 'checkin' || !curIn || iso <= curIn));
      const rateLabel = info ? `₹${Math.round(info.nightlyPrice / 1000)}k` : null;
      const inRange = Boolean(hasConfirmedRange && iso > curIn && iso < curOut);
      const inPreviewRange = Boolean(hasPreview && hover && iso >= curIn && iso < hover);

      cells.push({
        iso,
        dayNum: day,
        disabled,
        unavailable,
        rateLabel,
        minNights: info?.minNights ?? 1,
        inRange,
        inPreviewRange,
        hasRange: hasConfirmedRange,
        isCheckIn: iso === curIn,
        isCheckOut: hasConfirmedRange && iso === curOut,
        isPreviewEnd: Boolean(hasPreview && iso === hover),
      });
    }

    return {
      title: `${MONTH_NAMES[monthZero]} ${year}`,
      leadingEmpty: Array.from({ length: firstWeekdayMondayZero }, (_, idx) => idx),
      cells,
    };
  }
}
