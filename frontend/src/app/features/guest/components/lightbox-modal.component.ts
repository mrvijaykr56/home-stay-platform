import { NgOptimizedImage } from '@angular/common';
import { Component, computed, input, model } from '@angular/core';
import { PublicPropertyMediaDto } from '@homestay/shared-models';

@Component({
  selector: 'app-lightbox-modal',
  imports: [NgOptimizedImage],
  host: {
    '(document:keydown.escape)': 'onEscape()',
    '(document:keydown.arrowleft)': 'onArrowLeft()',
    '(document:keydown.arrowright)': 'onArrowRight()',
  },
  template: `
    @if (open() && media().length > 0) {
      <div
        class="fixed inset-0 z-50 flex flex-col bg-[#1C1917]/95 text-[#FAF8F5] backdrop-blur-md"
        role="dialog"
        aria-modal="true"
        aria-label="Property Photo Gallery"
        data-testid="pdp-lightbox-modal"
      >
        <div class="flex items-center justify-between border-b border-white/10 px-4 py-4 sm:px-8">
          <div class="tabular-nums text-xs font-medium tracking-wider text-white/80">
            {{ safeIndex() + 1 }} / {{ media().length }} · {{ propertyName() }}
          </div>
          <button
            type="button"
            (click)="close()"
            aria-label="Close photo gallery"
            data-testid="lightbox-close-btn"
            class="rounded-full border border-white/25 px-4 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
          >
            Close
          </button>
        </div>

        <div
          class="relative flex flex-1 items-center justify-center px-4 py-6 sm:px-16"
          (touchstart)="onTouchStart($event)"
          (touchend)="onTouchEnd($event)"
        >
          @if (media().length > 1) {
            <button
              type="button"
              (click)="prev()"
              aria-label="Previous gallery photo"
              data-testid="lightbox-prev-btn"
              class="absolute left-3 z-10 rounded-full border border-white/25 bg-[#1C1917]/70 p-3 text-white hover:bg-white/15 sm:left-6"
            >
              ‹
            </button>
          }

          @if (currentItem(); as item) {
            <div class="relative h-[60vh] w-full max-w-5xl overflow-hidden rounded-2xl bg-black/40 sm:h-[70vh]">
              <img
                [ngSrc]="item.cdnUrl"
                [alt]="item.caption || propertyName()"
                fill
                sizes="90vw"
                class="object-contain"
              />
            </div>
          }

          @if (media().length > 1) {
            <button
              type="button"
              (click)="next()"
              aria-label="Next gallery photo"
              data-testid="lightbox-next-btn"
              class="absolute right-3 z-10 rounded-full border border-white/25 bg-[#1C1917]/70 p-3 text-white hover:bg-white/15 sm:right-6"
            >
              ›
            </button>
          }
        </div>

        @if (currentItem().caption; as caption) {
          <p class="pb-2 text-center text-sm text-white/85">{{ caption }}</p>
        }

        <div class="flex justify-center gap-2 overflow-x-auto px-4 pb-6">
          @for (item of media(); track item.id; let idx = $index) {
            <button
              type="button"
              (click)="activeIndex.set(idx)"
              [attr.aria-label]="'View photo ' + (idx + 1)"
              class="relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition"
              [class.border-[#FAF8F5]]="safeIndex() === idx"
              [class.opacity-100]="safeIndex() === idx"
              [class.border-transparent]="safeIndex() !== idx"
              [class.opacity-50]="safeIndex() !== idx"
            >
              <img
                [ngSrc]="item.cdnUrl"
                [alt]="item.caption || 'Thumbnail'"
                fill
                sizes="(max-width: 640px) 20vw, 10vw"
                class="object-cover"
              />
            </button>
          }
        </div>
      </div>
    }
  `,
})
export class LightboxModalComponent {
  readonly open = model<boolean>(false);
  readonly activeIndex = model<number>(0);
  readonly media = input.required<PublicPropertyMediaDto[]>();
  readonly propertyName = input<string>('Villa Gallery');

  private touchStartX: number | null = null;

  readonly safeIndex = computed(() => {
    const len = this.media().length;
    if (len === 0) return 0;
    return ((this.activeIndex() % len) + len) % len;
  });

  readonly currentItem = computed(() => this.media()[this.safeIndex()] ?? null);

  onTouchStart(event: TouchEvent): void {
    this.touchStartX = event.changedTouches[0]?.clientX ?? null;
  }

  onTouchEnd(event: TouchEvent): void {
    if (this.touchStartX === null) return;
    const endX = event.changedTouches[0]?.clientX ?? this.touchStartX;
    const delta = endX - this.touchStartX;
    this.touchStartX = null;
    if (delta > 35) this.prev();
    if (delta < -35) this.next();
  }

  close(): void {
    this.open.set(false);
  }

  prev(): void {
    const len = this.media().length;
    if (len <= 1) return;
    this.activeIndex.set((this.safeIndex() - 1 + len) % len);
  }

  next(): void {
    const len = this.media().length;
    if (len <= 1) return;
    this.activeIndex.set((this.safeIndex() + 1) % len);
  }

  onEscape(): void {
    if (this.open()) this.close();
  }

  onArrowLeft(): void {
    if (this.open()) this.prev();
  }

  onArrowRight(): void {
    if (this.open()) this.next();
  }
}
