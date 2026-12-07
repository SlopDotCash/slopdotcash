// spec/settlement/prizeSigner.md, "Only the live split signer signs, and never with the identity authority's key"; spec/settlement/prizeSigner.md, "A round or batch is signed at most once"
import { DurableObject } from "cloudflare:workers";
import { Effect } from "effect";
import type { DurableObjectNamespace, DurableObjectState, ScheduledController } from "@repo/platform/bindings";
import { type PrizeSignerObjectEnv, prizeSignerRun, prizeSignerServices } from "../signer/prizeSigner.vibe";

interface JournalStub {
  scheduledRun(): Promise<void>;
}

export interface PrizeSignerWorkerEnv extends PrizeSignerObjectEnv {
  readonly JOURNAL: DurableObjectNamespace<JournalStub>;
}

const JOURNAL_NAME = "prize-split-signer-v1";

function pinned(text: string | undefined): boolean {
  const trimmed = text?.trim();
  return trimmed !== undefined && trimmed !== "" && trimmed !== "[]";
}

export class PrizeSplitSignerJournal extends DurableObject<PrizeSignerWorkerEnv> {
  readonly #state: DurableObjectState;

  constructor(state: DurableObjectState, env: PrizeSignerWorkerEnv) {
    super(state, env);
    this.#state = state;
  }

  async scheduledRun(): Promise<void> {
    await this.#state.blockConcurrencyWhile(() => Effect.runPromise(Effect.provide(prizeSignerRun(this.env), prizeSignerServices(this.#state, this.env))));
  }
}

export const prizeSignerEntry = {
  scheduled: async (_controller: ScheduledController, env: PrizeSignerWorkerEnv): Promise<void> => {
    if (!pinned(env.PAYMENT_DEPLOYMENTS) && !env.PAYMENT_DEPLOYMENTS?.startsWith("pins:")) return;
    const journal = env.JOURNAL.get(env.JOURNAL.idFromName(JOURNAL_NAME));
    await journal.scheduledRun();
  },
};
