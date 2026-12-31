import { Component, input } from '@angular/core';
import { BookingQuoteResponse, InrCurrencyPipe } from '@homestay/shared-models';

@Component({
  selector: 'app-quote-summary',
  imports: [InrCurrencyPipe],
  template: `
    <div
      class="space-y-2 border-t border-stone-100 pt-4 text-xs text-stone-700"
      [attr.data-testid]="testId()"
    >
      <div class="flex justify-between">
        <span>Base tariff ({{ quote().nights }} nights)</span>
        <span>{{ quote().baseTariff | inr }}</span>
      </div>
      @if (quote().extraGuestTotal > 0) {
        <div class="flex justify-between">
          <span>Extra guest charges</span>
          <span>{{ quote().extraGuestTotal | inr }}</span>
        </div>
      }
      @if (quote().mealTotal > 0) {
        <div class="flex justify-between">
          <span>Meal plan</span>
          <span>{{ quote().mealTotal | inr }}</span>
        </div>
      }
      @if (quote().discountAmount > 0) {
        <div class="flex justify-between text-emerald-700">
          <span>Coupon ({{ quote().appliedCouponCode }})</span>
          <span>-{{ quote().discountAmount | inr }}</span>
        </div>
      }
      <div class="flex justify-between">
        @if (quote().igstAmount > 0) {
          <span>GST ({{ quote().appliedGstPct }}% · IGST {{ quote().igstAmount | inr }})</span>
        } @else {
          <span>
            GST ({{ quote().appliedGstPct }}% · CGST {{ quote().cgstAmount | inr }} + SGST
            {{ quote().sgstAmount | inr }})
          </span>
        }
        <span>{{ quote().gstAmount | inr }}</span>
      </div>
      <div class="flex justify-between text-stone-500">
        <span>Refundable security deposit (0% GST)</span>
        <span>{{ quote().securityDeposit | inr }}</span>
      </div>
      <div class="flex justify-between border-t border-stone-200 pt-2 text-sm font-semibold text-stone-900">
        <span>Total Payable</span>
        <span>{{ quote().totalPayable | inr }}</span>
      </div>
    </div>
  `,
})
export class QuoteSummaryComponent {
  readonly quote = input.required<BookingQuoteResponse>();
  readonly testId = input<string>('quote-breakdown');
}
