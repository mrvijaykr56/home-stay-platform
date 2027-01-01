import { Component, ElementRef, HostListener, computed, inject, input, model, signal } from '@angular/core';

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const FULL_MONTH_LABELS = [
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
  selector: 'app-luxury-month-picker',
  template: `
    <div class="relative inline-block">
      <div class="inline-flex items-center rounded-xl border border-[#E7E0D6] bg-white p-0.5 text-xs shadow-xs">
        <button
          type="button"
          (click)="shiftMonth(-1)"
          aria-label="Previous month"
          [attr.data-testid]="testId() ? testId() + '-prev' : null"
          class="flex h-7 w-7 items-center justify-center rounded-lg text-sm font-semibold text-[#57534E] transition hover:bg-[#FAF8F5] hover:text-[#1C1917]"
        >
          ‹
        </button>
        <button
          type="button"
          [attr.id]="inputId()"
          (click)="togglePopover()"
          [attr.aria-label]="ariaLabel() + ': ' + displayLabel()"
          [attr.aria-expanded]="open()"
          [attr.data-testid]="testId()"
          class="tabular-nums inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold text-[#1C1917] transition hover:bg-[#FAF8F5]"
        >
          <svg class="h-3.5 w-3.5 text-[#1F3A32]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
          </svg>
          <span>{{ displayLabel() }}</span>
        </button>
        <button
          type="button"
          (click)="shiftMonth(1)"
          aria-label="Next month"
          [attr.data-testid]="testId() ? testId() + '-next' : null"
          class="flex h-7 w-7 items-center justify-center rounded-lg text-sm font-semibold text-[#57534E] transition hover:bg-[#FAF8F5] hover:text-[#1C1917]"
        >
          ›
        </button>
      </div>

      @if (open()) {
        <div
          role="dialog"
          [attr.aria-label]="ariaLabel()"
          class="absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-[#E7E0D6] bg-white p-3.5 shadow-xl sm:left-0 sm:right-auto"
        >
          <div class="flex items-center justify-between border-b border-[#E7E0D6] pb-2">
            <button
              type="button"
              (click)="panelYear.update((y) => y - 1)"
              aria-label="Previous year"
              class="flex h-7 w-7 items-center justify-center rounded-full border border-[#E7E0D6] text-xs font-semibold text-[#1C1917] hover:border-[#1F3A32]"
            >
              ‹
            </button>
            <span
              [attr.data-testid]="testId() ? testId() + '-year' : null"
              class="tabular-nums font-display text-base font-semibold text-[#1C1917]"
            >
              {{ panelYear() }}
            </span>
            <button
              type="button"
              (click)="panelYear.update((y) => y + 1)"
              aria-label="Next year"
              class="flex h-7 w-7 items-center justify-center rounded-full border border-[#E7E0D6] text-xs font-semibold text-[#1C1917] hover:border-[#1F3A32]"
            >
              ›
            </button>
          </div>
          <div class="mt-2.5 grid grid-cols-3 gap-1.5">
            @for (name of monthLabels; track name; let idx = $index) {
              <button
                type="button"
                (click)="pickMonth(idx + 1)"
                [attr.data-testid]="testId() ? testId() + '-m-' + monthIso(panelYear(), idx + 1) : null"
                class="rounded-xl border px-2 py-1.5 text-xs font-semibold transition"
                [class.border-[#1F3A32]]="monthIso(panelYear(), idx + 1) === value()"
                [class.bg-[#1F3A32]]="monthIso(panelYear(), idx + 1) === value()"
                [class.text-[#FAF8F5]]="monthIso(panelYear(), idx + 1) === value()"
                [class.border-transparent]="monthIso(panelYear(), idx + 1) !== value()"
                [class.bg-[#FAF8F5]]="monthIso(panelYear(), idx + 1) !== value()"
                [class.text-[#1C1917]]="monthIso(panelYear(), idx + 1) !== value()"
              >
                {{ name }}
              </button>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class LuxuryMonthPickerComponent {
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly value = model<string>('');
  readonly ariaLabel = input<string>('Select month');
  readonly inputId = input<string | null>(null);
  readonly testId = input<string | null>(null);

  readonly monthLabels = MONTH_LABELS;
  readonly open = signal(false);
  readonly panelYear = signal(new Date().getFullYear());

  readonly displayLabel = computed(() => {
    const parsed = this.parseYearMonth(this.value());
    if (!parsed) return 'Select Month';
    return `${FULL_MONTH_LABELS[parsed.month - 1]} ${parsed.year}`;
  });

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.open()) return;
    const target = event.target as Node | null;
    if (target && !this.host.nativeElement.contains(target)) {
      this.open.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open()) {
      this.open.set(false);
    }
  }

  togglePopover(): void {
    if (!this.open()) {
      const parsed = this.parseYearMonth(this.value());
      this.panelYear.set(parsed ? parsed.year : new Date().getFullYear());
    }
    this.open.update((v) => !v);
  }

  shiftMonth(delta: number): void {
    const parsed = this.parseYearMonth(this.value()) ?? {
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
    };
    const dt = new Date(Date.UTC(parsed.year, parsed.month - 1 + delta, 1));
    this.value.set(this.monthIso(dt.getUTCFullYear(), dt.getUTCMonth() + 1));
  }

  pickMonth(monthOneBased: number): void {
    this.value.set(this.monthIso(this.panelYear(), monthOneBased));
    this.open.set(false);
  }

  monthIso(year: number, monthOneBased: number): string {
    return `${year}-${String(monthOneBased).padStart(2, '0')}`;
  }

  private parseYearMonth(raw: string): { year: number; month: number } | null {
    const m = /^(\d{4})-(\d{2})$/.exec((raw || '').trim());
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    if (month < 1 || month > 12) return null;
    return { year, month };
  }
}
