import { Component, computed, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { formatStayDateLabel } from '@homestay/shared-models';
import { GuestAvailabilityCalendarComponent } from './guest-availability-calendar.component';
import { GuestNumberStepperComponent } from './guest-number-stepper.component';

@Component({
  selector: 'app-guest-search-pill',
  imports: [FormsModule, GuestNumberStepperComponent, GuestAvailabilityCalendarComponent],
  template: `
    <form
      (ngSubmit)="searchSubmitted.emit()"
      class="relative mx-auto grid w-full max-w-5xl gap-3 rounded-2xl border border-[#E7E0D6] bg-white/95 p-3.5 text-[#1C1917] shadow-pill backdrop-blur-md lg:grid-cols-12 lg:items-center lg:gap-2 lg:rounded-full lg:p-2 lg:pl-6"
    >
      <div class="relative lg:col-span-3 lg:border-r lg:border-[#E7E0D6] lg:pr-3">
        <label for="pill-city" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
          Destination
        </label>
        <input
          id="pill-city"
          type="text"
          [ngModel]="city()"
          (ngModelChange)="onCityInput($event)"
          (focus)="onCityFocus()"
          (blur)="hideCitySuggestionsSoon()"
          name="city"
          placeholder="Mukteshwar, Nainital, Mussoorie..."
          data-testid="search-city-input"
          class="mt-0.5 w-full bg-transparent text-sm font-medium text-[#1C1917] placeholder:text-[#57534E]/70 focus:outline-none"
        />

        @if (showCitySuggestions() && visibleCitySuggestions().length > 0) {
          <div class="absolute left-0 top-full z-30 mt-3 w-64 rounded-2xl border border-[#E7E0D6] bg-white p-2 shadow-xl">
            <p class="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest text-[#57534E]">
              Uttarakhand Hubs
            </p>
            @for (dest of visibleCitySuggestions(); track dest) {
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

      <button
        type="button"
        (click)="openCalendar()"
        data-testid="search-open-calendar-btn"
        [attr.aria-label]="'Select check-in and check-out dates: ' + checkInLabel() + ' to ' + checkOutLabel()"
        class="group flex w-full scroll-mt-24 items-center justify-between gap-2 text-left transition focus:outline-none lg:col-span-3 lg:border-r lg:border-[#E7E0D6] lg:pr-3"
      >
        <div class="grid min-w-0 flex-1 grid-cols-2 gap-2.5">
          <div class="min-w-0">
            <span class="block whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
              Check-in
            </span>
            <span
              data-testid="search-checkin-display"
              class="tabular-nums mt-0.5 block truncate text-xs font-medium text-[#1C1917]"
            >
              {{ checkInLabel() }}
            </span>
          </div>
          <div class="min-w-0 border-l border-[#E7E0D6]/80 pl-2.5">
            <span class="block whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
              Check-out
            </span>
            <span
              data-testid="search-checkout-display"
              class="tabular-nums mt-0.5 block truncate text-xs font-medium text-[#1C1917]"
            >
              {{ checkOutLabel() }}
            </span>
          </div>
        </div>
        <svg class="h-4 w-4 shrink-0 text-[#1F3A32] transition group-hover:scale-105" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
        </svg>
      </button>

      <div class="grid grid-cols-3 gap-1.5 lg:col-span-4 lg:pr-2">
        <app-guest-number-stepper
          [(value)]="adults"
          [min]="1"
          [max]="20"
          label="Adults"
          ariaLabel="Adults"
          inputId="pill-adults"
          name="adults"
          inputTestId="search-adults-input"
        />
        <app-guest-number-stepper
          [(value)]="children"
          [min]="0"
          [max]="12"
          label="Children"
          ariaLabel="Children"
          inputId="pill-children"
          name="children"
          inputTestId="search-children-input"
        />
        <app-guest-number-stepper
          [(value)]="pets"
          [min]="0"
          [max]="10"
          label="Pets"
          ariaLabel="Pets"
          inputId="pill-pets"
          name="pets"
          inputTestId="search-pets-input"
        />
      </div>

      <div class="lg:col-span-2 lg:flex lg:justify-end">
        <button
          type="submit"
          data-testid="search-submit-btn"
          class="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1F3A32] px-4 py-3 text-sm font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] lg:w-auto"
        >
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
          </svg>
          Search Villas
        </button>
      </div>
    </form>

    @defer (when calendarOpen(); prefetch on idle) {
      <app-guest-availability-calendar
        [(open)]="calendarOpen"
        [(checkIn)]="checkIn"
        [(checkOut)]="checkOut"
      />
    }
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
  readonly cityQueryFilter = signal('');
  readonly calendarOpen = signal(false);
  readonly checkInLabel = computed(() => formatStayDateLabel(this.checkIn(), 'Add date'));
  readonly checkOutLabel = computed(() => formatStayDateLabel(this.checkOut(), 'Add date'));

  readonly quickCities = [
    'Mukteshwar',
    'Nainital',
    'Mussoorie',
    'Rishikesh',
    'Jim Corbett',
    'Almora',
    'Kanatal',
  ];

  readonly visibleCitySuggestions = computed(() => {
    const filter = this.cityQueryFilter().trim().toLowerCase();
    if (!filter) {
      return this.quickCities;
    }
    const matches = this.quickCities.filter((c) => c.toLowerCase().includes(filter));
    if (matches.length === 1 && matches[0].toLowerCase() === filter) {
      return [];
    }
    return matches;
  });

  onCityFocus(): void {
    this.cityQueryFilter.set('');
    this.showCitySuggestions.set(true);
  }

  onCityInput(value: string): void {
    this.city.set(value);
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) {
      this.cityQueryFilter.set('');
      this.showCitySuggestions.set(true);
      return;
    }
    this.cityQueryFilter.set(trimmed);
    const hasPartialMatch = this.quickCities.some((c) => {
      const lc = c.toLowerCase();
      return lc.includes(trimmed) && lc !== trimmed;
    });
    this.showCitySuggestions.set(hasPartialMatch);
  }

  openCalendar(): void {
    this.showCitySuggestions.set(false);
    this.calendarOpen.set(true);
  }

  pickCity(dest: string): void {
    this.city.set(dest);
    this.cityQueryFilter.set('');
    this.showCitySuggestions.set(false);
  }

  hideCitySuggestionsSoon(): void {
    setTimeout(() => this.showCitySuggestions.set(false), 120);
  }
}
