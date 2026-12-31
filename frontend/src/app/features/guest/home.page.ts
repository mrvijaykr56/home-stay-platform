import { NgOptimizedImage, isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AuthStateService,
  PageResponse,
  PublicPropertyDto,
  extractMountainMetadata,
  normalizeMediaUrl,
  parseProblemError,
} from '@homestay/shared-models';
import { SearchPillComponent } from './components/search-pill.component';
import { VillaCardComponent } from './components/villa-card.component';
import { SeoJsonLdService } from './seo-jsonld.service';

type ExperienceFilter =
  | 'all'
  | 'snow'
  | 'fireplace'
  | 'forest'
  | 'chef'
  | 'petFriendly'
  | 'riverside'
  | 'corbett'
  | 'groups';

const EXPERIENCE_PATTERNS: Record<Exclude<ExperienceFilter, 'all' | 'groups'>, RegExp> = {
  snow: /snow|nanda|peak|winter/,
  fireplace: /fireplace|hearth|stove|bonfire/,
  forest: /deodar|cedar|pine|orchard|sal|forest/,
  chef: /chef|kitchen|dining|barbeque|farm-to-table/,
  petFriendly: /pet/,
  riverside: /river|ganga|lake/,
  corbett: /safari|corbett|machan|gypsy/,
};

const TRUST_ITEMS = [
  '100% In-Person Vetted',
  'On-Site Caretaker & Chef Meals',
  'Direct Booking Guarantee (Zero Hidden OTA Markups)',
];

interface ExperienceChip {
  id: ExperienceFilter;
  label: string;
  iconPath: string;
}

const EXPERIENCE_CHIPS: ExperienceChip[] = [
  {
    id: 'all',
    label: 'All Stays',
    iconPath: 'M3.75 6A2.25 2.25 0 0 1 6 3.75h12A2.25 2.25 0 0 1 20.25 6v12A2.25 2.25 0 0 1 18 20.25H6A2.25 2.25 0 0 1 3.75 18V6Zm0 6h16.5M12 3.75v16.5',
  },
  {
    id: 'snow',
    label: 'Snow Views',
    iconPath: 'm3 18 6-10 4 6 3-4 5 8H3Z',
  },
  {
    id: 'fireplace',
    label: 'Private Fireplace',
    iconPath: 'M12 3c2 2.8 4 5.2 4 8a4 4 0 1 1-8 0c0-2 1.2-4 2.5-5.5.4 1.6 1.5 2.5 1.5 2.5S11 5.5 12 3Z',
  },
  {
    id: 'forest',
    label: 'Deodar Forest',
    iconPath: 'M12 3v18m0-15 5 6h-3l4 5H6l4-5H7l5-6Z',
  },
  {
    id: 'chef',
    label: 'Chef On-Call',
    iconPath: 'M4 15h16a6 6 0 0 1-6 5h-4a6 6 0 0 1-6-5Zm8-9v4m-4-3v3m8-3v3',
  },
  {
    id: 'petFriendly',
    label: 'Pet-Friendly',
    iconPath: 'M12 13c-2.5 0-4.5 1.8-4.5 3.8 0 1.2 1 2 2.2 2h4.6c1.2 0 2.2-.8 2.2-2 0-2-2-3.8-4.5-3.8ZM8 9a1.2 1.2 0 1 0 0-2.4A1.2 1.2 0 0 0 8 9Zm8 0a1.2 1.2 0 1 0 0-2.4A1.2 1.2 0 0 0 16 9Z',
  },
  {
    id: 'riverside',
    label: 'Riverside',
    iconPath: 'M3 16c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0M3 20c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0',
  },
  {
    id: 'corbett',
    label: 'Corbett Wilds',
    iconPath: 'M12 4.5C7 4.5 3.5 9 3.5 12s3.5 7.5 8.5 7.5 8.5-4.5 8.5-7.5S17 4.5 12 4.5Zm0 10.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  },
  {
    id: 'groups',
    label: 'Group Getaways',
    iconPath: 'M16 19v-1a4 4 0 0 0-8 0v1m4-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7 8v-1a3 3 0 0 0-2.5-3M3.5 15A3 3 0 0 0 1 18v1',
  },
];

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, NgOptimizedImage, SearchPillComponent, VillaCardComponent],
  template: `
    <section
      class="relative flex min-h-[75vh] flex-col justify-end overflow-hidden bg-[#1F3A32] pb-24 pt-28 text-[#FAF8F5] sm:min-h-[85vh] sm:pb-28"
      (mouseenter)="heroHoverPaused.set(true)"
      (mouseleave)="heroHoverPaused.set(false)"
    >
      @if (activeHeroSlide(); as slide) {
        <img
          [ngSrc]="slide.imageUrl"
          [alt]="slide.name + ' private luxury estate in ' + slide.city"
          width="1600"
          height="900"
          priority
          sizes="100vw"
          [class.animate-ken-burns]="!effectiveHeroPaused()"
          class="absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700"
        />
        @if (isBrowser && slide.videoUrl && !effectiveHeroPaused()) {
          <video
            [src]="slide.videoUrl"
            [poster]="slide.imageUrl"
            autoplay
            muted
            loop
            playsinline
            preload="metadata"
            aria-hidden="true"
            data-testid="hero-autoplay-video"
            class="pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700"
          ></video>
        }
      }
      <div class="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#1C1917]/55 via-[#1C1917]/30 to-[#1C1917]/80"></div>

      <div class="relative z-10 mx-auto w-full max-w-6xl px-4 text-center sm:px-6">
        <p class="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#F2ECE4]">
          Uttarakhand Himalayas &amp; Foothill Sanctuaries
        </p>
        <h1 class="mx-auto mt-3 max-w-4xl font-display text-4xl font-semibold leading-[1.08] text-white sm:text-6xl">
          Handpicked Mountain Villas &amp; Managed Homestays.
        </h1>
        <p class="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-[#FAF8F5]/90 sm:text-base">
          Fully serviced Kumaon &amp; Garhwal estates with dedicated caretakers, oak fireplaces, and home-style Pahadi dining. Vetted in person to luxury hospitality standards.
        </p>

        @if (heroSlides().length > 0 && activeHeroSlide(); as slide) {
          <div class="mt-6 flex flex-wrap items-center justify-center gap-2.5 sm:justify-between">
            <a
              [routerLink]="['/villa', slide.slug]"
              data-testid="hero-featured-link"
              class="inline-flex max-w-full items-center gap-2 rounded-full border border-white/25 bg-[#1C1917]/65 px-4 py-1.5 text-xs font-medium text-[#FAF8F5] backdrop-blur-md transition hover:bg-[#1C1917]/85"
            >
              <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F59E0B]"></span>
              <span class="truncate">{{ slide.name }} · {{ slide.city }}</span>
              @if (slide.hasPanorama360) {
                <span class="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold">360°</span>
              }
              <span aria-hidden="true">→</span>
            </a>

            @if (heroSlides().length > 1) {
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  (click)="prevHeroSlide()"
                  aria-label="Previous featured estate"
                  class="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/25 bg-[#1C1917]/65 text-xs text-white backdrop-blur-md transition hover:bg-white/20"
                >
                  ‹
                </button>
                <div class="flex items-center gap-1.5">
                  @for (s of heroSlides(); track s.slug; let idx = $index) {
                    <button
                      type="button"
                      (click)="selectHeroSlide(idx)"
                      [attr.aria-label]="'Show hero estate ' + (idx + 1)"
                      data-testid="hero-slide-dot"
                      class="h-1.5 rounded-full transition-all"
                      [class.w-5]="heroIndex() === idx"
                      [class.bg-white]="heroIndex() === idx"
                      [class.w-1.5]="heroIndex() !== idx"
                      [class.bg-white/45]="heroIndex() !== idx"
                    ></button>
                  }
                </div>
                <button
                  type="button"
                  (click)="nextHeroSlide()"
                  aria-label="Next featured estate"
                  class="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/25 bg-[#1C1917]/65 text-xs text-white backdrop-blur-md transition hover:bg-white/20"
                >
                  ›
                </button>
                <button
                  type="button"
                  (click)="toggleHeroAutoplay()"
                  [attr.aria-pressed]="!heroAutoplayPaused()"
                  data-testid="hero-autoplay-toggle"
                  class="rounded-full border border-white/25 bg-[#1C1917]/65 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-white backdrop-blur-md transition hover:bg-white/20"
                >
                  {{ heroAutoplayPaused() ? '▶ Play' : '❚❚ Pause' }}
                </button>
              </div>
            }
          </div>
        }
      </div>
    </section>

    <div class="relative z-20 -mt-14 px-4 sm:-mt-10 sm:px-6">
      <app-guest-search-pill
        [(city)]="city"
        [(checkIn)]="checkIn"
        [(checkOut)]="checkOut"
        [(adults)]="adults"
        [(children)]="children"
        [(pets)]="pets"
        (searchSubmitted)="onSearch()"
      />
    </div>

    <section class="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
      <div class="no-scrollbar flex snap-x items-center justify-start gap-2 overflow-x-auto pb-2 lg:flex-wrap lg:justify-center lg:overflow-visible">
        @for (chip of experienceChips; track chip.id) {
          <button
            type="button"
            (click)="setExperience(chip.id)"
            [attr.data-testid]="'exp-chip-' + chip.id"
            class="inline-flex shrink-0 snap-start items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition"
            [class.border-[#1F3A32]]="activeExperience() === chip.id"
            [class.bg-[#1F3A32]]="activeExperience() === chip.id"
            [class.text-[#FAF8F5]]="activeExperience() === chip.id"
            [class.border-[#E7E0D6]]="activeExperience() !== chip.id"
            [class.bg-white]="activeExperience() !== chip.id"
            [class.text-[#1C1917]]="activeExperience() !== chip.id"
          >
            <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" [attr.d]="chip.iconPath" />
            </svg>
            {{ chip.label }}
          </button>
        }
      </div>
    </section>

    <section id="experience" class="mt-8 border-y border-[#E7E0D6] bg-[#F2ECE4]/80 py-5">
      <div class="mx-auto grid max-w-6xl gap-4 px-4 text-xs sm:grid-cols-3 sm:px-6">
        @for (item of trustItems; track item) {
          <div class="flex items-center justify-center gap-2.5 font-medium text-[#1C1917]">
            <span class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#1F3A32] text-[#FAF8F5]">✓</span>
            <span>{{ item }}</span>
          </div>
        }
      </div>
    </section>

    <section id="collections" class="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow-luxury text-[#9A4E2A]">Featured Collection</p>
          <h2 class="mt-1 font-display text-3xl font-semibold text-[#1C1917] sm:text-4xl">
            Featured Uttarakhand Estates for Group Getaways
          </h2>
          <p class="mt-1 text-sm text-[#57534E]">
            Mountain travel transparency, vetted power &amp; Wi-Fi, and entire-villa or room-level stays.
          </p>
        </div>
        <a
          [href]="conciergeUrl()"
          target="_blank"
          rel="noopener"
          data-testid="whatsapp-concierge-btn"
          class="inline-flex items-center gap-2 rounded-full border border-[#0D6B61] bg-white px-4 py-2 text-xs font-semibold text-[#0D6B61] transition hover:bg-[#0D6B61]/10"
        >
          Chat on WhatsApp
        </a>
      </div>

      @if (loading()) {
        <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (item of [1, 2, 3]; track item) {
            <div class="overflow-hidden rounded-2xl border border-[#E7E0D6] bg-white">
              <div class="aspect-[4/3] animate-pulse bg-[#F2ECE4]"></div>
              <div class="space-y-3 p-5">
                <div class="h-3 w-24 animate-pulse rounded bg-[#F2ECE4]"></div>
                <div class="h-6 w-3/4 animate-pulse rounded bg-[#F2ECE4]"></div>
                <div class="h-4 w-1/2 animate-pulse rounded bg-[#F2ECE4]"></div>
              </div>
            </div>
          }
        </div>
      } @else if (loadError()) {
        <div class="mt-8 rounded-2xl border border-[#B91C1C]/30 bg-red-50/70 p-8 text-center" role="alert">
          <p class="text-sm font-medium text-[#B91C1C]">{{ loadError() }}</p>
          <button
            type="button"
            (click)="loadFeatured()"
            class="mt-4 rounded-full bg-[#1F3A32] px-5 py-2 text-xs font-semibold text-[#FAF8F5] hover:bg-[#162B25]"
          >
            Retry
          </button>
        </div>
      } @else if (filteredProperties().length === 0) {
        <div class="mt-8 rounded-2xl border border-[#E7E0D6] bg-white p-10 text-center">
          <p class="font-display text-2xl font-semibold text-[#1C1917]">No published estates match this filter yet.</p>
          <p class="mt-1 text-sm text-[#57534E]">
            @if (activeExperience() !== 'all') {
              Clear the active experience chip or explore all curated Uttarakhand getaways.
            } @else {
              Onboard and publish properties from the Super Admin Console to showcase them here.
            }
          </p>
        </div>
      } @else {
        <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (prop of filteredProperties(); track prop.id) {
            <app-villa-card [property]="prop" [images]="prop.previewMediaUrls ?? []" />
          }
        </div>
      }
    </section>

    <section class="border-t border-[#E7E0D6] bg-[#F2ECE4]/55 py-14">
      <div class="mx-auto max-w-6xl px-4 sm:px-6">
        <p class="eyebrow-luxury text-[#9A4E2A]">Explore Kumaon &amp; Garhwal</p>
        <h2 class="mt-1 font-display text-3xl font-semibold text-[#1C1917]">Curated Uttarakhand Hubs</h2>

        <div class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:grid-rows-2">
          @for (dest of curatedDestinations(); track dest.slug; let idx = $index) {
            <a
              [routerLink]="['/stays', dest.slug]"
              class="group relative flex min-h-48 flex-col justify-end overflow-hidden rounded-2xl border border-[#E7E0D6] bg-[#1F3A32] p-5 text-[#FAF8F5] shadow-luxury"
              [class.lg:col-span-2]="idx === 0"
              [class.lg:row-span-2]="idx === 0"
              [class.lg:min-h-[380px]]="idx === 0"
            >
              @if (dest.imageUrl) {
                <img
                  [ngSrc]="dest.imageUrl"
                  [alt]="dest.name + ' private villas'"
                  width="1200"
                  height="900"
                  sizes="(max-width: 1024px) 100vw, 45vw"
                  loading="lazy"
                  class="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                />
              }
              <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1C1917]/80 via-[#1C1917]/25 to-transparent"></div>
              <div class="relative z-10">
                <p class="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F2ECE4]">
                  Uttarakhand · {{ dest.estateLabel }}
                </p>
                <p class="mt-1 font-display text-2xl font-semibold text-white">{{ dest.name }}</p>
                <p class="mt-0.5 text-xs text-white/80">{{ dest.tagline }}</p>
              </div>
            </a>
          }
        </div>
      </div>
    </section>
  `,
})
export class HomePageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoJsonLdService);
  private readonly auth = inject(AuthStateService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  readonly isBrowser = isPlatformBrowser(this.platformId);

  readonly experienceChips = EXPERIENCE_CHIPS;
  readonly trustItems = TRUST_ITEMS;

  city = 'Mukteshwar';
  checkIn = '';
  checkOut = '';
  adults = 4;
  children = 0;
  pets = 0;

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly properties = signal<PublicPropertyDto[]>([]);
  readonly activeExperience = signal<ExperienceFilter>('all');
  readonly heroIndex = signal(0);
  readonly heroAutoplayPaused = signal(false);
  readonly heroHoverPaused = signal(false);
  readonly effectiveHeroPaused = computed(() => this.heroAutoplayPaused() || this.heroHoverPaused());

  readonly heroSlides = computed(() => {
    const list = this.properties();
    const sorted = [...list].sort((a, b) =>
      a.slug === 'nanda-skyglass-mukteshwar' ? -1 : b.slug === 'nanda-skyglass-mukteshwar' ? 1 : 0,
    );
    return sorted
      .map((prop) => {
        const imageUrl = normalizeMediaUrl(prop.heroImageUrl);
        if (!imageUrl) return null;
        return {
          slug: prop.slug,
          name: prop.name,
          city: prop.city,
          imageUrl,
          videoUrl: normalizeMediaUrl(prop.videoUrl ?? null) || null,
          hasPanorama360: Boolean(prop.hasPanorama360),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .slice(0, 5);
  });

  readonly activeHeroSlide = computed(() => {
    const slides = this.heroSlides();
    if (slides.length === 0) return null;
    const idx = ((this.heroIndex() % slides.length) + slides.length) % slides.length;
    return slides[idx];
  });

  readonly heroImageUrl = computed(() => this.activeHeroSlide()?.imageUrl ?? null);

  readonly filteredProperties = computed(() => {
    const exp = this.activeExperience();
    const list = this.properties();
    if (exp === 'all') return list;
    if (exp === 'groups') return list.filter((p) => p.maxGuests >= 6);
    const re = EXPERIENCE_PATTERNS[exp];
    return list.filter((prop) =>
      re.test(
        `${(prop.amenities ?? []).join(' ')} ${extractMountainMetadata(prop).heatingType ?? ''}`.toLowerCase(),
      ),
    );
  });

  readonly curatedDestinations = computed(() => {
    const base = [
      { name: 'Mukteshwar', matchCity: 'Mukteshwar', slug: 'mukteshwar', tagline: 'Snow-peak orchard glass chalets (7,200 ft)' },
      { name: 'Nainital & Bhimtal', matchCity: 'Nainital', slug: 'nainital', tagline: 'Deodar ridge & lake-view stone estates' },
      { name: 'Mussoorie & Kanatal', matchCity: 'Mussoorie', slug: 'mussoorie', tagline: 'Landour ridge conservatory homes' },
      { name: 'Rishikesh', matchCity: 'Rishikesh', slug: 'rishikesh', tagline: 'Ganga riverfront yoga & plunge sanctuaries' },
      { name: 'Jim Corbett', matchCity: 'Jim Corbett', slug: 'jim-corbett', tagline: 'Mango orchard safari pool manors' },
    ];
    const props = this.properties();
    return base.map((dest) => {
      const matching = props.filter((p) => p.city.toLowerCase() === dest.matchCity.toLowerCase());
      const normalizedHero = normalizeMediaUrl(matching[0]?.heroImageUrl ?? null);
      return {
        ...dest,
        imageUrl: normalizedHero || null,
        estateLabel:
          matching.length > 0
            ? `${matching.length} Managed Estate${matching.length > 1 ? 's' : ''}`
            : 'Curated Collection',
      };
    });
  });

  ngOnInit(): void {
    this.seo.setLodgingBusinessSchema({
      name: 'Haven & Hearth Private Villas',
      description: 'Curated private luxury mountain villas and managed homestays across Uttarakhand.',
      city: 'Mukteshwar',
      state: 'Uttarakhand',
      address: 'Uttarakhand Himalayas, India',
      url: 'https://havenandhearth.in/',
    });
    if (this.isBrowser) {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        this.heroAutoplayPaused.set(true);
      }
      const timer = setInterval(() => {
        if (!this.effectiveHeroPaused() && this.heroSlides().length > 1) {
          this.heroIndex.update((i) => (i + 1) % this.heroSlides().length);
        }
      }, 6000);
      this.destroyRef.onDestroy(() => clearInterval(timer));
    }
    this.loadFeatured();
  }

  prevHeroSlide(): void {
    const len = this.heroSlides().length;
    if (len <= 1) return;
    this.heroIndex.update((i) => (i - 1 + len) % len);
  }

  nextHeroSlide(): void {
    const len = this.heroSlides().length;
    if (len <= 1) return;
    this.heroIndex.update((i) => (i + 1) % len);
  }

  selectHeroSlide(idx: number): void {
    this.heroIndex.set(idx);
  }

  toggleHeroAutoplay(): void {
    this.heroAutoplayPaused.update((v) => !v);
  }

  setExperience(exp: ExperienceFilter): void {
    this.activeExperience.set(exp);
  }

  loadFeatured(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.http.get<PageResponse<PublicPropertyDto>>(`${this.auth.apiBaseUrl}/api/v1/properties`).subscribe({
      next: (page) => {
        this.properties.set(page.content);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.loadError.set(parseProblemError(err, 'Unable to load featured villas right now.').message);
      },
    });
  }

  conciergeUrl(): string {
    const guests = Math.max(1, (this.adults || 1) + (this.children || 0));
    const datePart = this.checkIn && this.checkOut ? ` for ${this.checkIn} to ${this.checkOut}` : '';
    const text = `Hi, I am looking for an Uttarakhand villa in ${this.city || 'Mukteshwar'}${datePart} for ${guests} guests.`;
    return `https://wa.me/919800000000?text=${encodeURIComponent(text)}`;
  }

  onSearch(): void {
    const rawCity = (this.city || '').trim();
    const slugCity = rawCity ? rawCity.toLowerCase().replace(/\s+/g, '-') : 'all';
    const exp = this.activeExperience();
    const queryParams: Record<string, string | number> = {
      adults: this.adults || 1,
      children: this.children || 0,
    };
    if (this.pets > 0) queryParams['pets'] = this.pets;
    if (this.checkIn && this.checkOut) {
      queryParams['checkIn'] = this.checkIn;
      queryParams['checkOut'] = this.checkOut;
    }
    if (exp === 'petFriendly') queryParams['petFriendly'] = 'true';
    if (exp === 'snow' || exp === 'fireplace' || exp === 'chef' || exp === 'groups') {
      queryParams['exp'] = exp;
    }
    void this.router.navigate(['/stays', slugCity], { queryParams });
  }
}
