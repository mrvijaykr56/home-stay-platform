import { isPlatformBrowser } from '@angular/common';
import { Component, PLATFORM_ID, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  InrCurrencyPipe,
  PublicPropertyDto,
  ShortlistDto,
  ToastService,
  normalizeMediaUrl,
  parseProblemError,
} from '@homestay/shared-models';
import { GuestShortlistStoreService } from './guest-shortlist-store.service';

@Component({
  selector: 'app-shortlist-page',
  imports: [RouterLink, InrCurrencyPipe],
  template: `
    <div class="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      @if (loading()) {
        <div class="space-y-4">
          <div class="h-10 w-1/2 animate-pulse rounded-xl bg-[#F2ECE4]"></div>
          <div class="grid gap-6 sm:grid-cols-2">
            <div class="h-72 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
            <div class="h-72 animate-pulse rounded-2xl bg-[#F2ECE4]"></div>
          </div>
        </div>
      } @else if (errorMsg()) {
        <div
          class="rounded-2xl border border-[#B91C1C]/30 bg-red-50/70 p-8 text-center"
          role="alert"
          data-testid="shortlist-error-banner"
        >
          <p class="font-display text-2xl font-semibold text-[#B91C1C]">{{ errorMsg() }}</p>
          <a
            routerLink="/"
            class="mt-4 inline-block rounded-full bg-[#1F3A32] px-5 py-2 text-xs font-semibold text-[#FAF8F5]"
          >
            Browse Uttarakhand Estates
          </a>
        </div>
      } @else if (shortlist(); as list) {
        <div class="rounded-3xl border border-[#E7E0D6] bg-white p-6 shadow-luxury sm:p-8" data-testid="shortlist-board">
          <div class="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E0D6] pb-5">
            <div>
              <p class="eyebrow-luxury text-[#9A4E2A]">Collaborative Group Shortlist</p>
              <h1 class="mt-1 font-display text-3xl font-semibold text-[#1C1917] sm:text-4xl">
                {{ list.title }}
              </h1>
              <p class="tabular-nums mt-1.5 text-xs text-[#57534E]">
                {{ list.properties.length }} curated estates · {{ list.adults }} adults
                @if (list.children > 0) {
                  , {{ list.children }} children
                }
                @if (list.checkIn && list.checkOut) {
                  · {{ list.checkIn }} → {{ list.checkOut }}
                }
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                (click)="copyShareLink()"
                data-testid="shortlist-copy-link-btn"
                class="rounded-full border border-[#1F3A32] bg-[#FAF8F5] px-4 py-2 text-xs font-semibold text-[#1F3A32] transition hover:bg-[#1F3A32] hover:text-white"
              >
                Copy Group Link
              </button>
              <a
                [href]="whatsappShareUrl()"
                target="_blank"
                rel="noopener"
                data-testid="shortlist-whatsapp-share-btn"
                class="rounded-full bg-[#0D6B61] px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90"
              >
                Share on WhatsApp
              </a>
            </div>
          </div>

          <div class="mt-6 grid gap-5 sm:grid-cols-2">
            @for (prop of sortedProperties(); track prop.id) {
              @let voteCount = list.votes[prop.id] || 0;
              <article
                class="flex flex-col overflow-hidden rounded-2xl border border-[#E7E0D6] bg-[#FAF8F5]"
                [attr.data-testid]="'shortlist-item-' + prop.slug"
              >
                @if (safeImageUrl(prop.heroImageUrl); as imgUrl) {
                  <img
                    [src]="imgUrl"
                    [alt]="prop.name"
                    class="h-48 w-full object-cover"
                  />
                }
                <div class="flex flex-1 flex-col p-5">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <p class="eyebrow-luxury text-[10px]">{{ prop.city }}, {{ prop.state }}</p>
                      <h2 class="mt-1 font-display text-2xl font-semibold text-[#1C1917]">{{ prop.name }}</h2>
                    </div>
                    <span
                      class="tabular-nums rounded-full bg-[#F2ECE4] px-3 py-1 text-xs font-semibold text-[#1F3A32]"
                      [attr.data-testid]="'shortlist-votes-' + prop.slug"
                    >
                      {{ voteCount }} {{ voteCount === 1 ? 'vote' : 'votes' }}
                    </span>
                  </div>

                  <p class="mt-2 text-xs text-[#57534E]">
                    {{ prop.bedroomCount }} Bedrooms · Up to {{ prop.maxGuests }} Guests
                    @if (prop.averageRating; as rating) {
                      · ★ {{ rating.toFixed(1) }}
                    }
                  </p>

                  <div class="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[#E7E0D6] pt-4">
                    <div class="tabular-nums text-sm font-semibold text-[#1C1917]">
                      @if (prop.stayTotal !== null && prop.nights) {
                        {{ prop.stayTotal | inr:0 }} <span class="text-xs font-normal text-[#57534E]">({{ prop.nights }}n)</span>
                      } @else if (prop.startingNightlyPrice !== null) {
                        {{ prop.startingNightlyPrice | inr:0 }} <span class="text-xs font-normal text-[#57534E]">/ night</span>
                      }
                    </div>
                    <div class="flex items-center gap-2">
                      <button
                        type="button"
                        (click)="castVote(prop)"
                        [disabled]="votingPropertyId() === prop.id"
                        [attr.data-testid]="'shortlist-vote-btn-' + prop.slug"
                        class="rounded-full bg-[#1F3A32] px-4 py-1.5 text-xs font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] disabled:opacity-50"
                      >
                        ▲ Upvote
                      </button>
                      <a
                        [routerLink]="['/villa', prop.slug]"
                        [queryParams]="detailParams()"
                        class="rounded-full border border-[#E7E0D6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C1917] hover:border-[#1F3A32]"
                      >
                        Inspect →
                      </a>
                    </div>
                  </div>
                </div>
              </article>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class ShortlistPageComponent {
  private readonly store = inject(GuestShortlistStoreService);
  private readonly toast = inject(ToastService);
  private readonly platformId = inject(PLATFORM_ID);

  readonly token = input.required<string>();
  readonly safeImageUrl = normalizeMediaUrl;
  readonly loading = signal(true);
  readonly errorMsg = signal<string | null>(null);
  readonly shortlist = signal<ShortlistDto | null>(null);
  readonly votingPropertyId = signal<string | null>(null);

  readonly sortedProperties = computed(() => {
    const list = this.shortlist();
    if (!list) return [];
    return [...list.properties].sort(
      (a, b) => (list.votes[b.id] ?? 0) - (list.votes[a.id] ?? 0),
    );
  });

  constructor() {
    effect(() => {
      const t = this.token();
      untracked(() => {
        this.loading.set(true);
        this.errorMsg.set(null);
        this.store.getShortlist(t).subscribe({
          next: (data) => {
            this.shortlist.set(data);
            this.loading.set(false);
          },
          error: (err) => {
            this.loading.set(false);
            this.errorMsg.set(parseProblemError(err, 'Shared shortlist was not found.').message);
          },
        });
      });
    });
  }

  detailParams(): Record<string, string | number> {
    const list = this.shortlist();
    if (!list) return {};
    const params: Record<string, string | number> = {
      adults: list.adults,
      children: list.children,
    };
    if (list.checkIn && list.checkOut) {
      params['checkIn'] = list.checkIn;
      params['checkOut'] = list.checkOut;
    }
    return params;
  }

  castVote(prop: PublicPropertyDto): void {
    const list = this.shortlist();
    if (!list || this.votingPropertyId()) return;
    this.votingPropertyId.set(prop.id);
    this.store.vote(list.shareToken, prop.id).subscribe({
      next: (updated) => {
        this.shortlist.set(updated);
        this.votingPropertyId.set(null);
        this.toast.success(`Voted for ${prop.name}.`);
      },
      error: (err) => {
        this.votingPropertyId.set(null);
        this.toast.error(parseProblemError(err, 'Could not record vote right now.').message);
      },
    });
  }

  copyShareLink(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const url = window.location.href;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url).then(
        () => this.toast.success('Group shortlist link copied!'),
        () => this.toast.info(`Share link: ${url}`),
      );
    } else {
      this.toast.info(`Share link: ${url}`);
    }
  }

  whatsappShareUrl(): string {
    const list = this.shortlist();
    const url = isPlatformBrowser(this.platformId) ? window.location.href : '';
    const msg = `Hey everyone! Vote on our ${list?.title ?? 'Uttarakhand Villa Shortlist'}: ${url}`;
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }
}
