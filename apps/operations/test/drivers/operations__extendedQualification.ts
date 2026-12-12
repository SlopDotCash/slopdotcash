// spec/operations/extendedQualification.md, "Story: Record each extended scenario with its expected outcome and finality"
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, ManagedRuntime } from "effect";
import type { Driver, Options } from "../../gen/operations__extendedQualification.conformance.ts";
import type { Event, Suite } from "../../gen/operations__extendedQualification.ts";
import { createExtendedSuite, loadExtendedSuite, recordExtendedEvent } from "../../src/qualification/escrow/extended.vibe";

const runtime = ManagedRuntime.make(NodeServices.layer);
let workspace = mkdtempSync(join(tmpdir(), "slop-extended-suite-"));
let created = new Set<string>();

async function suitePath(key: string): Promise<string> {
  const path = join(workspace, `${key}.json`);
  if (!created.has(path)) {
    await runtime.runPromise(createExtendedSuite(path));
    created.add(path);
  }
  return path;
}

export const driver: Driver & AsyncDisposable = {
  reset: () => {
    rmSync(workspace, { recursive: true, force: true });
    workspace = mkdtempSync(join(tmpdir(), "slop-extended-suite-"));
    created = new Set();
  },
  dispatch: async (key, event: Event) => {
    const path = await suitePath(key);
    const exit = await runtime.runPromiseExit(
      Effect.flatMap(loadExtendedSuite(path), (loaded) => recordExtendedEvent(loaded, event)),
    );
    if (Exit.isSuccess(exit)) return "accepted";
    const cause = Cause.squash(exit.cause);
    if (typeof cause === "object" && cause !== null && "_tag" in cause && cause._tag === "Rejected") return "refused";
    throw cause;
  },
  observe: async (key): Promise<Suite> => (await runtime.runPromise(loadExtendedSuite(await suitePath(key)))).state,
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    rmSync(workspace, { recursive: true, force: true });
  },
};

export const options: Options = { keys: ["suite"], walks: 12, steps: 16 };
