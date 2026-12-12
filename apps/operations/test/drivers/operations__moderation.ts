// spec/operations/moderation.md, "Story: Each source writes its Inbox rows once, to the right audience"; spec/operations/moderation.md, "Story: A moderator reads only what current authority allows and records each decision with a reason"
import { Cause, Exit, type Layer, ManagedRuntime } from "effect";
import type { Driver, Options } from "../../gen/operations__moderation.conformance.ts";
import type { Event, Moderation } from "../../gen/operations__moderation.ts";
import { heldModeration, observeModeration, sendModeration } from "../../src/inbox/moderation.vibe";
import { shownTo } from "../../src/inbox/projection.vibe";

type ModerationRuntime = ManagedRuntime.ManagedRuntime<ReturnType<typeof heldModeration> extends Layer.Layer<infer R> ? R : never, never>;

const runtimes = new Map<string, ModerationRuntime>();

function runtimeOf(key: string): ModerationRuntime {
  const existing = runtimes.get(key);
  if (existing !== undefined) return existing;
  const created = ManagedRuntime.make(heldModeration());
  runtimes.set(key, created);
  return created;
}

async function clearAll() {
  for (const rt of runtimes.values()) {
    await rt.dispose();
  }
  runtimes.clear();
}

export const driver: Driver & AsyncDisposable = {
  reset: () => clearAll(),
  dispatch: async (key, event: Event, by) => {
    const rt = runtimeOf(key);
    const actor = Number(by ?? 0);
    const exit = await rt.runPromiseExit(sendModeration(event, actor));
    if (Exit.isSuccess(exit)) {
      if (event.type === "openItem") {
        const current = exit.value;
        const lastRead = current.reads.at(-1);
        const hasItem = current.items.some((item) => item.recipient === actor && item.key.kind === event.key.kind && item.key.subject === event.key.subject && item.key.project === event.key.project && item.key.period === event.key.period && item.key.sequence === event.key.sequence);
        if (hasItem && lastRead !== undefined && (lastRead.result === "Shown" || lastRead.result === "NotShown")) {
          if (event.key.kind === "ScamReview") {
            const penalty = current.penalties.find((entry) => entry.itemNode === event.key.subject);
            const projected = shownTo(String(actor), current.moderators.includes(actor), {
              kind: "slopbot_scam_review",
              penalty_author: penalty === undefined ? null : String(penalty.author),
              penalty_reversed: penalty === undefined || penalty.reversed ? 1 : 0,
              case_appellant: null,
              dispute_appellant: 0,
              dispute_resolved: 0,
              resolution_notice: 0,
              request_open: 1,
            });
            if (projected !== (lastRead.result === "Shown")) {
              throw new Error(`shownTo mismatch for ScamReview: projected=${String(projected)} model=${lastRead.result}`);
            }
          } else if (event.key.kind === "AppealReview") {
            const foundCase = current.cases.find((entry) => entry.key === event.key.subject && entry.escalated);
            const projected = shownTo(String(actor), current.moderators.includes(actor), {
              kind: "slopbot_appeal_review",
              penalty_author: null,
              penalty_reversed: 0,
              case_appellant: foundCase === undefined ? null : String(foundCase.appellant),
              dispute_appellant: 0,
              dispute_resolved: 0,
              resolution_notice: 0,
              request_open: 1,
            });
            if (projected !== (lastRead.result === "Shown")) {
              throw new Error(`shownTo mismatch for AppealReview: projected=${String(projected)} model=${lastRead.result}`);
            }
          } else if (event.key.kind === "ReinstatementReview") {
            const request = current.requests.find((entry) => entry.id === event.key.subject);
            const projected = shownTo(String(actor), current.moderators.includes(actor), {
              kind: "reinstatement_review",
              penalty_author: null,
              penalty_reversed: 0,
              case_appellant: null,
              dispute_appellant: 0,
              dispute_resolved: 0,
              resolution_notice: 0,
              request_open: request !== undefined && request.open ? 1 : 0,
            });
            if (projected !== (lastRead.result === "Shown")) {
              throw new Error(`shownTo mismatch for ReinstatementReview: projected=${String(projected)} model=${lastRead.result}`);
            }
          }
        }
      }
      return "accepted";
    }
    const cause = Cause.squash(exit.cause);
    if (typeof cause === "object" && cause !== null && "_tag" in cause && cause._tag === "Rejected") return "refused";
    throw cause;
  },
  observe: (key): Promise<Moderation> => runtimeOf(key).runPromise(observeModeration()),
  [Symbol.asyncDispose]: () => clearAll(),
};

export const options: Options = { keys: ["moderation"], walks: 10, steps: 20 };
