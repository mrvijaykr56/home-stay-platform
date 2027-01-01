import { Component, input, model } from '@angular/core';

@Component({
  selector: 'app-luxury-star-rating',
  template: `
    <div>
      @if (label()) {
        <span class="block text-[10px] font-semibold uppercase tracking-wider text-[#57534E]">
          {{ label() }}
        </span>
      }
      <div
        role="radiogroup"
        [attr.aria-label]="ariaLabel() || label() || 'Rating'"
        class="mt-1 inline-flex items-center gap-0.5 rounded-xl border border-[#E7E0D6] bg-[#FAF8F5] px-2 py-1.5"
      >
        @for (star of stars; track star) {
          <button
            type="button"
            role="radio"
            [attr.aria-checked]="value() === star"
            [attr.aria-label]="star + ' out of 5 stars'"
            [attr.data-testid]="testIdPrefix() ? testIdPrefix() + '-' + star : null"
            (click)="value.set(star)"
            class="rounded-md p-0.5 transition hover:scale-110 focus:outline-none"
          >
            <svg
              class="h-4 w-4 transition-colors"
              [class.text-[#B4653E]]="value() >= star"
              [class.text-[#D6CDC0]]="value() < star"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fill-rule="evenodd"
                d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z"
                clip-rule="evenodd"
              />
            </svg>
          </button>
        }
        <span class="tabular-nums ml-1 text-[11px] font-semibold text-[#1C1917]">{{ value() }}/5</span>
      </div>
    </div>
  `,
})
export class LuxuryStarRatingComponent {
  readonly stars = [1, 2, 3, 4, 5] as const;
  readonly value = model<number>(5);
  readonly label = input<string>('');
  readonly ariaLabel = input<string>('');
  readonly testIdPrefix = input<string>('rating');
}
