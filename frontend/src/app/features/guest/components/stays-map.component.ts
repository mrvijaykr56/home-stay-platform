import { Component, computed, input, model, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { InrCurrencyPipe, PublicPropertyDto, extractMountainMetadata } from '@homestay/shared-models';

export interface GeoBoundsSelection {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

interface PositionedPin {
  property: PublicPropertyDto;
  svgX: number;
  svgY: number;
  pillWidth: number;
  priceShort: string;
}

const MIN_LNG_WORLD = 77.65;
const MAX_LNG_WORLD = 80.15;
const MIN_LAT_WORLD = 29.15;
const MAX_LAT_WORLD = 30.85;

@Component({
  selector: 'app-stays-map',
  imports: [RouterLink, InrCurrencyPipe],
  template: `
    <aside
      class="h-fit rounded-2xl border border-[#E7E0D6] bg-white p-4 shadow-luxury lg:sticky lg:top-28"
      data-testid="stays-map-panel"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p class="eyebrow-luxury text-[#9A4E2A]">Interactive Uttarakhand Map</p>
          <h2 class="mt-0.5 font-display text-xl font-semibold text-[#1C1917]">Region &amp; Estate Pins</h2>
        </div>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            (click)="zoomBy(1.35)"
            aria-label="Zoom in map"
            data-testid="map-zoom-in-btn"
            class="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E7E0D6] bg-[#FAF8F5] text-xs font-bold text-[#1C1917] hover:border-[#1F3A32]"
          >
            +
          </button>
          <button
            type="button"
            (click)="zoomBy(0.74)"
            aria-label="Zoom out map"
            data-testid="map-zoom-out-btn"
            class="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E7E0D6] bg-[#FAF8F5] text-xs font-bold text-[#1C1917] hover:border-[#1F3A32]"
          >
            −
          </button>
          <button
            type="button"
            (click)="resetView()"
            data-testid="map-reset-btn"
            class="rounded-full border border-[#E7E0D6] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-[#57534E] hover:text-[#1C1917]"
          >
            Reset
          </button>
        </div>
      </div>

      <div
        class="relative mt-3 h-[360px] overflow-hidden rounded-2xl border border-[#E7E0D6] bg-[#F2ECE4]"
        (pointerdown)="onPointerDown($event)"
        (pointermove)="onPointerMove($event)"
        (pointerup)="onPointerUp()"
        (pointerleave)="onPointerUp()"
        data-testid="stays-interactive-map"
      >
        <svg viewBox="0 0 400 320" class="h-full w-full select-none" role="region" aria-label="Interactive Uttarakhand estate map">
          <rect width="400" height="320" fill="#F2ECE4" />
          <path d="M0 95 Q110 40 220 82 T400 65 L400 320 L0 320 Z" fill="#FAF8F5" opacity="0.7" />
          <path d="M0 190 Q140 140 260 185 T400 170" fill="none" stroke="#1F3A32" stroke-opacity="0.14" stroke-width="1.5" />
          <path d="M35 280 Q150 220 270 255 T380 230" fill="none" stroke="#9A4E2A" stroke-opacity="0.14" stroke-width="1.2" stroke-dasharray="4 4" />
          <text x="18" y="32" fill="#57534E" font-size="9" font-weight="600" letter-spacing="1.5">GARHWAL PEAKS</text>
          <text x="275" y="42" fill="#57534E" font-size="9" font-weight="600" letter-spacing="1.5">KUMAON RIDGE</text>
          <text x="110" y="278" fill="#57534E" font-size="8.5" letter-spacing="1">CORBETT FOOTHILLS &amp; GANGA CORRIDOR</text>

          @for (pin of pins(); track pin.property.id) {
            @let active = isHighlighted(pin.property.id);
            <g
              role="button"
              tabindex="0"
              class="cursor-pointer focus:outline-none"
              [attr.transform]="'translate(' + pin.svgX + ',' + pin.svgY + ')'"
              [attr.aria-label]="pin.property.name + ' ' + pin.priceShort"
              [attr.data-testid]="'map-pin-' + pin.property.slug"
              (click)="selectPin(pin.property)"
              (keydown.enter)="selectPin(pin.property)"
              (keydown.space)="$event.preventDefault(); selectPin(pin.property)"
              (mouseenter)="hoveredPropertyId.set(pin.property.id)"
              (mouseleave)="hoveredPropertyId.set(null)"
            >
              <rect
                [attr.x]="-pin.pillWidth / 2"
                y="-13"
                [attr.width]="pin.pillWidth"
                height="26"
                rx="13"
                [attr.fill]="active ? '#1F3A32' : '#FFFFFF'"
                [attr.stroke]="active ? '#1F3A32' : '#D6CDC0'"
                stroke-width="1.2"
              />
              <text
                x="0"
                y="4"
                text-anchor="middle"
                font-size="11"
                font-weight="600"
                [attr.fill]="active ? '#FAF8F5' : '#1C1917'"
              >
                {{ pin.priceShort }}
              </text>
            </g>
          }
        </svg>

        <div class="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
          <button
            type="button"
            (click)="emitVisibleBoundsSearch()"
            data-testid="map-search-area-btn"
            class="rounded-full border border-[#1F3A32] bg-[#FAF8F5]/95 px-3.5 py-1.5 text-[11px] font-semibold text-[#1F3A32] shadow-sm backdrop-blur-md transition hover:bg-[#1F3A32] hover:text-white"
          >
            Search Visible Area
          </button>
          @if (boundsActive()) {
            <button
              type="button"
              (click)="boundsCleared.emit()"
              data-testid="map-clear-bounds-btn"
              class="rounded-full bg-[#1C1917]/80 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md"
            >
              Show All Areas
            </button>
          }
        </div>
      </div>

      @if (selectedProperty(); as sel) {
        @let meta = mountainMeta(sel);
        <div class="mt-3 rounded-xl border border-[#1F3A32]/30 bg-[#FAF8F5] p-3 text-xs" data-testid="map-selected-card">
          <div class="flex items-start justify-between gap-2">
            <div>
              <p class="font-semibold text-[#1C1917]">{{ sel.name }}</p>
              <p class="text-[11px] text-[#57534E]">
                {{ sel.city }}
                @if (meta.altitudeFormatted; as alt) {
                  · {{ alt }}
                }
              </p>
            </div>
            @if (sel.startingNightlyPrice) {
              <span class="tabular-nums font-semibold text-[#1F3A32]">
                {{ sel.startingNightlyPrice | inr:0 }}/n
              </span>
            }
          </div>
          <div class="mt-2 flex items-center justify-between gap-2 border-t border-[#E7E0D6] pt-2">
            <a
              [routerLink]="['/villa', sel.slug]"
              [queryParams]="detailQueryParams()"
              class="font-semibold text-[#1F3A32] hover:underline"
            >
              View →
            </a>
            @if (sel.latitude !== null && sel.longitude !== null) {
              <a
                [href]="'https://maps.google.com/?q=' + sel.latitude + ',' + sel.longitude"
                target="_blank"
                rel="noopener noreferrer"
                class="text-[11px] font-medium text-[#9A4E2A] hover:underline"
              >
                Google Maps Pin ({{ sel.latitude.toFixed(3) }}, {{ sel.longitude.toFixed(3) }}) ↗
              </a>
            }
          </div>
        </div>
      }
    </aside>
  `,
})
export class StaysMapComponent {
  readonly properties = input.required<PublicPropertyDto[]>();
  readonly detailQueryParams = input<Record<string, string | number>>({});
  readonly boundsActive = input<boolean>(false);

  readonly hoveredPropertyId = model<string | null>(null);
  readonly boundsSearched = output<GeoBoundsSelection>();
  readonly boundsCleared = output<void>();

  readonly selectedPropertyId = signal<string | null>(null);
  private readonly zoom = signal(1);
  private readonly centerLat = signal((MIN_LAT_WORLD + MAX_LAT_WORLD) / 2);
  private readonly centerLng = signal((MIN_LNG_WORLD + MAX_LNG_WORLD) / 2);

  private dragStart: { x: number; y: number; lat: number; lng: number } | null = null;

  readonly selectedProperty = computed(() => {
    const id = this.selectedPropertyId();
    const list = this.properties();
    if (list.length === 0) return null;
    return list.find((p) => p.id === id) ?? list[0];
  });

  readonly currentBounds = computed<GeoBoundsSelection>(() => {
    const halfLat = (MAX_LAT_WORLD - MIN_LAT_WORLD) / (2 * this.zoom());
    const halfLng = (MAX_LNG_WORLD - MIN_LNG_WORLD) / (2 * this.zoom());
    const cLat = this.centerLat();
    const cLng = this.centerLng();
    return {
      minLat: Number((cLat - halfLat).toFixed(4)),
      maxLat: Number((cLat + halfLat).toFixed(4)),
      minLng: Number((cLng - halfLng).toFixed(4)),
      maxLng: Number((cLng + halfLng).toFixed(4)),
    };
  });

  readonly pins = computed<PositionedPin[]>(() => {
    const b = this.currentBounds();
    const latSpan = Math.max(0.05, b.maxLat - b.minLat);
    const lngSpan = Math.max(0.05, b.maxLng - b.minLng);
    return this.properties()
      .filter((p) => p.latitude !== null && p.longitude !== null)
      .map((p) => {
        const ratioX = (Number(p.longitude) - b.minLng) / lngSpan;
        const ratioY = 1 - (Number(p.latitude) - b.minLat) / latSpan;
        const svgX = Math.round(Math.max(40, Math.min(360, ratioX * 400)));
        const svgY = Math.round(Math.max(36, Math.min(248, ratioY * 320)));
        const amount = p.stayTotal !== null ? p.stayTotal : p.startingNightlyPrice;
        const priceShort = amount ? `₹${Math.round(amount / 1000)}k` : p.city;
        const pillWidth = Math.max(48, priceShort.length * 8 + 18);
        return { property: p, svgX, svgY, pillWidth, priceShort };
      });
  });

  isHighlighted(id: string): boolean {
    return this.hoveredPropertyId() === id || this.selectedProperty()?.id === id;
  }

  selectPin(prop: PublicPropertyDto): void {
    this.selectedPropertyId.set(prop.id);
    this.hoveredPropertyId.set(prop.id);
  }

  mountainMeta(prop: PublicPropertyDto) {
    return extractMountainMetadata(prop);
  }

  zoomBy(factor: number): void {
    this.zoom.update((z) => Math.max(0.75, Math.min(4.0, Number((z * factor).toFixed(2)))));
  }

  resetView(): void {
    this.zoom.set(1);
    this.centerLat.set((MIN_LAT_WORLD + MAX_LAT_WORLD) / 2);
    this.centerLng.set((MIN_LNG_WORLD + MAX_LNG_WORLD) / 2);
    this.boundsCleared.emit();
  }

  emitVisibleBoundsSearch(): void {
    this.boundsSearched.emit(this.currentBounds());
  }

  onPointerDown(event: PointerEvent): void {
    if ((event.target as Element)?.closest('[role="button"]')) return;
    this.dragStart = {
      x: event.clientX,
      y: event.clientY,
      lat: this.centerLat(),
      lng: this.centerLng(),
    };
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.dragStart) return;
    const dx = event.clientX - this.dragStart.x;
    const dy = event.clientY - this.dragStart.y;
    const b = this.currentBounds();
    const lngPerPx = (b.maxLng - b.minLng) / 360;
    const latPerPx = (b.maxLat - b.minLat) / 320;
    this.centerLng.set(this.dragStart.lng - dx * lngPerPx);
    this.centerLat.set(this.dragStart.lat + dy * latPerPx);
  }

  onPointerUp(): void {
    this.dragStart = null;
  }
}
