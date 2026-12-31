export type UserRole = 'GUEST' | 'OWNER' | 'CARETAKER' | 'ADMIN';
export type UnitType = 'ENTIRE_VILLA' | 'ROOM';
export type DiscountType = 'PERCENTAGE' | 'FLAT';
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';
export type BookingSource = 'DIRECT' | 'WHATSAPP' | 'OTA';
export type GuestIdType = 'AADHAAR' | 'PASSPORT' | 'DRIVING_LICENSE' | 'VOTER_ID';

export interface UserSummaryDto {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: UserRole;
}

export interface AuthResponse {
  accessToken: string;
  user: UserSummaryDto;
}

export interface OtpSendRequest {
  phone: string;
}

export interface OtpSendResponse {
  ttlSeconds: number;
}

export interface OtpVerifyRequest {
  phone: string;
  otp: string;
}

export interface PasswordLoginRequest {
  email: string;
  password: string;
}

export interface PropertyDto {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  city: string;
  state: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  gstRegistered: boolean;
  gstin: string | null;
  commissionPct: number;
  securityDepositDefault: number;
  amenities: string[];
  policies: Record<string, unknown>;
  published: boolean;
  createdAt: string;
}

export interface PropertyUpsertRequest {
  ownerId: string;
  name: string;
  slug: string;
  city: string;
  state: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  gstRegistered: boolean;
  gstin: string | null;
  commissionPct: number;
  securityDepositDefault: number;
  amenities: string[];
  policies: Record<string, unknown>;
}

export interface UnitDto {
  id: string;
  propertyId: string;
  parentUnitId: string | null;
  name: string;
  unitType: UnitType;
  baseGuests: number;
  maxGuests: number;
  weekdayPrice: number;
  weekendPrice: number;
  extraGuestPrice: number;
  active: boolean;
}

export interface UnitUpsertRequest {
  parentUnitId: string | null;
  name: string;
  unitType: UnitType;
  baseGuests: number;
  maxGuests: number;
  weekdayPrice: number;
  weekendPrice: number;
  extraGuestPrice: number;
}

export interface PropertyMediaDto {
  id: string;
  propertyId: string;
  r2Key: string;
  cdnUrl: string;
  caption: string | null;
  displayOrder: number;
  hero: boolean;
  createdAt: string;
}

export interface PublicPropertyMediaDto {
  id: string;
  propertyId: string;
  cdnUrl: string;
  caption: string | null;
  displayOrder: number;
  hero: boolean;
  createdAt: string;
}

export interface PropertyPublishRequest {
  published: boolean;
}

export interface ActiveToggleRequest {
  active: boolean;
}

export interface PropertyMediaUpdateRequest {
  caption: string | null;
  displayOrder: number | null;
  hero: boolean | null;
}

export interface SettleLedgerRequest {
  settlementReference: string;
}

export interface MealPlanDto {
  id: string;
  propertyId: string;
  name: string;
  vegAdultPrice: number;
  nonVegAdultPrice: number;
  jainAdultPrice: number;
  childPrice: number;
  active: boolean;
}

export interface MealPlanUpsertRequest {
  name: string;
  vegAdultPrice: number;
  nonVegAdultPrice: number;
  jainAdultPrice?: number | null;
  childPrice: number;
}

export interface CouponDto {
  id: string;
  code: string;
  discountType: DiscountType;
  discountValue: number;
  maxDiscount: number | null;
  minBookingValue: number;
  validFrom: string;
  validUntil: string;
  usageLimit: number | null;
  usedCount: number;
  active: boolean;
}

export interface CouponUpsertRequest {
  code: string;
  discountType: DiscountType;
  discountValue: number;
  maxDiscount: number | null;
  minBookingValue: number;
  validFrom: string;
  validUntil: string;
  usageLimit: number | null;
}

export interface TaxRuleDto {
  id: string;
  minNightlyTariff: number;
  maxNightlyTariff: number | null;
  gstPct: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  description: string;
}

export interface TaxRuleUpsertRequest {
  minNightlyTariff: number;
  maxNightlyTariff: number | null;
  gstPct: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  description: string;
}

export interface PublicPropertyDto {
  id: string;
  name: string;
  slug: string;
  city: string;
  state: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  securityDepositDefault: number;
  amenities: string[];
  policies: Record<string, unknown>;
  heroImageUrl: string | null;
  bedroomCount: number;
  maxGuests: number;
  startingNightlyPrice: number | null;
  stayTotal: number | null;
  nights: number | null;
  availableUnitCount: number;
}

export interface PublicPropertyDetailDto {
  property: PublicPropertyDto;
  units: UnitDto[];
  media: PublicPropertyMediaDto[];
  mealPlans: MealPlanDto[];
  availableUnitIds: string[] | null;
}

export interface PricingOverrideDto {
  id: string;
  unitId: string;
  startDate: string;
  endDate: string;
  nightlyPrice: number;
  minNights: number;
  label: string | null;
}

export interface PricingOverrideUpsertRequest {
  startDate: string;
  endDate: string;
  nightlyPrice: number;
  minNights: number;
  label: string | null;
}

export interface BookingQuoteRequest {
  unitId: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  mealPlanId: string | null;
  couponCode: string | null;
  vegAdults?: number | null;
  nonVegAdults?: number | null;
  jainAdults?: number | null;
  guestState?: string | null;
}

export interface NightlyRateBreakdown {
  stayDate: string;
  rate: number;
  rateSource: string;
}

export interface BookingQuoteResponse {
  propertyId: string;
  unitId: string;
  nights: number;
  adults: number;
  children: number;
  unitAvailable: boolean;
  baseTariff: number;
  extraGuestTotal: number;
  mealTotal: number;
  discountAmount: number;
  appliedCouponCode: string | null;
  taxableValue: number;
  appliedGstPct: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  gstAmount: number;
  securityDeposit: number;
  totalPayable: number;
  ecoMode: string;
  nightlyBreakdown: NightlyRateBreakdown[];
}

export interface BookingHoldRequest {
  unitId: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  pets: number;
  mealPlanId: string | null;
  couponCode: string | null;
  vegAdults?: number | null;
  nonVegAdults?: number | null;
  jainAdults?: number | null;
  guestState?: string | null;
}

export interface BookingHoldResponse {
  bookingId: string;
  bookingCode: string;
  status: BookingStatus;
  source: BookingSource;
  holdTtlMinutes: number;
  razorpayOrderId: string;
  razorpayKeyId: string;
  amountInPaise: number;
  totalPayable: number;
  expiresAt: string;
  paymentLinkUrl: string | null;
}

export interface BookingStatusResponse {
  bookingCode: string;
  status: BookingStatus;
  source: BookingSource;
  propertyId: string;
  unitId: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  totalPayable: number;
  securityDeposit: number;
  razorpayOrderId: string;
  expiresAt: string | null;
  invoiceNumber: string | null;
}

export interface GuestKycResponse {
  id: string;
  bookingId: string;
  guestName: string;
  idType: GuestIdType;
  foreignNational: boolean;
  verified: boolean;
  createdAt: string;
}

export type BlockType = 'BOOKING' | 'OWNER_BLOCK' | 'MAINTENANCE';
export type SettlementStatus = 'PENDING' | 'SETTLED';
export type LedgerEntryType = 'BOOKING' | 'REFUND_ADJUSTMENT';
export type InvoiceType = 'GUEST_ACCOMMODATION' | 'OWNER_COMMISSION_B2B' | 'CREDIT_NOTE';

export interface OwnerPropertySummary {
  id: string;
  name: string;
  slug: string;
  city: string;
  gstRegistered: boolean;
  published: boolean;
  roomCount: number;
}

export interface OwnerBookingSummary {
  bookingCode: string;
  propertyId: string;
  propertyName: string;
  unitId: string;
  unitName: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  status: BookingStatus;
  source?: BookingSource;
  netAmount: number;
}

export interface OwnerDashboardResponse {
  ownerName: string;
  propertyCount: number;
  occupancyPct: number;
  mtdNetPayout: number;
  ytdNetPayout: number;
  properties: OwnerPropertySummary[];
  upcomingCheckIns: OwnerBookingSummary[];
}

export interface OwnerBlockRequest {
  unitId: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface OwnerBlockResponse {
  id: string;
  unitId: string;
  unitName: string;
  startDate: string;
  endDate: string;
  blockType: BlockType;
  reason: string | null;
  createdAt: string;
}

export interface OwnerCalendarResponse {
  propertyId: string;
  propertyName: string;
  month: string;
  units: UnitDto[];
  blocks: OwnerBlockResponse[];
  bookings: OwnerBookingSummary[];
}

export interface PayoutLedgerEntryDto {
  id: string;
  bookingId: string;
  bookingCode: string;
  ownerId: string;
  ownerName: string;
  propertyName: string;
  propertyGstin: string | null;
  entryType: LedgerEntryType;
  grossTariff: number;
  mealRevenue: number;
  platformCommission: number;
  gstOnCommission: number;
  tcsDeducted: number;
  netOwnerPayout: number;
  settlementStatus: SettlementStatus;
  settlementReference: string | null;
  settledAt: string | null;
  createdAt: string;
}

export interface OwnerPayoutSummaryResponse {
  ownerId: string;
  month: string;
  totalGrossTariff: number;
  totalMealRevenue: number;
  totalCommission: number;
  totalGstOnCommission: number;
  totalTcsDeducted: number;
  totalNetPayout: number;
  settledPayout: number;
  pendingPayout: number;
  entries: PayoutLedgerEntryDto[];
}

export interface MealHeadcountDto {
  vegAdults: number;
  nonVegAdults: number;
  jainAdults: number;
  children: number;
  totalMealGuests: number;
}

export interface OpsBookingSummary {
  bookingCode: string;
  propertyId: string;
  propertyName: string;
  unitId: string;
  unitName: string;
  guestName: string;
  guestPhone: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  pets: number;
  mealPlanName: string | null;
  status: BookingStatus;
  kycCount: number;
  verifiedKycCount: number;
  kycRecords: GuestKycResponse[];
}

export interface OpsTodayResponse {
  date: string;
  mealHeadcounts: MealHeadcountDto;
  arrivals: OpsBookingSummary[];
  departures: OpsBookingSummary[];
}

export interface OpsInspectionPhotoResponse {
  photoId: string | null;
  bookingCode: string;
  objectKey: string;
  uploadedAt: string;
}

export interface OpsBookingDetailResponse {
  bookingCode: string;
  propertyId: string;
  propertyName: string;
  unitId: string;
  unitName: string;
  guestName: string;
  guestPhone: string;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  pets: number;
  mealPlanName: string | null;
  status: BookingStatus;
  kycRecords: GuestKycResponse[];
  inspectionPhotos?: OpsInspectionPhotoResponse[];
}

export interface OpsSignedUrlResponse {
  kycId: string;
  bookingCode: string;
  url: string;
  expiresInSeconds: number;
  expiresAt: string;
}

export interface OpsCheckoutRequest {
  roomCleaned: boolean;
  poolChecked: boolean;
  keysReturned: boolean;
  linenCount: number;
  damageReported: boolean;
  damageNotes: string;
}

export interface OpsCaretakerAssignmentRequest {
  caretakerPhone: string;
  caretakerName: string;
}

export interface OpsCaretakerAssignmentResponse {
  propertyId: string;
  caretakerId: string;
  fullName: string;
  phone: string;
  assignedAt: string;
}

export interface AdminManualBookingRequest {
  unitId: string;
  guestPhone: string;
  guestName: string;
  guestEmail: string | null;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  pets: number;
  mealPlanId: string | null;
  couponCode: string | null;
  guestState: string | null;
  holdTtlMinutes: number;
}

export interface AdminBookingSummaryResponse {
  bookingId: string;
  bookingCode: string;
  propertyId: string;
  propertyName: string;
  unitId: string;
  unitName: string;
  guestName: string;
  guestPhone: string;
  checkIn: string;
  checkOut: string;
  status: BookingStatus;
  source: BookingSource;
  holdTtlMinutes: number;
  totalPayable: number;
  paymentLinkUrl: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface BookingCancellationResponse {
  bookingCode: string;
  status: BookingStatus;
  cancellationTier: string;
  refundAmount: number;
  razorpayRefundId: string | null;
}

export interface Gstr8RowDto {
  propertyId: string;
  propertyName: string;
  ownerName: string;
  ownerGstin: string;
  bookingCode: string;
  supplyDate: string;
  entryType: LedgerEntryType;
  netTaxableValue: number;
  igstTcsAmount: number;
  cgstTcsAmount: number;
  sgstTcsAmount: number;
  totalTcsAmount: number;
}

export interface Gstr8ReportResponse {
  month: string;
  totalTaxableSupplies: number;
  totalIgstTcs: number;
  totalCgstTcs: number;
  totalSgstTcs: number;
  totalTcsDeducted: number;
  rows: Gstr8RowDto[];
}

export interface InvoiceSummaryDto {
  id: string;
  bookingId: string;
  bookingCode: string;
  invoiceNumber: string;
  invoiceType: InvoiceType;
  financialYear: string;
  taxableAmount: number;
  gstAmount: number;
  totalAmount: number;
  issuedAt: string;
}

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
}

export interface ProblemDetailDto {
  type?: string;
  title?: string;
  status: number;
  detail?: string;
  instance?: string;
  timestamp?: string;
  code?: string;
  message?: string;
  path?: string;
  fieldErrors?: Record<string, string>;
}

export type ApiErrorResponse = ProblemDetailDto;
