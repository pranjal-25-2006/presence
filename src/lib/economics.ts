// What each plan costs us to serve and what it leaves as profit. Shown to the site owner only.
// Prices looked up Dec 2026; update them here when a provider changes its price.
import { PLANS, PLAN_IDS, TOPUPS, type PlanId } from "@/lib/plans";

export const INR_PER_USD = 93; // Wise mid-market rate, Dec 2026

/** Our cost per credit spent, in rupees. Writing (Claude) is the costliest use; video is cheaper per credit. */
export const COST_PER_CREDIT_INR = { worst: 0.35, typical: 0.25 };

/** Zernio (auto-posting) charges per connected account per month, cheaper as the total grows. */
export const ZERNIO_PER_ACCOUNT_INR = { first10: 6 * INR_PER_USD, upTo100: 3 * INR_PER_USD, over100: 1 * INR_PER_USD };

/** Charging in US dollars makes card payments international: Razorpay takes up to 3%, plus 18% GST on that fee
 *  (Xflow's Nov 2026 write-up of Razorpay's rates, not confirmed on Razorpay's own India page). Card currency markup not included. */
export const PAYMENT_FEE = 0.03 * 1.18;

/** Running the site, each month, once it is used commercially. */
export const FIXED_MONTHLY_INR = [
  { what: "Vercel Pro (website)", inr: 20 * INR_PER_USD },
  { what: "Railway (video worker)", inr: 12 * INR_PER_USD, note: "about $10 to $15 with light use" },
  { what: "Neon (database)", inr: 0, note: "free until it outgrows 1 GB" },
];

export type PlanMoney = { id: PlanId; priceUsd: number; price: number; credits: number; aiWorst: number; aiTypical: number; posting: number; fee: number; profitWorst: number; profitTypical: number };

/** Profit for one subscriber in a month. Worst: every credit spent on writing. Typical: 60% of credits used. */
export function planMoney(zernioPerAccount = ZERNIO_PER_ACCOUNT_INR.upTo100): PlanMoney[] {
  return PLAN_IDS.map((id) => {
    const p = PLANS[id];
    const aiWorst = p.credits * COST_PER_CREDIT_INR.worst;
    const aiTypical = p.credits * 0.6 * COST_PER_CREDIT_INR.typical;
    const posting = p.accounts * zernioPerAccount;
    const price = p.priceUsd * INR_PER_USD;
    const fee = price * PAYMENT_FEE;
    return { id, priceUsd: p.priceUsd, price, credits: p.credits, aiWorst, aiTypical, posting, fee,
      profitWorst: price - aiWorst - posting - fee, profitTypical: price - aiTypical - posting - fee };
  });
}

export function topupMoney() {
  return TOPUPS.map((t) => {
    const price = t.priceUsd * INR_PER_USD;
    const ai = t.credits * COST_PER_CREDIT_INR.worst;
    const fee = price * PAYMENT_FEE;
    return { ...t, price, ai, fee, profitWorst: price - ai - fee };
  });
}

export const fixedMonthlyTotal = () => FIXED_MONTHLY_INR.reduce((s, f) => s + f.inr, 0);
