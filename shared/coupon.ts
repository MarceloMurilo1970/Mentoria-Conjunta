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
