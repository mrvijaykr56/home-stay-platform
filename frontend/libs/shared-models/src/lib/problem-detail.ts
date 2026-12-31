import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { ProblemDetailDto } from './models';

export interface ParsedProblemError {
  status: number;
  code: string;
  message: string;
  fieldErrors: Record<string, string>;
  retryAfterSeconds: number | null;
}

export type ToastKind = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  kind: ToastKind;
  text: string;
}

export function parseProblemError(err: unknown, fallback = 'Operation failed'): ParsedProblemError {
  if (!(err instanceof HttpErrorResponse)) {
    const maybe = err as { error?: ProblemDetailDto; message?: string; status?: number } | null;
    const payload = maybe?.error;
    const msg = payload?.detail || payload?.message || maybe?.message || fallback;
    return {
      status: maybe?.status ?? 0,
      code: payload?.code || 'ERROR',
      message: msg,
      fieldErrors: payload?.fieldErrors ?? {},
      retryAfterSeconds: null,
    };
  }

  if (err.status === 0) {
    return {
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach server. Check your network connection and retry.',
      fieldErrors: {},
      retryAfterSeconds: null,
    };
  }

  const rawHeader = err.headers?.get('Retry-After');
  const parsedRetry = rawHeader ? Number(rawHeader) : NaN;
  const retryAfterSeconds = Number.isFinite(parsedRetry) && parsedRetry > 0 ? Math.ceil(parsedRetry) : null;

  const body =
    err.error && typeof err.error === 'object'
      ? (err.error as ProblemDetailDto)
      : undefined;
  const fieldErrors = body?.fieldErrors ?? {};
  const rawMessage = typeof err.message === 'string' ? err.message : '';
  const isTransportMessage = rawMessage.startsWith('Http failure response');
  const baseMessage =
    body?.detail ||
    body?.message ||
    (err.status >= 500 || isTransportMessage ? fallback : rawMessage || fallback);

  if (err.status === 429 && retryAfterSeconds !== null) {
    const waitLabel =
      retryAfterSeconds >= 60
        ? `${Math.ceil(retryAfterSeconds / 60)}m`
        : `${retryAfterSeconds}s`;
    return {
      status: err.status,
      code: body?.code || 'RATE_LIMIT_EXCEEDED',
      message: `${baseMessage} (Retry after ${waitLabel}.)`,
      fieldErrors,
      retryAfterSeconds,
    };
  }

  return {
    status: err.status,
    code: body?.code || (err.status ? `HTTP_${err.status}` : 'ERROR'),
    message: baseMessage,
    fieldErrors,
    retryAfterSeconds,
  };
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly _toasts = signal<ToastItem[]>([]);
  readonly toasts = this._toasts.asReadonly();
  private seq = 0;

  show(kind: ToastKind, text: string, durationMs = 4500): string {
    const id = `toast-${++this.seq}`;
    this._toasts.update((list) => [...list.slice(-3), { id, kind, text }]);
    if (isPlatformBrowser(this.platformId) && durationMs > 0) {
      setTimeout(() => this.dismiss(id), durationMs);
    }
    return id;
  }

  success(text: string): string {
    return this.show('success', text);
  }

  error(text: string): string {
    return this.show('error', text, 6500);
  }

  info(text: string): string {
    return this.show('info', text);
  }

  warning(text: string): string {
    return this.show('warning', text, 5500);
  }

  dismiss(id: string): void {
    this._toasts.update((list) => list.filter((t) => t.id !== id));
  }
}

@Component({
  selector: 'lib-toast-host',
  template: `
    @if (toast.toasts().length > 0) {
      <div
        class="pointer-events-none fixed right-4 bottom-4 z-[90] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
        aria-live="polite"
        data-testid="toast-host"
      >
        @for (item of toast.toasts(); track item.id) {
          <div
            role="status"
            data-testid="toast-item"
            class="pointer-events-auto flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium shadow-lg"
            [class.border-emerald-300]="item.kind === 'success'"
            [class.bg-emerald-50]="item.kind === 'success'"
            [class.text-emerald-950]="item.kind === 'success'"
            [class.border-red-300]="item.kind === 'error'"
            [class.bg-red-50]="item.kind === 'error'"
            [class.text-red-950]="item.kind === 'error'"
            [class.border-amber-300]="item.kind === 'warning'"
            [class.bg-amber-50]="item.kind === 'warning'"
            [class.text-amber-950]="item.kind === 'warning'"
            [class.border-slate-300]="item.kind === 'info'"
            [class.bg-white]="item.kind === 'info'"
            [class.text-slate-900]="item.kind === 'info'"
          >
            <span class="leading-relaxed">{{ item.text }}</span>
            <button
              type="button"
              (click)="toast.dismiss(item.id)"
              aria-label="Dismiss notification"
              class="shrink-0 rounded px-1.5 py-0.5 text-current/70 hover:bg-black/5 hover:text-current"
            >
              ×
            </button>
          </div>
        }
      </div>
    }
  `,
})
export class ToastHostComponent {
  readonly toast = inject(ToastService);
}
