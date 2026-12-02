// Pure coupon helpers shared by server and client (no imports on purpose).
// Money: reais with 2 decimals; all math is done in integer centavos.

export const COUPON_METHODS = ["pix", "installments", "installments10"] as const;
export type CouponMethod = typeof COUPON_METHODS[number];

export const COUPON_INVALID_MESSAGE = "Cupom inválido ou expirado";

export interface DiscountResult {
  list: number;
  final: number;
  discount: number;
}

// Round half up on the final price; discount is the difference, so final + discount === list.
export function applyDiscount(listPrice: number, percent: number): DiscountResult {
  const listC = Math.round(listPrice * 100);
  const finalC = Math.round((listC * (100 - percent)) / 100);
  return { list: listC / 100, final: finalC / 100, discount: (listC - finalC) / 100 };
}

export function installmentValue(final: number, n: number): number {
  return Math.round((final / n) * 100) / 100;
}

export function normalizeCouponCode(code: string): string {
  return String(code ?? "").trim().toUpperCase();
}

export interface CouponLike {
  code: string;
  active: boolean;
  discountPercent: number;
  turmaId: string | null;
  maxUses: number | null;
  validFrom: Date | string | null;
  validUntil: Date | string | null;
}

export type CouponRejection = "inactive" | "not_started" | "expired" | "wrong_turma" | "exhausted";

export type CouponEvaluation =
  | { ok: true }
  | { ok: false; reason: CouponRejection };

export function evaluateCoupon(
  coupon: CouponLike,
  ctx: { turma: string; now: Date; usesCount: number },
): CouponEvaluation {
  if (!coupon.active) return { ok: false, reason: "inactive" };
  if (coupon.validFrom && ctx.now.getTime() < new Date(coupon.validFrom).getTime()) {
    return { ok: false, reason: "not_started" };
  }
  if (coupon.validUntil && ctx.now.getTime() > new Date(coupon.validUntil).getTime()) {
    return { ok: false, reason: "expired" };
  }
  if (coupon.turmaId && coupon.turmaId !== ctx.turma) return { ok: false, reason: "wrong_turma" };
  if (coupon.maxUses !== null && coupon.maxUses !== undefined && ctx.usesCount >= coupon.maxUses) {
    return { ok: false, reason: "exhausted" };
  }
  return { ok: true };
}

// Fixed repasse table for turmas 3-6 (official pricing spreadsheet), full price.
export const FIXED_T34 = {
  netAfterTax: 9492.74,
  vendorComm: 2174.04,
  mmComm: 4879.38,
  hfComm: 2439.33,
  taxes: { pix: 1263.91, installments: 1403.9, installments10: 1523.98 },
  cardFee: { pix: 0, installments: 1051.43, installments10: 1953.28 },
};

export interface CouponCommissions {
  gross: number;
  total: number;
  cardFee: number;
  netBeforeTax: number;
  taxes: number;
  netAfterTax: number;
  vendorComm: number;
  mmComm: number;
  hfComm: number;
}

// Repasse for a coupon registration: taxes, card fee, vendor and MM commissions fall in the same
// proportion as the gross (final / list); HF receives the remainder, so the parts always add up.
export function couponCommissions(opts: {
  method: CouponMethod;
  finalAmount: number;
  listTotal: number;
  hasVendor: boolean;
  mmRate?: number;
}): CouponCommissions {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const factor = opts.finalAmount / opts.listTotal;
  const total = opts.finalAmount;
  const taxes = r2(FIXED_T34.taxes[opts.method] * factor);
  const cardFee = r2(FIXED_T34.cardFee[opts.method] * factor);
  const netAfterTax = r2(total - taxes - cardFee);
  const vendorComm = opts.hasVendor ? r2(FIXED_T34.vendorComm * factor) : 0;
  const mmComm = opts.hasVendor
    ? r2(FIXED_T34.mmComm * factor)
    : r2(netAfterTax * (opts.mmRate ?? 2 / 3));
  const hfComm = r2(netAfterTax - vendorComm - mmComm);
  return {
    gross: total,
    total,
    cardFee,
    netBeforeTax: r2(total - cardFee),
    taxes,
    netAfterTax,
    vendorComm,
    mmComm,
    hfComm,
  };
}
