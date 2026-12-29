// spec/cards/payouts.md, "What a person was paid is added to their total in the same write"
import type { D1Database, ExecutionContext, Fetcher } from "@repo/platform/bindings";

export const context: ExecutionContext = { waitUntil: () => undefined };

const accepting: Fetcher = { fetch: () => Promise.resolve(new Response(null, { status: 202 })) };

/** @throws {never} */
export function cardsEnv(db: D1Database) {
  return {
    SLOP_DB: db, SLOP_NOTIFY: accepting, CARD_MODE: "live", CARD_PILOT_REPOSITORIES: "", CARD_RETURN_ORIGIN: "https://slop.cash", STRIPE_API_KEY: "rk_live_abc", STRIPE_WEBHOOK_SECRET: "whsec_cards",
    CARD_PAYOUT_MODE: "live", STRIPE_PAYOUTS_KEY: "rk_live_pay", STRIPE_PAYOUTS_ACCOUNT: "fa_1", STRIPE_PAYOUTS_WEBHOOK_SECRET: "whsec_payouts",
  };
}

/** @throws {never} */
export function bindingOf(answer: (request: Request) => Promise<Response>): Fetcher {
  return { fetch: async (input: Parameters<typeof globalThis.fetch>[0], init?: RequestInit) => await answer(new Request(input, init)) };
}

/** @throws {never} */
export function noticeRequest(url: string, body: string, signature: string): Request {
  return new Request(url, { method: "POST", body, headers: { "stripe-signature": signature } });
}
