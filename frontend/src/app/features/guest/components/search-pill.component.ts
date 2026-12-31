import { Component, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-guest-search-pill',
  imports: [FormsModule],
  template: `
    <form
      (ngSubmit)="searchSubmitted.emit()"
      class="relative mx-auto grid w-full max-w-5xl gap-3 rounded-2xl border border-[#E7E0D6] bg-white/95 p-3.5 text-[#1C1917] shadow-pill backdrop-blur-md lg:grid-cols-12 lg:items-center lg:gap-0 lg:rounded-full lg:p-2 lg:pl-6"
    >
      <div class="relative lg:col-span-3 lg:border-r lg:border-[#E7E0D6] lg:pr-4">
        <label for="pill-city" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
          Destination
        </label>
        <input
          id="pill-city"
          type="text"
          [ngModel]="city()"
          (ngModelChange)="city.set($event)"
          (focus)="showCitySuggestions.set(true)"
          (blur)="hideCitySuggestionsSoon()"
          name="city"
          placeholder="Mukteshwar, Nainital, Mussoorie..."
          data-testid="search-city-input"
          class="mt-0.5 w-full bg-transparent text-sm font-medium text-[#1C1917] placeholder:text-[#57534E]/70 focus:outline-none"
        />

        @if (showCitySuggestions()) {
          <div class="absolute left-0 top-full z-30 mt-3 w-64 rounded-2xl border border-[#E7E0D6] bg-white p-2 shadow-xl">
            <p class="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest text-[#57534E]">
              Uttarakhand Hubs
            </p>
            @for (dest of quickCities; track dest) {
              <button
                type="button"
                (mousedown)="$event.preventDefault()"
                (click)="pickCity(dest)"
                class="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1C1917] hover:bg-[#FAF8F5]"
              >
                <span>{{ dest }}</span>
                <span class="text-[10px] text-[#9A4E2A]">Uttarakhand</span>
              </button>
            }
          </div>
        }
      </div>

      <div class="grid grid-cols-2 gap-2 lg:col-span-4 lg:border-r lg:border-[#E7E0D6] lg:px-4">
        <div>
          <label for="pill-checkin" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
            Check-in
          </label>
          <input
            id="pill-checkin"
            type="date"
            [ngModel]="checkIn()"
            (ngModelChange)="checkIn.set($event)"
            name="checkIn"
            data-testid="search-checkin-input"
            class="tabular-nums mt-0.5 w-full bg-transparent text-xs font-medium text-[#1C1917] focus:outline-none"
          />
        </div>
        <div>
          <label for="pill-checkout" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
            Check-out
          </label>
          <input
            id="pill-checkout"
            type="date"
            [ngModel]="checkOut()"
            (ngModelChange)="checkOut.set($event)"
            name="checkOut"
            data-testid="search-checkout-input"
            class="tabular-nums mt-0.5 w-full bg-transparent text-xs font-medium text-[#1C1917] focus:outline-none"
          />
        </div>
      </div>

      <div class="grid grid-cols-3 gap-2 lg:col-span-3 lg:px-4">
        <div>
          <label for="pill-adults" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
            Adults
          </label>
          <input
            id="pill-adults"
            type="number"
            min="1"
            max="20"
            [ngModel]="adults()"
            (ngModelChange)="adults.set(toPositiveInt($event, 1))"
            name="adults"
            aria-label="Adults"
            data-testid="search-adults-input"
            class="tabular-nums mt-0.5 w-full bg-transparent text-sm font-medium text-[#1C1917] focus:outline-none"
          />
        </div>
        <div>
          <label for="pill-children" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
            Children
          </label>
          <input
            id="pill-children"
            type="number"
            min="0"
            max="10"
            [ngModel]="children()"
            (ngModelChange)="children.set(toNonNegativeInt($event))"
            name="children"
            aria-label="Children"
            data-testid="search-children-input"
            class="tabular-nums mt-0.5 w-full bg-transparent text-sm font-medium text-[#1C1917] focus:outline-none"
          />
        </div>
        <div>
          <label for="pill-pets" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
            Pets
          </label>
          <input
            id="pill-pets"
            type="number"
            min="0"
            max="10"
            [ngModel]="pets()"
            (ngModelChange)="pets.set(toNonNegativeInt($event))"
            name="pets"
            aria-label="Pets"
            data-testid="search-pets-input"
            class="tabular-nums mt-0.5 w-full bg-transparent text-sm font-medium text-[#1C1917] focus:outline-none"
          />
        </div>
      </div>

      <div class="lg:col-span-2 lg:flex lg:justify-end">
        <button
          type="submit"
          data-testid="search-submit-btn"
          class="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1F3A32] px-5 py-3 text-sm font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] lg:w-auto"
        >
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
          </svg>
          Search Villas
        </button>
      </div>
    </form>
  `,
})
export class SearchPillComponent {
  readonly city = model<string>('Mukteshwar');
  readonly checkIn = model<string>('');
  readonly checkOut = model<string>('');
  readonly adults = model<number>(4);
  readonly children = model<number>(0);
  readonly pets = model<number>(0);

  readonly searchSubmitted = output<void>();
  readonly showCitySuggestions = signal(false);

  readonly quickCities = [
    'Mukteshwar',
    'Nainital',
    'Mussoorie',
    'Rishikesh',
    'Jim Corbett',
    'Almora',
    'Kanatal',
  ];

  pickCity(dest: string): void {
    this.city.set(dest);
    this.showCitySuggestions.set(false);
  }

  hideCitySuggestionsSoon(): void {
    setTimeout(() => this.showCitySuggestions.set(false), 120);
  }

  toPositiveInt(val: unknown, fallback: number): number {
    const n = Number(val);
    return Number.isFinite(n) && n >= 1 ? Math.trunc(n) : fallback;
  }

  toNonNegativeInt(val: unknown): number {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0;
  }
}
