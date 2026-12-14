// spec/slopbot/humanChecks.md, "Story: Only an independent, eligible human checker claims a check"; spec/slopbot/humanChecks.md, "Story: A checker sees only the bounded, secret-free change package"; spec/slopbot/humanChecks.md, "Story: Hold the check fee in the requester's own deposit and release 80 to 85 percent on accepted or undisputed completion"; spec/slopbot/humanChecks.md, "Story: Slopbot decides an obvious dispute and a moderator decides the rest, and the resolver signs only the recorded decision"; spec/slopbot/humanChecks.md, "Story: Ask for a hands-on check that only a person can do"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/slopbot__humanChecks.conformance.ts";
import type { Event, HumanCheck } from "../../gen/slopbot__humanChecks.ts";
import { humanCheckSession } from "../../src/humanChecks/session.vibe";

type Session = Effect.Success<ReturnType<typeof humanCheckSession>>;

const sessions = new Map<string, Session>();

async function sessionOf(key: string): Promise<Session> {
  const existing = sessions.get(key);
  if (existing !== undefined) return existing;
  const created = await Effect.runPromise(humanCheckSession());
  sessions.set(key, created);
  return created;
}

async function outcome(sent: Effect.Effect<HumanCheck, unknown>): Promise<"accepted" | "refused"> {
  return Effect.runPromise(
    sent.pipe(
      Effect.as("accepted" as const),
      Effect.catchTags({
        Rejected: () => Effect.succeed("refused" as const),
        NotAnEvent: () => Effect.succeed("refused" as const),
        SignInChannelMismatch: () => Effect.succeed("refused" as const),
        EvidenceDigestNotSha256: () => Effect.succeed("refused" as const),
      }),
    ),
  );
}

export const driver: Driver = {
  reset: () => {
    sessions.clear();
  },
  dispatch: async (key, event: Event, by) => outcome((await sessionOf(key)).send(event, Number(by ?? 0), "BrowserSession")),
  receive: async (key, raw, by) => outcome((await sessionOf(key)).receive(raw, Number(by ?? 0), "BrowserSession")),
  observe: async (key) => Effect.runPromise((await sessionOf(key)).get()),
};

export const options: Options = { keys: ["check"], walks: 20, steps: 20 };
