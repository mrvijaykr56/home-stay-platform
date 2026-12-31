import { isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { normalizeMediaUrl } from '@homestay/shared-models';

@Component({
  selector: 'app-panorama-viewer',
  template: `
    <div
      class="relative h-full w-full select-none overflow-hidden rounded-2xl bg-[#1C1917] text-[#FAF8F5] focus:outline-none focus:ring-2 focus:ring-[#FAF8F5]"
      tabindex="0"
      role="region"
      aria-label="Interactive 360-degree panoramic viewer"
      data-testid="panorama-360-viewer"
      (keydown.arrowleft)="nudgeYaw(-18)"
      (keydown.arrowright)="nudgeYaw(18)"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerUp($event)"
    >
      @if (safeUrl(); as url) {
        <img
          [src]="url"
          [alt]="caption()"
          class="pointer-events-none h-full w-full object-cover"
          [class.opacity-0]="canvasReady()"
          [class.absolute]="canvasReady()"
          [class.inset-0]="canvasReady()"
        />
      }

      @if (isBrowser) {
        <canvas
          #panoCanvas
          class="block h-full w-full cursor-grab active:cursor-grabbing touch-pan-y"
          [class.hidden]="!canvasReady()"
        ></canvas>
      }

      <div class="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-[#1C1917]/75 to-transparent p-3 sm:p-4">
        <div class="inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#1C1917]/70 px-3 py-1 text-[11px] font-semibold backdrop-blur-md">
          <span class="inline-block h-2 w-2 rounded-full bg-[#F59E0B]"></span>
          <span>360° Interactive Tour · {{ yawDegrees() }}°</span>
        </div>
        <span class="hidden rounded-full border border-white/20 bg-[#1C1917]/65 px-3 py-1 text-[11px] text-white/85 backdrop-blur-md sm:inline-flex">
          Drag horizontally or use ← / → keys
        </span>
      </div>

      <div class="absolute bottom-3 right-3 z-10 flex items-center gap-1.5 sm:bottom-4 sm:right-4">
        <button
          type="button"
          (click)="toggleAutoRotate()"
          data-testid="pano-autorotate-btn"
          [attr.aria-pressed]="autoRotate()"
          class="rounded-full border border-white/30 bg-[#1C1917]/80 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md transition hover:bg-[#1F3A32]"
        >
          {{ autoRotate() ? '❚❚ Auto-Orbit' : '▶ Auto-Orbit' }}
        </button>
        <button
          type="button"
          (click)="adjustZoom(-0.15)"
          aria-label="Zoom out 360 view"
          class="rounded-full border border-white/30 bg-[#1C1917]/80 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-[#1F3A32]"
        >
          −
        </button>
        <button
          type="button"
          (click)="adjustZoom(0.15)"
          aria-label="Zoom in 360 view"
          class="rounded-full border border-white/30 bg-[#1C1917]/80 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-[#1F3A32]"
        >
          +
        </button>
      </div>
    </div>
  `,
})
export class PanoramaViewerComponent implements AfterViewInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  readonly isBrowser = isPlatformBrowser(this.platformId);

  readonly imageUrl = input.required<string>();
  readonly caption = input<string>('360° Panoramic Estate View');
  readonly safeUrl = computed(() => normalizeMediaUrl(this.imageUrl()));

  readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('panoCanvas');
  readonly canvasReady = signal(false);
  readonly autoRotate = signal(true);
  readonly zoom = signal(1.12);
  readonly yawNorm = signal(0);
  readonly yawDegrees = computed(() => Math.round((((this.yawNorm() % 1) + 1) % 1) * 360));

  private imgEl: HTMLImageElement | null = null;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private lastTick = 0;
  private dragging = false;
  private lastClientX = 0;
  private lastClientY = 0;
  private pitchNorm = 0.5;
  private velocity = 0;

  constructor() {
    effect(() => {
      const url = this.safeUrl();
      if (this.isBrowser && url) {
        this.loadPanorama(url);
      }
    });
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.autoRotate.set(false);
    }
    const canvas = this.canvasRef()?.nativeElement;
    if (canvas && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.renderFrame());
      this.resizeObserver.observe(canvas);
    }
    this.startLoop();
  }

  ngOnDestroy(): void {
    if (this.rafId !== null && this.isBrowser) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.imgEl = null;
  }

  toggleAutoRotate(): void {
    this.autoRotate.update((v) => !v);
  }

  adjustZoom(delta: number): void {
    this.zoom.update((z) => Math.min(1.85, Math.max(1.0, Number((z + delta).toFixed(2)))));
    this.renderFrame();
  }

  nudgeYaw(degrees: number): void {
    this.autoRotate.set(false);
    this.yawNorm.update((y) => (y + degrees / 360 + 1) % 1);
    this.renderFrame();
  }

  onPointerDown(event: PointerEvent): void {
    if ((event.target as HTMLElement)?.closest('button')) return;
    this.dragging = true;
    this.velocity = 0;
    this.lastClientX = event.clientX;
    this.lastClientY = event.clientY;
    try {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic events without pointer capture support
    }
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.dragging) return;
    const dx = event.clientX - this.lastClientX;
    const dy = event.clientY - this.lastClientY;
    this.lastClientX = event.clientX;
    this.lastClientY = event.clientY;
    const deltaNorm = -dx / 1100;
    this.velocity = deltaNorm;
    this.yawNorm.update((y) => (y + deltaNorm + 10) % 1);
    this.pitchNorm = Math.min(0.95, Math.max(0.05, this.pitchNorm - dy / 420));
    this.renderFrame();
  }

  onPointerUp(event: PointerEvent): void {
    if (!this.dragging) return;
    this.dragging = false;
    try {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    } catch {
      // Ignore release errors
    }
  }

  private loadPanorama(url: string): void {
    this.canvasReady.set(false);
    const img = new Image();
    img.onload = () => {
      this.imgEl = img;
      this.canvasReady.set(true);
      this.renderFrame();
    };
    img.onerror = () => {
      this.canvasReady.set(false);
    };
    img.src = url;
  }

  private startLoop(): void {
    const step = (ts: number) => {
      const dt = this.lastTick ? Math.min(0.05, (ts - this.lastTick) / 1000) : 0;
      this.lastTick = ts;
      if (!this.dragging) {
        if (Math.abs(this.velocity) > 0.00005) {
          this.yawNorm.update((y) => (y + this.velocity + 10) % 1);
          this.velocity *= 0.92;
          this.renderFrame();
        } else if (this.autoRotate() && this.canvasReady()) {
          this.yawNorm.update((y) => (y + dt * 0.025) % 1);
          this.renderFrame();
        }
      }
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  private renderFrame(): void {
    const canvas = this.canvasRef()?.nativeElement;
    const img = this.imgEl;
    if (!canvas || !img || img.width <= 0 || img.height <= 0) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const z = this.zoom();
    const srcH = img.height / z;
    const maxOffsetY = Math.max(0, img.height - srcH);
    const srcY = this.pitchNorm * maxOffsetY;
    const aspect = width / height;
    const srcW = Math.min(img.width, srcH * aspect);
    const startX = (((this.yawNorm() % 1) + 1) % 1) * img.width;

    const firstChunk = Math.min(srcW, img.width - startX);
    const firstDestW = (firstChunk / srcW) * width;
    ctx.drawImage(img, startX, srcY, firstChunk, srcH, 0, 0, firstDestW, height);

    if (firstChunk < srcW) {
      const rem = srcW - firstChunk;
      ctx.drawImage(img, 0, srcY, rem, srcH, firstDestW, 0, width - firstDestW, height);
    }
  }
}
