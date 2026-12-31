import { Component, EventEmitter, Output, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthResponse, AuthStateService, parseProblemError } from '@homestay/shared-models';

@Component({
  selector: 'app-otp-login-form',
  imports: [FormsModule],
  template: `
    @if (errorMsg()) {
      <div class="mb-4 rounded-xl border border-[#B91C1C]/30 bg-red-50/80 p-3 text-sm text-[#B91C1C]" role="alert" data-testid="login-error">
        {{ errorMsg() }}
      </div>
    }

    <form (ngSubmit)="otpSent() ? verifyOtp() : sendOtp()" class="flex flex-col gap-4">
      <div>
        <label for="login-phone" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
          Mobile Number
        </label>
        <input
          id="login-phone"
          type="tel"
          name="phone"
          [(ngModel)]="phone"
          placeholder="+919876543210"
          required
          data-testid="login-phone-input"
          class="luxury-input tabular-nums mt-1.5 w-full px-3.5 py-2.5 text-sm"
        />
      </div>
      @if (otpSent()) {
        <div>
          <label for="login-otp" class="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#57534E]">
            6-Digit Verification Code
          </label>
          <input
            id="login-otp"
            type="text"
            name="otp"
            [(ngModel)]="otp"
            inputmode="numeric"
            autocomplete="one-time-code"
            placeholder="Enter 6-digit code"
            required
            data-testid="login-otp-input"
            class="luxury-input tabular-nums mt-1.5 w-full px-3.5 py-2.5 text-sm"
          />
        </div>
      }
      <button
        type="submit"
        [disabled]="submitting()"
        data-testid="login-otp-submit"
        class="w-full rounded-full bg-[#1F3A32] py-3 text-sm font-semibold text-[#FAF8F5] transition hover:bg-[#162B25] disabled:opacity-50"
      >
        {{ submitting() ? 'Please wait...' : otpSent() ? 'Verify & Continue' : 'Send Verification Code' }}
      </button>
      @if (helperText()) {
        <p class="text-center text-[11px] leading-relaxed text-[#57534E]">
          {{ helperText() }}
        </p>
      }
    </form>
  `,
})
export class OtpLoginFormComponent {
  private readonly auth = inject(AuthStateService);

  readonly helperText = input<string>('No password needed — we will text a one-time code to verify your mobile.');
  @Output() readonly authenticated = new EventEmitter<AuthResponse>();

  readonly otpSent = signal(false);
  readonly submitting = signal(false);
  readonly errorMsg = signal<string | null>(null);

  phone = '';
  otp = '';

  clearError(): void {
    this.errorMsg.set(null);
  }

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
        this.errorMsg.set(parseProblemError(err, 'Failed to send verification code').message);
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
        this.authenticated.emit(res);
      },
      error: (err) => {
        this.submitting.set(false);
        this.errorMsg.set(parseProblemError(err, 'Invalid verification code').message);
      },
    });
  }
}
