import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthStateService, parseProblemError } from '@homestay/shared-models';

@Component({
  selector: 'app-owner-login',
  imports: [FormsModule],
  template: `
    <div class="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-stone-100 p-4">
      <div class="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h1 class="text-xl font-semibold text-stone-900">Homeowner Portal</h1>
        <p class="mt-1 text-sm text-stone-600">Sign in to manage personal stay blocks and monthly payouts.</p>
        @if (errorMsg()) {
          <div class="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
            {{ errorMsg() }}
          </div>
        }
        <form (ngSubmit)="submit()" class="mt-5 flex flex-col gap-4">
          <div>
            <label for="owner-email" class="block text-xs font-semibold uppercase text-stone-500">Email</label>
            <input
              id="owner-email"
              type="email"
              name="email"
              [(ngModel)]="email"
              required
              data-testid="owner-login-email"
              class="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-amber-800"
            />
          </div>
          <div>
            <label for="owner-password" class="block text-xs font-semibold uppercase text-stone-500">Password</label>
            <input
              id="owner-password"
              type="password"
              name="password"
              [(ngModel)]="password"
              required
              data-testid="owner-login-password"
              class="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-amber-800"
            />
          </div>
          <button
            type="submit"
            [disabled]="submitting()"
            data-testid="owner-login-submit"
            class="w-full rounded-xl bg-amber-800 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-900 disabled:opacity-50"
          >
            {{ submitting() ? 'Signing in...' : 'Sign In' }}
          </button>
        </form>
      </div>
    </div>
  `,
})
export class OwnerLoginPageComponent {
  private readonly auth = inject(AuthStateService);
  private readonly router = inject(Router);
  email = '';
  password = '';
  readonly submitting = signal(false);
  readonly errorMsg = signal<string | null>(null);

  submit(): void {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.errorMsg.set(null);
    this.auth.loginWithPassword({ email: this.email, password: this.password }).subscribe({
      next: (res) => {
        this.submitting.set(false);
        if (res.user.role !== 'OWNER' && res.user.role !== 'ADMIN') {
          this.auth.clearSession();
          this.errorMsg.set('OWNER account required.');
          return;
        }
        void this.router.navigate(['/dashboard']);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(parseProblemError(err, 'Login failed').message);
      },
    });
  }
}
