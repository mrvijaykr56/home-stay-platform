import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthStateService, parseProblemError } from '@homestay/shared-models';

@Component({
  selector: 'app-ops-login',
  imports: [FormsModule],
  template: `
    <div class="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-slate-100 p-4">
      <div class="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 class="text-xl font-semibold text-slate-900">Caretaker Login</h1>
        <p class="mt-1 text-sm text-slate-600">Passwordless Mobile OTP authentication.</p>
        @if (errorMsg()) {
          <div class="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
            {{ errorMsg() }}
          </div>
        }
        <form (ngSubmit)="otpSent() ? verifyOtp() : sendOtp()" class="mt-5 flex flex-col gap-4">
          <div>
            <label for="ops-phone" class="block text-xs font-semibold uppercase text-slate-500">Mobile Number</label>
            <input
              id="ops-phone"
              type="tel"
              name="phone"
              [(ngModel)]="phone"
              required
              data-testid="ops-login-phone"
              class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
            />
          </div>
          @if (otpSent()) {
            <div>
              <label for="ops-otp" class="block text-xs font-semibold uppercase text-slate-500">6-Digit OTP</label>
              <input
                id="ops-otp"
                type="text"
                name="otp"
                [(ngModel)]="otp"
                required
                data-testid="ops-login-otp"
                class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              />
            </div>
          }
          <button
            type="submit"
            [disabled]="submitting()"
            data-testid="ops-login-submit"
            class="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {{ submitting() ? 'Please wait...' : otpSent() ? 'Verify OTP' : 'Send OTP' }}
          </button>
        </form>
      </div>
    </div>
  `,
})
export class OpsLoginPageComponent {
  private readonly auth = inject(AuthStateService);
  private readonly router = inject(Router);
  phone = '';
  otp = '';
  readonly otpSent = signal(false);
  readonly submitting = signal(false);
  readonly errorMsg = signal<string | null>(null);

  sendOtp(): void {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.errorMsg.set(null);
    this.auth.sendOtp(this.phone).subscribe({
      next: () => {
        this.submitting.set(false);
        this.otpSent.set(true);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(parseProblemError(err, 'Failed to send OTP').message);
      },
    });
  }

  verifyOtp(): void {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.errorMsg.set(null);
    this.auth.verifyOtp({ phone: this.phone, otp: this.otp }).subscribe({
      next: (res) => {
        this.submitting.set(false);
        if (res.user.role !== 'CARETAKER' && res.user.role !== 'ADMIN') {
          this.auth.clearSession();
          this.errorMsg.set('CARETAKER role required.');
          return;
        }
        void this.router.navigate(['/today']);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(parseProblemError(err, 'Invalid OTP').message);
      },
    });
  }
}
