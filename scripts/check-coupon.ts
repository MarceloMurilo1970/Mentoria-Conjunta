// Numeric and validation checks for the coupon logic. Run: npx tsx scripts/check-coupon.ts
import { applyDiscount, couponCommissions, installmentValue, evaluateCoupon, normalizeCouponCode, type CouponLike } from "../shared/coupon";
import { couponCreateSchema } from "../shared/schema";

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`PASS ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail !== undefined ? " -> " + JSON.stringify(detail) : ""}`);
  }
}

// Prices (plan decisions table)
const cases = [
  { name: "PIX", list: 10756.65, final: 9680.99, discount: 1075.66, n: 1, parcela: 9680.99 },
  { name: "5x", list: 11948.07, final: 10753.26, discount: 1194.81, n: 5, parcela: 2150.65 },
  { name: "10x", list: 12970, final: 11673, discount: 1297, n: 10, parcela: 1167.3 },
];
for (const c of cases) {
  const r = applyDiscount(c.list, 10);
  check(`${c.name} final`, r.final === c.final, r);
  check(`${c.name} discount`, r.discount === c.discount, r);
  check(`${c.name} list`, r.list === c.list, r);
  check(`${c.name} final+discount===list`, Math.round((r.final + r.discount) * 100) === Math.round(r.list * 100), r);
  check(`${c.name} parcela`, installmentValue(r.final, c.n) === c.parcela, installmentValue(r.final, c.n));
}
check("5x list parcela 2389.61", installmentValue(11948.07, 5) === 2389.61);

// Zod percent edges
const base = { code: "TESTE10" };
check("percent 0 rejected", !couponCreateSchema.safeParse({ ...base, discountPercent: 0 }).success);
check("percent 101 rejected", !couponCreateSchema.safeParse({ ...base, discountPercent: 101 }).success);
check("percent 100 accepted", couponCreateSchema.safeParse({ ...base, discountPercent: 100 }).success);
check("percent 1 accepted", couponCreateSchema.safeParse({ ...base, discountPercent: 1 }).success);
check("code normalized upper+trim", (() => {
  const r = couponCreateSchema.safeParse({ code: "  mentoria10 " });
  return r.success && r.data.code === "MENTORIA10";
})());
check("code too short rejected", !couponCreateSchema.safeParse({ code: "ab" }).success);
check("code with space rejected", !couponCreateSchema.safeParse({ code: "AB CD" }).success);

// evaluateCoupon
const now = new Date("2026-11-01T12:00:00Z");
const coupon: CouponLike = {
  code: "MENTORIA10",
  active: true,
  discountPercent: 10,
  turmaId: "turma_6",
  maxUses: null,
  validFrom: null,
  validUntil: new Date("2027-02-15T22:00:00Z"),
};
const ev = (c: Partial<CouponLike>, ctx: Partial<{ turma: string; now: Date; usesCount: number }> = {}) =>
  evaluateCoupon({ ...coupon, ...c }, { turma: "turma_6", now, usesCount: 0, ...ctx });
check("valid", ev({}).ok === true);
check("inactive", (() => { const r = ev({ active: false }); return !r.ok && r.reason === "inactive"; })());
check("before validFrom", (() => { const r = ev({ validFrom: new Date("2026-12-01T00:00:00Z") }); return !r.ok && r.reason === "not_started"; })());
check("after validUntil", (() => { const r = ev({}, { now: new Date("2027-02-15T22:00:01Z") }); return !r.ok && r.reason === "expired"; })());
check("at validUntil still valid", ev({}, { now: new Date("2027-02-15T22:00:00Z") }).ok === true);
check("wrong turma", (() => { const r = ev({}, { turma: "turma_5" }); return !r.ok && r.reason === "wrong_turma"; })());
check("any turma when turmaId null", ev({ turmaId: null }, { turma: "turma_5" }).ok === true);
check("exhausted", (() => { const r = ev({ maxUses: 3 }, { usesCount: 3 }); return !r.ok && r.reason === "exhausted"; })());
check("below maxUses", ev({ maxUses: 3 }, { usesCount: 2 }).ok === true);
check("normalize code", normalizeCouponCode("  mentoria10\n") === "MENTORIA10");

// Repasse table (plan decision 2): [method, list, final, taxes, cardFee, net, vendor, mm, hf]
const repasse = [
  ["pix", 10756.65, 9680.99, 1137.52, 0, 8543.47, 1956.64, 4391.44, 2195.39],
  ["installments", 11948.07, 10753.26, 1263.51, 946.29, 8543.46, 1956.64, 4391.44, 2195.38],
  ["installments10", 12970, 11673, 1371.58, 1757.95, 8543.47, 1956.64, 4391.44, 2195.39],
] as const;
for (const [method, listTotal, finalAmount, taxes, cardFee, net, vendor, mm, hf] of repasse) {
  const c = couponCommissions({ method, finalAmount, listTotal, hasVendor: true });
  check(`repasse ${method} with vendor`,
    c.taxes === taxes && c.cardFee === cardFee && c.netAfterTax === net && c.vendorComm === vendor && c.mmComm === mm && c.hfComm === hf, c);
  check(`repasse ${method} parts add up`, Math.round((c.vendorComm + c.mmComm + c.hfComm) * 100) === Math.round(c.netAfterTax * 100), c);
  const nv = couponCommissions({ method, finalAmount, listTotal, hasVendor: false });
  check(`repasse ${method} without vendor`,
    nv.vendorComm === 0 && nv.netAfterTax === net && Math.round((nv.mmComm + nv.hfComm) * 100) === Math.round(net * 100), nv);
}
// Links InfinitePay do MENTORIA10: o valor no final do link deve ser o total com desconto
const linksSeed = {
  card5: "https://link.infinitepay.io/mentoria-mm/VC1DLTUtSQ-llDglXdHk1-10753,26",
  card10: "https://link.infinitepay.io/mentoria-mm/VC1DLUEtSQ-3jBwfT20N1-11673,00",
};
const brlLink = (v: number) => v.toFixed(2).replace(".", ",");
check("link 5x termina no total com desconto", linksSeed.card5.endsWith("-" + brlLink(applyDiscount(11948.07, 10).final)));
check("link 10x termina no total com desconto", linksSeed.card10.endsWith("-" + brlLink(applyDiscount(12970, 10).final)));
if (failed > 0) {
  console.log(`${failed} check(s) FAILED`);
  process.exit(1);
}
console.log("All checks PASS");
