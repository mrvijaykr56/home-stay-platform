import { Component, ElementRef, HostListener, computed, inject, input, model, signal } from '@angular/core';

export interface LuxurySelectOption<T = string | number | null> {
  value: T;
  label: string;
  hint?: string;
  disabled?: boolean;
}

let nextSelectId = 0;

@Component({
  selector: 'app-luxury-select',
  template: `
    <div class="relative w-full">
      <button
        type="button"
        [attr.id]="inputId()"
        [disabled]="disabled()"
        (click)="toggleOpen()"
        (keydown)="onTriggerKeydown($event)"
        [attr.aria-label]="ariaLabel() || placeholder()"
        aria-haspopup="listbox"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="open() ? listboxId : null"
        [attr.data-testid]="triggerTestId()"
        class="flex w-full items-center justify-between gap-2 rounded-xl border border-[#E7E0D6] text-left text-[#1C1917] transition hover:border-[#1F3A32] focus:border-[#1F3A32] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
        [class.bg-white]="variant() === 'white'"
        [class.bg-[#FAF8F5]]="variant() === 'canvas'"
        [class.px-3]="size() === 'md'"
        [class.py-2]="size() === 'md'"
        [class.text-sm]="size() === 'md'"
        [class.px-2.5]="size() === 'sm'"
        [class.py-1.5]="size() === 'sm'"
        [class.text-xs]="size() === 'sm'"
        [class.rounded-full]="pill()"
      >
        <span class="min-w-0 flex-1 truncate font-medium">{{ selectedLabel() }}</span>
        <svg
          class="h-4 w-4 shrink-0 text-[#57534E] transition-transform duration-150"
          [class.rotate-180]="open()"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          aria-hidden="true"
        >
          <path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
        </svg>
      </button>

      @if (open()) {
        <div
          [id]="listboxId"
          role="listbox"
          [attr.aria-label]="ariaLabel() || placeholder()"
          [attr.data-testid]="triggerTestId() ? triggerTestId() + '-listbox' : null"
          class="no-scrollbar absolute left-0 top-full z-40 mt-1.5 max-h-60 min-w-full w-max max-w-xs overflow-y-auto rounded-2xl border border-[#E7E0D6] bg-white p-1.5 shadow-xl"
        >
          @for (opt of options(); track $index) {
            <button
              type="button"
              role="option"
              [disabled]="opt.disabled === true"
              (click)="selectOption(opt)"
              [attr.aria-selected]="isSelected(opt)"
              [attr.data-testid]="triggerTestId() ? triggerTestId() + '-opt-' + $index : null"
              [attr.data-select-value]="valueKey(opt.value)"
              class="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition hover:bg-[#FAF8F5] disabled:opacity-45"
              [class.bg-[#F2ECE4]]="isSelected(opt)"
              [class.font-semibold]="isSelected(opt)"
              [class.text-[#1F3A32]]="isSelected(opt)"
              [class.text-[#1C1917]]="!isSelected(opt)"
            >
              <span class="min-w-0 flex-1 truncate">{{ opt.label }}</span>
              @if (opt.hint) {
                <span class="shrink-0 text-[10px] text-[#57534E]">{{ opt.hint }}</span>
              }
              @if (isSelected(opt)) {
                <svg class="h-3.5 w-3.5 shrink-0 text-[#1F3A32]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                </svg>
              }
            </button>
          }
        </div>
      }
    </div>
  `,
})
export class LuxurySelectComponent<T = string | number | null> {
  private readonly host = inject(ElementRef<HTMLElement>);
  readonly listboxId = `lux-select-list-${++nextSelectId}`;

  readonly value = model<T>(null as T);
  readonly options = input.required<readonly LuxurySelectOption<T>[]>();
  readonly placeholder = input<string>('Select an option');
  readonly ariaLabel = input<string>('');
  readonly inputId = input<string | null>(null);
  readonly triggerTestId = input<string | null>(null);
  readonly disabled = input<boolean>(false);
  readonly size = input<'sm' | 'md'>('md');
  readonly variant = input<'canvas' | 'white'>('canvas');
  readonly pill = input<boolean>(false);

  readonly open = signal(false);

  readonly selectedLabel = computed(() => {
    const cur = this.value();
    const match = this.options().find((opt) => opt.value === cur);
    return match ? match.label : this.placeholder();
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

  toggleOpen(): void {
    if (this.disabled()) return;
    this.open.update((v) => !v);
  }

  onTriggerKeydown(event: KeyboardEvent): void {
    if (this.disabled()) return;
    const opts = this.options().filter((o) => !o.disabled);
    if (opts.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const idx = opts.findIndex((o) => o.value === this.value());
      const nextIdx =
        event.key === 'ArrowDown'
          ? (idx + 1) % opts.length
          : (idx - 1 + opts.length) % opts.length;
      this.value.set(opts[nextIdx].value);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.toggleOpen();
    }
  }

  selectOption(opt: LuxurySelectOption<T>): void {
    if (opt.disabled) return;
    this.value.set(opt.value);
    this.open.set(false);
  }

  isSelected(opt: LuxurySelectOption<T>): boolean {
    return opt.value === this.value();
  }

  valueKey(val: T): string {
    if (val === null || val === undefined) return '';
    return String(val);
  }
}
