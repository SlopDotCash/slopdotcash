// spec/frontend/paymentHistory.md, "Story: Publish a complete payment list or nothing"; spec/frontend/paymentHistory.md, "Pages advance a strictly increasing cursor against the first page's boundary and total"; spec/frontend/paymentHistory.md, "Rows publish only after the final page, and every inconsistency is an error"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/frontend__paymentHistory.conformance.ts";
import type { Event } from "../../gen/frontend__paymentHistory.ts";
import { type PaymentHistorySession, paymentHistorySession } from "../../src/reads/payments.vibe";

const fresh = () => Effect.runPromise(paymentHistorySession());
let current: PaymentHistorySession = await fresh();

export const driver: Driver = {
  reset: async () => {
    current = await fresh();
  },
  dispatch: async (_key, event: Event) => ((await Effect.runPromise(current.dispatch(event))) ? "accepted" : "refused"),
  receive: async (_key, raw) => ((await Effect.runPromise(current.receive(raw))) ? "accepted" : "refused"),
  observe: () => Effect.runPromise(current.state()),
};

export const options: Options = { keys: ["paymentHistory"] };
