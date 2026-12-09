// spec/operations/paymentRun.md, "Story: Run every payments step on each schedule and report what failed"; spec/operations/paymentRun.md, "Each step of a payments run fails alone and the run reports every failure at its end"
import { Effect, Layer, ManagedRuntime } from "effect";
import { d1 } from "@repo/platform/d1";
import { database, migrate, startWorker } from "@repo/platform/testing";
import { settableClock } from "@repo/platform/testing/clock";
import { migrationsDir } from "@repo/platform/testing/paths";
import { JobAdmission } from "@repo/ports/operations";
import type { Driver, Options } from "../../gen/operations__paymentRun.conformance.ts";
import type { Event, PaymentRun, RunPhase, RunStep } from "../../gen/operations__paymentRun.ts";
import { jobAdmission } from "../../src/jobs/live.vibe";

const mf = startWorker({ d1: { SLOP_DB: "payment-run-conformance" } });
const failed = (await migrate(mf, "SLOP_DB", migrationsDir)).find((applied) => applied.error !== undefined);
if (failed !== undefined) throw new Error(`migration ${failed.file} failed: ${failed.error}`);

const clock = settableClock(Date.UTC(2026, 11, 5, 12, 0, 0));
const dbLayer = d1(await database(mf, "SLOP_DB"));
const admissionLayer = Layer.provide(jobAdmission({ leaseMs: 60_000 }), Layer.merge(dbLayer, clock.layer));
const runtime = ManagedRuntime.make(Layer.mergeAll(dbLayer, clock.layer, admissionLayer));

const order: ReadonlyArray<RunStep> = ["SyncVaults", "RecoverUncertain", "ReconcileFailed", "Coordinate", "CommitMonthly", "Dispatch", "PaySecurity", "RecordDeposits", "RemindReserved"];

interface RunWorld {
  phase: RunPhase;
  runs: number;
  position: number;
  failures: RunStep[];
  reportedFailures: number;
  overlapsRefused: number;
  lease: string;
}

let generation = 0;
const worlds = new Map<string, RunWorld>();

function worldOf(key: string): RunWorld {
  const existing = worlds.get(key);
  if (existing !== undefined) return existing;
  const created: RunWorld = { phase: "Idle", runs: 0, position: 0, failures: [], reportedFailures: 0, overlapsRefused: 0, lease: "" };
  worlds.set(key, created);
  return created;
}

const jobKey = (key: string) => ({ kind: "payment-run", key: `g${generation}-${key}` });

export const driver: Driver & AsyncDisposable = {
  reset: () => {
    generation += 1;
    worlds.clear();
  },
  dispatch: async (key, event: Event) => {
    const world = worldOf(key);
    const scope = jobKey(key);
    switch (event.type) {
      case "begin": {
        if (world.phase === "Running") return "refused";
        const lease = `run-${generation}-${world.runs + 1}`;
        const admitted = await runtime.runPromise(Effect.flatMap(JobAdmission, (service) => service.admit(scope, lease)));
        if (admitted !== "Admitted") return "refused";
        world.phase = "Running";
        world.runs += 1;
        world.position = 0;
        world.failures = [];
        world.reportedFailures = 0;
        world.lease = lease;
        return "accepted";
      }
      case "refuseOverlap": {
        if (world.phase !== "Running") return "refused";
        const competing = await runtime.runPromise(Effect.flatMap(JobAdmission, (service) => service.admit(scope, `overlap-${generation}-${world.overlapsRefused + 1}`)));
        if (competing !== "Busy") return "refused";
        world.overlapsRefused += 1;
        return "accepted";
      }
      case "abortRun": {
        if (world.phase !== "Running" || world.position !== 0) return "refused";
        await runtime.runPromise(Effect.flatMap(JobAdmission, (service) => service.finish(scope, world.lease)));
        world.failures = [...world.failures, "SyncVaults"];
        world.reportedFailures = world.failures.length;
        world.phase = "Reported";
        world.lease = "";
        return "accepted";
      }
      case "settleStep": {
        if (world.phase !== "Running" || world.position >= order.length) return "refused";
        const renewed = await runtime.runPromise(Effect.flatMap(JobAdmission, (service) => service.renew(scope, world.lease)));
        if (!renewed) return "refused";
        const step = order[world.position];
        if (event.stepOutcome === "StepFailed" && step !== undefined) {
          world.failures = [...world.failures, step];
        }
        world.position += 1;
        return "accepted";
      }
      case "report": {
        if (world.phase !== "Running" || world.position !== order.length) return "refused";
        await runtime.runPromise(Effect.flatMap(JobAdmission, (service) => service.finish(scope, world.lease)));
        world.phase = "Reported";
        world.reportedFailures = world.failures.length;
        world.lease = "";
        return "accepted";
      }
    }
  },
  observe: (key): PaymentRun => {
    const world = worldOf(key);
    return {
      phase: world.phase,
      runs: world.runs,
      position: world.position,
      failures: [...world.failures],
      reportedFailures: world.reportedFailures,
      overlapsRefused: world.overlapsRefused,
    };
  },
  [Symbol.asyncDispose]: async () => {
    await runtime.dispose();
    await mf.dispose();
  },
};

export const options: Options = { keys: ["payments"], walks: 12, steps: 18 };
