// spec/backend/projects.md, "Story: Create or publish a project without routine approval"; spec/backend/projects.md, "Story: Maintain a live project with current GitHub authority"; spec/backend/projects.md, "Story: Administrators handle exceptions and restrictions, not routine approval"
import { Effect } from "effect";
import type { Driver, Options } from "../../gen/backend__projects.conformance.ts";
import type { Event, Project } from "../../gen/backend__projects.ts";
import { projectLifecycleSession } from "../../src/projects/owner/manifest.vibe";

type Session = Effect.Success<ReturnType<typeof projectLifecycleSession>>;

const sessions = new Map<string, Session>();

async function sessionOf(key: string): Promise<Session> {
  const existing = sessions.get(key);
  if (existing !== undefined) return existing;
  const created = await Effect.runPromise(projectLifecycleSession());
  sessions.set(key, created);
  return created;
}

async function outcome(sent: Effect.Effect<Project, unknown>): Promise<"accepted" | "refused"> {
  return Effect.runPromise(
    sent.pipe(
      Effect.as("accepted" as const),
      Effect.catchTags({ Rejected: () => Effect.succeed("refused" as const), NotAnEvent: () => Effect.succeed("refused" as const) }),
    ),
  );
}

export const driver: Driver = {
  reset: () => {
    sessions.clear();
  },
  dispatch: async (key, event: Event, by) => outcome((await sessionOf(key)).send(event, Number(by ?? 0))),
  receive: async (key, raw, by) => outcome((await sessionOf(key)).receive(raw, Number(by ?? 0))),
  observe: async (key) => Effect.runPromise((await sessionOf(key)).get()),
};

export const options: Options = { keys: ["project"], walks: 20, steps: 20 };
