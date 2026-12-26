// spec/slopbot/marketplace.md, "Story: Track GitHub Marketplace plans and purchase webhooks in GitHub's order"
import { Layer, ManagedRuntime } from "effect";
import { webCrypto } from "@repo/platform/crypto";
import { d1 } from "@repo/platform/d1";
import { database, migrate, startWorker } from "@repo/platform/testing";
import { outcome } from "@repo/platform/testing/area";
import { migrationsDir } from "@repo/platform/testing/paths";
import type { Driver, Options } from "../../gen/slopbot__marketplace.conformance.ts";
import type { Event, Subscription } from "../../gen/slopbot__marketplace.ts";
import { type NumberedDelivery, deliverPurchase, subscriptionState } from "../../src/marketplace/store.vibe";

const mf = startWorker({ d1: { SLOPBOT_DB: "marketplace-conformance" } });
const failed = (await migrate(mf, "SLOPBOT_DB", migrationsDir)).find((applied) => applied.error !== undefined);
if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);

const runtime = ManagedRuntime.make(Layer.mergeAll(d1(await database(mf, "SLOPBOT_DB")), webCrypto));

type Observed = Pick<Subscription, "known" | "activePlan" | "pendingPlan" | "accountType" | "cancelled" | "effectiveAt" | "pendingEffectiveAt" | "processed">;
const keys = ["a", "b"];
let generation = 0;
const sent = new Map<string, number[]>();

function accountIdOf(key: string) {
  return 950_000 + generation * 10 + keys.indexOf(key);
}

function deliveriesOf(key: string): [NumberedDelivery, ...NumberedDelivery[]] {
  const numbers = sent.get(key) ?? [];
  return [{ deliveryId: `marketplace-${generation}-${key}-none`, number: 0 }, ...numbers.map((number) => ({ deliveryId: `marketplace-${generation}-${key}-${number}`, number }))];
}

function view(state: Subscription): Observed {
  return {
    known: state.known,
    activePlan: state.activePlan,
    pendingPlan: state.pendingPlan,
    accountType: state.accountType,
    cancelled: state.cancelled,
    effectiveAt: state.effectiveAt,
    pendingEffectiveAt: state.pendingEffectiveAt,
    processed: state.processed,
  };
}

export const driver: Driver<Observed> & AsyncDisposable = {
  reset: () => {
    generation++;
    sent.clear();
  },
  dispatch: (key, event: Event) => {
    const numbers = sent.get(key) ?? [];
    if (!numbers.includes(event.e.delivery)) sent.set(key, [...numbers, event.e.delivery]);
    const accountId = accountIdOf(key);
    return outcome(deliverPurchase({
      accountId,
      account: event.e.hasAccount
        ? { id: accountId, login: `acct-${key}`, type: event.e.accountType === "OrgAccount" ? "Organization" : "User" }
        : undefined,
      deliveryId: `marketplace-${generation}-${key}-${event.e.delivery}`,
      event: event.e,
      metadata: {
        actionName: event.e.kind,
        planId: event.e.plan === "PaidOrgPlan" ? 2 : event.e.plan === "FreePlan" ? 1 : null,
        planName: event.e.plan === "PaidOrgPlan" ? "Organization Gate" : event.e.plan === "FreePlan" ? "Free" : null,
        billingCycle: "monthly",
        unitCount: 1,
        onFreeTrial: false,
        nextBillingDate: null,
      },
    }, deliveriesOf(key)), runtime);
  },
  observe: async (key) => view(await runtime.runPromise(subscriptionState(accountIdOf(key), deliveriesOf(key)))),
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    await mf.dispose();
  },
};

export const options: Options<Observed> = { keys, view, walks: 4, steps: 12 };
