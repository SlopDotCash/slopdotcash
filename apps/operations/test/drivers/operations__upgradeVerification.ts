// spec/operations/upgradeVerification.md, "Story: Qualify an executed EVM upgrade from finalized evidence without signing"; spec/operations/upgradeVerification.md, "An EVM upgrade verification passes only when every preserved slot, award and later payment reconciles, and it never signs"
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, ManagedRuntime } from "effect";
import type { Driver, Options } from "../../gen/operations__upgradeVerification.conformance.ts";
import type { Event, RpcMethod, UpgradeVerification } from "../../gen/operations__upgradeVerification.ts";
import { exclusiveReportWriter, openUpgradeVerifier } from "../../src/qualification/escrow/upgradeVerification.vibe";

const runtime = ManagedRuntime.make(NodeServices.layer);

interface RunState {
  readonly dir: string;
  readonly forwarded: RpcMethod[];
  readonly verifier: Effect.Success<ReturnType<typeof openUpgradeVerifier>>;
}

const runs = new Map<string, RunState>();

async function ensureRun(key: string): Promise<RunState> {
  const existing = runs.get(key);
  if (existing !== undefined) return existing;
  const dir = mkdtempSync(join(tmpdir(), "slop-upgrade-verify-"));
  const forwarded: RpcMethod[] = [];
  const reportPath = join(dir, "upgrade-report.json");
  const writer = await runtime.runPromise(exclusiveReportWriter(reportPath));
  const verifier = await runtime.runPromise(openUpgradeVerifier({
    rpc: {
      call: (method) => Effect.sync(() => {
        forwarded.push(method);
        return "0x1";
      }),
    },
    writer,
  }));
  const created: RunState = { dir, forwarded, verifier };
  runs.set(key, created);
  return created;
}

function clearRuns() {
  for (const run of runs.values()) {
    rmSync(run.dir, { recursive: true, force: true });
  }
  runs.clear();
}

export const driver: Driver & AsyncDisposable = {
  reset: () => clearRuns(),
  dispatch: async (key, event: Event) => {
    const run = await ensureRun(key);
    const exit = await runtime.runPromiseExit(run.verifier.send(event));
    if (Exit.isSuccess(exit)) return "accepted";
    const cause = Cause.squash(exit.cause);
    if (typeof cause === "object" && cause !== null && "_tag" in cause && cause._tag === "Rejected") return "refused";
    throw cause;
  },
  observe: async (key): Promise<UpgradeVerification> => {
    const run = await ensureRun(key);
    const state = await runtime.runPromise(run.verifier.state());
    const reportCount = existsSync(run.dir) ? readdirSync(run.dir).filter((name) => name.endsWith(".json")).length : 0;
    return {
      phase: state.phase,
      forwarded: [...run.forwarded],
      refusedRequests: state.refusedRequests,
      reports: reportCount,
    };
  },
  [Symbol.asyncDispose]: async () => {
    clearRuns();
    await runtime.dispose();
  },
};

export const options: Options = { keys: ["upgrade"], walks: 12, steps: 12 };
