// spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"; spec/frontend/recordPages.md, "A failed record read shows unavailable with retry and never empty receipts, and remount drops pending answers"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/frontend__recordPages.conformance.ts";
import type { Event } from "../../gen/frontend__recordPages.ts";
import { recordPage, type RecordPageController } from "../../src/reads/record.vibe";

const fresh = () => Effect.runPromise(recordPage());
let current: RecordPageController = await fresh();

export const driver: Driver = {
  reset: async () => {
    current = await fresh();
  },
  dispatch: async (_key, event: Event) => ((await Effect.runPromise(current.dispatch(event))) ? "accepted" : "refused"),
  receive: async (_key, raw) => ((await Effect.runPromise(current.receive(raw))) ? "accepted" : "refused"),
  observe: () => Effect.runPromise(current.state()),
};

export const options: Options = { keys: ["record"] };
