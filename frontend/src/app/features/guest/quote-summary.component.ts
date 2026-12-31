import { Component, input } from '@angular/core';
import { BookingQuoteResponse, InrCurrencyPipe } from '@homestay/shared-models';

@Component({
  selector: 'app-quote-summary',
  imports: [InrCurrencyPipe],
  template: `
    <div
      class="tabular-nums space-y-2.5 border-t border-[#E7E0D6] pt-4 text-xs text-[#57534E]"
      [attr.data-testid]="testId()"
    >
      <div class="flex justify-between">
        <span>Base tariff ({{ quote().nights }} {{ quote().nights === 1 ? 'night' : 'nights' }})</span>
        <span class="font-medium text-[#1C1917]">{{ quote().baseTariff | inr }}</span>
      </div>
      @if (quote().extraGuestTotal > 0) {
        <div class="flex justify-between">
          <span>Extra guest charges</span>
          <span class="font-medium text-[#1C1917]">{{ quote().extraGuestTotal | inr }}</span>
        </div>
      }
      @if (quote().mealTotal > 0) {
        <div class="flex justify-between">
          <span>Culinary meal package</span>
          <span class="font-medium text-[#1C1917]">{{ quote().mealTotal | inr }}</span>
        </div>
      }
      @if (quote().discountAmount > 0) {
        <div class="flex justify-between font-medium text-[#15803D]">
          <span>Coupon savings ({{ quote().appliedCouponCode }})</span>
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
        <span class="font-medium text-[#1C1917]">{{ quote().gstAmount | inr }}</span>
      </div>
      <div class="flex justify-between rounded-lg bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] text-[#57534E]">
        <span>Refundable security deposit (0% GST)</span>
        <span class="font-medium text-[#1C1917]">{{ quote().securityDeposit | inr }}</span>
      </div>
      <div class="flex items-baseline justify-between border-t border-[#E7E0D6] pt-3 text-sm font-semibold text-[#1C1917]">
        <span>Total Payable</span>
        <span class="text-base text-[#1F3A32]">{{ quote().totalPayable | inr }}</span>
      </div>
    </div>
  `,
})
export class QuoteSummaryComponent {
  readonly quote = input.required<BookingQuoteResponse>();
  readonly testId = input<string>('quote-breakdown');
}
