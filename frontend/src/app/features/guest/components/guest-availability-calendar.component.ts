import { Component, HostListener, computed, input, model, output, signal } from '@angular/core';
import { AvailabilityDayDto, addDaysLocal, todayLocalIso } from '@homestay/shared-models';

interface CalendarCell {
  iso: string;
  dayNum: number;
  disabled: boolean;
  unavailable: boolean;
  rateLabel: string | null;
  minNights: number;
  inRange: boolean;
  isCheckIn: boolean;
  isCheckOut: boolean;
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

@Component({
  selector: 'app-guest-availability-calendar',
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
          class="relative z-10 w-full max-w-2xl rounded-3xl border border-[#E7E0D6] bg-white p-4 shadow-2xl sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Select Check-in and Check-out Dates"
          data-testid="availability-calendar-modal"
        >
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E0D6] pb-3">
            <div>
              <p class="eyebrow-luxury text-[#9A4E2A]">Interactive Stay Calendar</p>
              <h3 class="font-display text-xl font-semibold text-[#1C1917]">
                @if (pickingMode() === 'checkin') {
                  Select Check-in Date
                } @else {
                  Select Check-out Date ({{ checkIn() }} →)
                }
              </h3>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                (click)="shiftMonths(-1)"
                [disabled]="monthOffset() <= 0"
                aria-label="Previous month"
                data-testid="calendar-prev-month-btn"
                class="rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-1 text-xs font-semibold text-[#1C1917] disabled:opacity-40"
              >
                ‹ Prev
              </button>
              <button
                type="button"
                (click)="shiftMonths(1)"
                [disabled]="monthOffset() >= 10"
                aria-label="Next month"
                data-testid="calendar-next-month-btn"
                class="rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-3 py-1 text-xs font-semibold text-[#1C1917] disabled:opacity-40"
              >
                Next ›
              </button>
              <button
                type="button"
                (click)="close()"
                aria-label="Close calendar"
                data-testid="calendar-close-btn"
                class="ml-1 rounded-full border border-[#E7E0D6] px-2.5 py-1 text-xs font-semibold text-[#57534E] hover:text-[#1C1917]"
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
                <div class="mt-2 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
                  <span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span>
                </div>
                <div class="mt-1.5 grid grid-cols-7 gap-1">
                  @for (empty of month.leadingEmpty; track empty) {
                    <span aria-hidden="true"></span>
                  }
                  @for (cell of month.cells; track cell.iso) {
                    <button
                      type="button"
                      [disabled]="cell.disabled"
                      (click)="pickDay(cell)"
                      [attr.data-testid]="'cal-day-' + cell.iso"
                      [attr.aria-label]="cell.iso + (cell.unavailable ? ' unavailable' : '')"
                      class="flex min-h-[42px] flex-col items-center justify-center rounded-xl border text-center transition"
                      [class.border-[#1F3A32]]="cell.isCheckIn || cell.isCheckOut"
                      [class.bg-[#1F3A32]]="cell.isCheckIn || cell.isCheckOut"
                      [class.text-[#FAF8F5]]="cell.isCheckIn || cell.isCheckOut"
                      [class.border-[#1F3A32]/25]="cell.inRange && !cell.isCheckIn && !cell.isCheckOut"
                      [class.bg-[#F2ECE4]]="cell.inRange && !cell.isCheckIn && !cell.isCheckOut"
                      [class.border-transparent]="!cell.inRange && !cell.isCheckIn && !cell.isCheckOut"
                      [class.hover:border-[#1F3A32]]="!cell.disabled && !cell.isCheckIn && !cell.isCheckOut"
                      [class.opacity-35]="cell.disabled"
                      [class.line-through]="cell.unavailable"
                    >
                      <span class="tabular-nums text-xs font-semibold">{{ cell.dayNum }}</span>
                      @if (cell.rateLabel && !cell.disabled) {
                        <span
                          class="tabular-nums text-[9px] leading-tight"
                          [class.text-[#FAF8F5]/85]="cell.isCheckIn || cell.isCheckOut"
                          [class.text-[#57534E]]="!cell.isCheckIn && !cell.isCheckOut"
                        >
                          {{ cell.rateLabel }}
                        </span>
                      }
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
                  <span class="h-2.5 w-2.5 rounded-full bg-[#E7E0D6]"></span> Unavailable / Reserved
                </span>
              }
            </div>
            <button
              type="button"
              (click)="close()"
              class="rounded-full bg-[#1F3A32] px-4 py-1.5 text-xs font-semibold text-[#FAF8F5]"
            >
              Done
            </button>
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
  readonly availabilityDays = input<AvailabilityDayDto[]>([]);
  readonly dateRangeSelected = output<{ checkIn: string; checkOut: string }>();

  readonly monthOffset = signal(0);
  readonly pickingMode = signal<'checkin' | 'checkout'>('checkin');
  readonly selectionHint = signal<string | null>(null);

  private readonly availabilityMap = computed(() => {
    const map = new Map<string, AvailabilityDayDto>();
    for (const d of this.availabilityDays()) {
      map.set(d.date, d);
    }
    return map;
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

  @HostListener('document:keydown.escape')
  onEsc(): void {
    if (this.open()) this.close();
  }

  shiftMonths(delta: number): void {
    this.monthOffset.update((m) => Math.max(0, Math.min(10, m + delta)));
  }

  close(): void {
    this.open.set(false);
    this.pickingMode.set('checkin');
    this.selectionHint.set(null);
  }

  pickDay(cell: CalendarCell): void {
    if (cell.disabled) return;
    this.selectionHint.set(null);

    if (this.pickingMode() === 'checkin' || !this.checkIn() || cell.iso <= this.checkIn()) {
      if (cell.unavailable) {
        this.selectionHint.set('That check-in night is already booked.');
        return;
      }
      this.checkIn.set(cell.iso);
      const nextDay = addDaysLocal(cell.iso, Math.max(1, cell.minNights));
      this.checkOut.set(nextDay);
      this.pickingMode.set('checkout');
      return;
    }

    const start = this.checkIn();
    const end = cell.iso;
    const nights = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000);
    const startDay = this.availabilityMap().get(start);
    const reqMin = startDay?.minNights ?? 1;
    if (nights < reqMin) {
      this.selectionHint.set(`Minimum stay starting ${start} is ${reqMin} nights.`);
      return;
    }
    const availMap = this.availabilityMap();
    if (availMap.size > 0) {
      let cursor = start;
      while (cursor < end) {
        const day = availMap.get(cursor);
        if (day && !day.available) {
          this.selectionHint.set(`Night of ${cursor} is unavailable in that range. Choose earlier checkout or new dates.`);
          return;
        }
        cursor = addDaysLocal(cursor, 1);
      }
    }

    this.checkOut.set(end);
    this.pickingMode.set('checkin');
    this.dateRangeSelected.emit({ checkIn: start, checkOut: end });
    this.close();
  }

  private buildMonth(yearRaw: number, monthZeroRaw: number, today: string): CalendarMonthView {
    const dt = new Date(Date.UTC(yearRaw, monthZeroRaw, 1));
    const year = dt.getUTCFullYear();
    const monthZero = dt.getUTCMonth();
    const firstWeekday = dt.getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, monthZero + 1, 0)).getUTCDate();
    const availMap = this.availabilityMap();
    const curIn = this.checkIn();
    const curOut = this.checkOut();

    const cells: CalendarCell[] = [];
    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${year}-${String(monthZero + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const info = availMap.get(iso);
      const isPast = iso < today;
      const unavailable = Boolean(info && !info.available);
      const disabled =
        isPast || (unavailable && (this.pickingMode() === 'checkin' || iso !== curOut));
      const rateLabel = info ? `₹${Math.round(info.nightlyPrice / 1000)}k` : null;
      const inRange = Boolean(curIn && curOut && iso > curIn && iso < curOut);

      cells.push({
        iso,
        dayNum: day,
        disabled,
        unavailable,
        rateLabel,
        minNights: info?.minNights ?? 1,
        inRange,
        isCheckIn: iso === curIn,
        isCheckOut: iso === curOut,
      });
    }

    return {
      title: `${MONTH_NAMES[monthZero]} ${year}`,
      leadingEmpty: Array.from({ length: firstWeekday }, (_, idx) => idx),
      cells,
    };
  }
}
