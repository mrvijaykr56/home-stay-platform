import { Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-guest-number-stepper',
  imports: [FormsModule],
  template: `
    <div>
      @if (label()) {
        <label
          [attr.for]="inputId()"
          class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]"
        >
          {{ label() }}
        </label>
      }
      <div
        class="mt-1 flex items-center justify-between gap-1 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-1.5 py-1"
      >
        <button
          type="button"
          (click)="step(-1)"
          [disabled]="value() <= min()"
          [attr.aria-label]="'Decrease ' + (ariaLabel() || label() || 'count')"
          [attr.data-testid]="inputTestId() ? inputTestId() + '-dec' : null"
          class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#E7E0D6] bg-white text-xs font-bold text-[#1C1917] transition hover:border-[#1F3A32] disabled:opacity-40"
        >
          −
        </button>
        <input
          [attr.id]="inputId()"
          type="number"
          [min]="min()"
          [max]="max()"
          [ngModel]="value()"
          (ngModelChange)="onTyped($event)"
          [name]="name()"
          [attr.aria-label]="ariaLabel() || label() || name()"
          [attr.data-testid]="inputTestId()"
          class="tabular-nums w-8 bg-transparent text-center text-xs font-semibold text-[#1C1917] focus:outline-none"
        />
        <button
          type="button"
          (click)="step(1)"
          [disabled]="value() >= max()"
          [attr.aria-label]="'Increase ' + (ariaLabel() || label() || 'count')"
          [attr.data-testid]="inputTestId() ? inputTestId() + '-inc' : null"
          class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#E7E0D6] bg-white text-xs font-bold text-[#1C1917] transition hover:border-[#1F3A32] disabled:opacity-40"
        >
          +
        </button>
      </div>
    </div>
  `,
})
export class GuestNumberStepperComponent {
  readonly value = model<number>(1);
  readonly min = input<number>(0);
  readonly max = input<number>(20);
  readonly label = input<string>('');
  readonly ariaLabel = input<string>('');
  readonly inputId = input<string>('');
  readonly name = input<string>('count');
  readonly inputTestId = input<string | null>(null);

  step(delta: number): void {
    const next = Math.max(this.min(), Math.min(this.max(), (this.value() || 0) + delta));
    this.value.set(next);
  }

  onTyped(raw: unknown): void {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      this.value.set(this.min());
      return;
    }
    const clamped = Math.max(this.min(), Math.min(this.max(), Math.trunc(parsed)));
    this.value.set(clamped);
  }
}
