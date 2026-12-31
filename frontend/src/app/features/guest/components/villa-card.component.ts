import { NgOptimizedImage, isPlatformBrowser } from '@angular/common';
import { AfterViewInit, Component, DestroyRef, ElementRef, PLATFORM_ID, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  InrCurrencyPipe,
  PublicPropertyDto,
  ToastService,
  extractMountainMetadata,
  normalizeMediaUrl,
  roundInr,
} from '@homestay/shared-models';

const SAVED_VILLAS_KEY = 'homestay_saved_villas';

@Component({
  selector: 'app-villa-card',
  imports: [RouterLink, NgOptimizedImage, InrCurrencyPipe],
  template: `
    <article
      class="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-[#E7E0D6] bg-white shadow-luxury transition duration-300 hover:-translate-y-0.5 hover:border-[#9A4E2A]/50"
      data-testid="villa-card"
    >
      <div
        class="relative aspect-[4/3] w-full overflow-hidden bg-[#F2ECE4]"
        (mouseenter)="onCardEnter()"
        (mouseleave)="onCardLeave()"
        (touchstart)="onTouchStart($event)"
        (touchend)="onTouchEnd($event)"
      >
        <a
          [routerLink]="['/villa', property().slug]"
          [queryParams]="queryParams()"
          [attr.aria-label]="'Explore ' + property().name"
          (mouseenter)="onPhotoEnter()"
          (mouseleave)="onPhotoLeave()"
          class="block h-full w-full"
        >
          @if (activeImageUrl(); as imgUrl) {
            <img
              [ngSrc]="imgUrl"
              [alt]="property().name + ' in ' + property().city"
              width="1200"
              height="900"
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              loading="lazy"
              class="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            />
          } @else {
            <div class="flex h-full w-full flex-col items-center justify-center bg-[#1F3A32]/10 px-4 text-center text-xs uppercase tracking-[0.14em] text-[#57534E]">
              <span>{{ property().city }}</span>
              <span class="mt-1 text-[10px] text-[#9A4E2A]">{{ property().state }}</span>
            </div>
          }
          @if (isBrowser && videoPreviewActive() && safeVideoUrl(); as vidUrl) {
            <video
              [src]="vidUrl"
              [poster]="activeImageUrl() || ''"
              autoplay
              muted
              loop
              playsinline
              preload="metadata"
              aria-hidden="true"
              data-testid="card-autoplay-video"
              class="pointer-events-none absolute inset-0 h-full w-full object-cover"
            ></video>
          }
          <div class="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#1C1917]/40 via-transparent to-transparent"></div>
        </a>

        <span
          class="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1 rounded-full border border-white/30 bg-[#FAF8F5]/90 px-2.5 py-1 text-[10px] font-semibold tracking-wide text-[#1F3A32] backdrop-blur-md"
        >
          ✓ Managed &amp; Verified
        </span>

        @if (safeVideoUrl() || property().hasPanorama360) {
          <div class="absolute bottom-2.5 left-3 z-10 flex items-center gap-1.5">
            @if (safeVideoUrl()) {
              <button
                type="button"
                (click)="toggleVideoPreview()"
                [attr.aria-pressed]="pinnedVideo()"
                data-testid="card-video-toggle"
                class="inline-flex items-center gap-1 rounded-full border border-white/30 bg-[#1C1917]/80 px-2.5 py-1 text-[10px] font-semibold text-[#FAF8F5] backdrop-blur-md transition hover:bg-[#1F3A32]"
              >
                <span>{{ pinnedVideo() ? '❚❚ Video' : '▶ Video' }}</span>
              </button>
            }
            @if (property().hasPanorama360) {
              <a
                [routerLink]="['/villa', property().slug]"
                [queryParams]="panoramaQueryParams()"
                data-testid="card-360-link"
                class="inline-flex items-center gap-1 rounded-full border border-white/30 bg-[#1C1917]/80 px-2.5 py-1 text-[10px] font-semibold text-[#FAF8F5] backdrop-blur-md transition hover:bg-[#9A4E2A]"
              >
                <span>360° Tour</span>
              </a>
            }
          </div>
        }

        <div class="absolute right-3 top-3 flex items-center gap-1.5">
          @if (mountain().altitudeFormatted; as alt) {
            <span
              class="tabular-nums pointer-events-none hidden rounded-full border border-white/30 bg-[#1C1917]/75 px-2.5 py-1 text-[10px] font-semibold text-[#FAF8F5] backdrop-blur-md sm:inline-flex"
              data-testid="card-altitude-badge"
            >
              {{ alt }}
            </span>
          }
          <button
            type="button"
            (click)="shareProperty()"
            aria-label="Copy shortlist link"
            data-testid="card-share-btn"
            class="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-[#FAF8F5]/90 text-[#1C1917] backdrop-blur-md transition hover:bg-white"
          >
            <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M7.217 10.907a2.25 2.25 0 1 0 0 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186 9.566-5.314m-9.566 7.5 9.566 5.314m0 0a2.25 2.25 0 1 0 3.935 2.186 2.25 2.25 0 0 0-3.935-2.186Zm0-12.814a2.25 2.25 0 1 0 3.933-2.185 2.25 2.25 0 0 0-3.933 2.185Z" />
            </svg>
          </button>
          <button
            type="button"
            (click)="toggleSaved()"
            [attr.aria-label]="isSaved() ? 'Remove from saved stays' : 'Save stay to wishlist'"
            [attr.aria-pressed]="isSaved()"
            data-testid="card-save-btn"
            class="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-[#FAF8F5]/90 text-[#1C1917] backdrop-blur-md transition hover:bg-white"
          >
            <svg
              class="h-4 w-4 transition"
              [class.fill-[#9A4E2A]]="isSaved()"
              [class.text-[#9A4E2A]]="isSaved()"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              aria-hidden="true"
            >
              <path stroke-linecap="round" stroke-linejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z" />
            </svg>
          </button>
        </div>

        @if (galleryImages().length > 1) {
          <button
            type="button"
            (click)="prevSlide()"
            aria-label="Previous photo"
            class="absolute left-2.5 top-1/2 -translate-y-1/2 rounded-full bg-white/85 p-1.5 text-[#1C1917] opacity-0 shadow-sm transition group-hover:opacity-100"
          >
            ‹
          </button>
          <button
            type="button"
            (click)="nextSlide()"
            aria-label="Next photo"
            class="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full bg-white/85 p-1.5 text-[#1C1917] opacity-0 shadow-sm transition group-hover:opacity-100"
          >
            ›
          </button>
          <div class="absolute bottom-2.5 left-1/2 flex -translate-x-1/2 gap-1">
            @for (img of galleryImages().slice(0, 5); track img; let idx = $index) {
              <span
                class="h-1.5 rounded-full transition-all"
                [class.w-3]="slideIndex() === idx"
                [class.bg-white]="slideIndex() === idx"
                [class.w-1.5]="slideIndex() !== idx"
                [class.bg-white/60]="slideIndex() !== idx"
              ></span>
            }
          </div>
        }
      </div>

      <a
        [routerLink]="['/villa', property().slug]"
        [queryParams]="queryParams()"
        class="flex flex-1 flex-col p-5"
      >
        <p class="eyebrow-luxury text-[10px]">
          {{ property().city }}
          @if (mountain().regionGroup; as region) {
            · {{ region }}
          } @else {
            · {{ property().state }}
          }
        </p>
        <h3 class="mt-1 font-display text-2xl font-semibold leading-tight text-[#1C1917] transition group-hover:text-[#1F3A32]">
          {{ property().name }}
        </h3>

        <p class="mt-2 text-xs text-[#57534E]">
          @if (mountain().altitudeFormatted; as alt) {
            <span class="font-medium text-[#1C1917]">{{ alt }}</span> ·
          }
          {{ property().bedroomCount }} Bedrooms · Up to {{ property().maxGuests }} Guests
          @if (highlightAmenity(); as highlight) {
            · <span class="font-medium text-[#1C1917]">{{ highlight }}</span>
          }
        </p>

        <div class="mt-3 flex flex-wrap gap-1.5">
          @for (tag of property().amenities.slice(0, 3); track tag) {
            <span class="rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-medium text-[#57534E]">
              {{ tag }}
            </span>
          }
        </div>

        <div class="mt-auto flex flex-wrap items-baseline justify-between gap-2 border-t border-[#E7E0D6] pt-4">
          <div class="tabular-nums">
            @if (property().stayTotal !== null && property().nights) {
              <span class="text-base font-semibold text-[#1C1917]">{{ property().stayTotal | inr }}</span>
              <span class="ml-1 text-xs text-[#57534E]">total ({{ property().nights }}n)</span>
            } @else if (property().startingNightlyPrice !== null) {
              <span class="text-base font-semibold text-[#1C1917]">{{ property().startingNightlyPrice | inr }}</span>
              <span class="ml-1 text-xs text-[#57534E]">/ night</span>
            }
          </div>

          @if (perGuestNightly(); as perGuest) {
            <span
              class="tabular-nums rounded-full bg-[#F2ECE4] px-2.5 py-1 text-[11px] font-medium text-[#1F3A32]"
              data-testid="card-per-guest-split"
            >
              ~{{ perGuest | inr:0 }} / guest
            </span>
          }
        </div>
      </a>
    </article>
  `,
})
export class VillaCardComponent implements AfterViewInit {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly elRef = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  readonly isBrowser = isPlatformBrowser(this.platformId);

  readonly property = input.required<PublicPropertyDto>();
  readonly images = input<string[]>([]);
  readonly queryParams = input<Record<string, string | number>>({});
  readonly guestCount = input<number>(0);

  readonly slideIndex = signal(0);
  readonly pinnedVideo = signal(false);
  private readonly hoveredCard = signal(false);
  private readonly hoveredVideo = signal(false);
  private readonly visibleOnScreen = signal(false);
  private readonly userInteracted = signal(false);
  private readonly savedIds = signal<Set<string>>(this.readSavedIds());
  private touchStartX: number | null = null;

  readonly mountain = computed(() => extractMountainMetadata(this.property()));
  readonly safeVideoUrl = computed(() => normalizeMediaUrl(this.property().videoUrl ?? null) || null);
  readonly videoPreviewActive = computed(() => Boolean(this.safeVideoUrl()) && (this.pinnedVideo() || this.hoveredVideo()));
  readonly panoramaQueryParams = computed(() => ({ ...this.queryParams(), media: '360' }));

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          this.visibleOnScreen.set(entries.some((e) => e.isIntersecting));
        },
        { threshold: 0.35 },
      );
      observer.observe(this.elRef.nativeElement);
    } else {
      this.visibleOnScreen.set(true);
    }
    const timer = setInterval(() => {
      if (
        this.visibleOnScreen() &&
        !this.hoveredCard() &&
        !this.userInteracted() &&
        !this.videoPreviewActive() &&
        this.galleryImages().length > 1
      ) {
        this.slideIndex.update((i) => (i + 1) % this.galleryImages().length);
      }
    }, 4500);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      observer?.disconnect();
    });
  }

  onCardEnter(): void {
    this.hoveredCard.set(true);
  }

  onCardLeave(): void {
    this.hoveredCard.set(false);
    this.hoveredVideo.set(false);
  }

  onPhotoEnter(): void {
    if (this.safeVideoUrl()) {
      this.hoveredVideo.set(true);
    }
  }

  onPhotoLeave(): void {
    this.hoveredVideo.set(false);
  }

  toggleVideoPreview(): void {
    this.userInteracted.set(true);
    const next = !this.pinnedVideo();
    this.pinnedVideo.set(next);
    if (!next) {
      this.hoveredVideo.set(false);
    }
  }

  readonly galleryImages = computed(() => {
    const hero = normalizeMediaUrl(this.property().heroImageUrl);
    const extras = this.images();
    const list: string[] = [];
    if (hero) list.push(hero);
    for (const url of extras) {
      const normalized = normalizeMediaUrl(url);
      if (normalized && !list.includes(normalized)) list.push(normalized);
    }
    return list;
  });

  readonly activeImageUrl = computed(() => {
    const list = this.galleryImages();
    if (list.length === 0) return null;
    const idx = ((this.slideIndex() % list.length) + list.length) % list.length;
    return list[idx];
  });

  readonly highlightAmenity = computed(() => {
    const amenities = this.property().amenities ?? [];
    const preferred = [
      'Fireplace',
      'Snow',
      'Chef',
      'Private Pool',
      'Lake View',
      'Riverfront',
      'Pet-Friendly',
    ];
    for (const candidate of preferred) {
      const hit = amenities.find((a) => a.toLowerCase().includes(candidate.toLowerCase()));
      if (hit) return hit;
    }
    return amenities[0] ?? null;
  });

  readonly perGuestNightly = computed(() => {
    const prop = this.property();
    const nightly =
      prop.stayTotal !== null && prop.nights && prop.nights > 0
        ? prop.stayTotal / prop.nights
        : prop.startingNightlyPrice;
    if (!nightly || nightly <= 0) return null;
    const occupancy = Math.max(1, this.guestCount() > 0 ? this.guestCount() : prop.maxGuests);
    return roundInr(Math.round(nightly / occupancy));
  });

  readonly isSaved = computed(() => this.savedIds().has(this.property().id));

  onTouchStart(event: TouchEvent): void {
    this.touchStartX = event.changedTouches[0]?.clientX ?? null;
  }

  onTouchEnd(event: TouchEvent): void {
    if (this.touchStartX === null) return;
    const endX = event.changedTouches[0]?.clientX ?? this.touchStartX;
    const delta = endX - this.touchStartX;
    this.touchStartX = null;
    if (delta > 35) this.prevSlide();
    if (delta < -35) this.nextSlide();
  }

  prevSlide(): void {
    this.userInteracted.set(true);
    const total = this.galleryImages().length;
    if (total <= 1) return;
    this.slideIndex.update((i) => (i - 1 + total) % total);
  }

  nextSlide(): void {
    this.userInteracted.set(true);
    const total = this.galleryImages().length;
    if (total <= 1) return;
    this.slideIndex.update((i) => (i + 1) % total);
  }

  shareProperty(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const url = `${window.location.origin}/villa/${encodeURIComponent(this.property().slug)}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).then(
        () => this.toast.success('Shortlist link copied to clipboard.'),
        () => this.toast.info(`Share link: ${url}`),
      );
    } else {
      this.toast.info(`Share link: ${url}`);
    }
  }

  toggleSaved(): void {
    const id = this.property().id;
    const next = new Set(this.savedIds());
    if (next.has(id)) {
      next.delete(id);
      this.toast.info(`Removed ${this.property().name} from saved stays.`);
    } else {
      next.add(id);
      this.toast.success(`Saved ${this.property().name} to your shortlist.`);
    }
    this.savedIds.set(next);
    if (isPlatformBrowser(this.platformId)) {
      try {
        localStorage.setItem(SAVED_VILLAS_KEY, JSON.stringify([...next]));
      } catch {
        // Ignore storage quota restrictions
      }
    }
  }

  private readSavedIds(): Set<string> {
    if (!isPlatformBrowser(this.platformId)) return new Set();
    try {
      const raw = localStorage.getItem(SAVED_VILLAS_KEY);
      if (!raw) return new Set();
      return new Set(JSON.parse(raw) as string[]);
    } catch {
      return new Set();
    }
  }
}
