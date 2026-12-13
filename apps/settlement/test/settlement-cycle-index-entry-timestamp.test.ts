// spec/points/payoutRecognition.md, "Only a paid recipient of a paid, settled monthly-pool cycle is recognized"
import { Cause, Effect, Exit } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import { describe, expect, it } from "vitest";
import { CycleIndexRefused, buildIndex, checkCycleIndex, validIndex } from "../src/public/cycleIndex.vibe";

const citation = 'spec/points/payoutRecognition.md, "Only a paid recipient of a paid, settled monthly-pool cycle is recognized"';
const digest = "a".repeat(64);
const indexGeneratedAt = "2026-11-18T00:00:00.000Z";

function sampleIndex(entryGeneratedAt: string) {
  return {
    schemaVersion: "1" as const,
    generatedAt: indexGeneratedAt,
    cycles: [
      {
        projectId: "alpha",
        cycleId: "2026-10",
        kind: "monthly-pool" as const,
        state: "closed-no-awards" as const,
        generatedAt: entryGeneratedAt,
        contributionWindow: {
          from: "2026-10-01T00:00:00.000Z",
          to: "2026-11-01T00:00:00.000Z",
        },
        reviewEndsAt: null,
        approvedAt: null,
        settledAt: null,
        reward: {
          currency: "USDC" as const,
          capMinor: "1000000",
          suggestedMinor: "0",
          approvedMinor: "0",
          paidMinor: "0",
          feeMinor: "0",
          sharePartsPerMillion: null,
        },
        contributors: [],
        files: {
          sourceSnapshot: { sha256: digest, url: "/data/cycles/alpha/2026-10/source-snapshot.json" },
          proposal: { sha256: digest, url: "/data/cycles/alpha/2026-10/proposal.json" },
          allocation: null,
          executionPlan: null,
          settlement: null,
          windup: null,
        },
      },
    ],
  };
}

async function runValidIndex(value: unknown) {
  const outcome = await Effect.runPromise(Effect.exit(validIndex(value)));
  if (Exit.isSuccess(outcome)) return { ok: true as const, count: outcome.value.cycles.length };
  const failure = Cause.squash(outcome.cause);
  return {
    ok: false as const,
    tag: failure instanceof CycleIndexRefused ? failure._tag : String(failure),
    message: failure instanceof CycleIndexRefused ? failure.message : String(failure),
  };
}

describe("cycle index entry generatedAt validation", () => {
  it(`refuses unparseable, rolled-over, or non-canonical entry.generatedAt instead of bypassing the predating check (${citation})`, async () => {
    const badTimestamps = [
      "",
      "not-a-timestamp",
      "2026-13-01T00:00:00.000Z",
      "2026-02-30T00:00:00.000Z",
      "2026-11-17T00:00:00+02:00",
      "2026-11-17T00:00:00Z",
    ];
    for (const timestamp of badTimestamps) {
      expect(await runValidIndex(sampleIndex(timestamp))).toEqual({
        ok: false,
        tag: "CycleIndexRefused",
        message: "cycle entry.generatedAt is not a UTC timestamp",
      });
    }
  });

  it(`still refuses an entry whose valid UTC timestamp is later than index.generatedAt and accepts valid earlier or equal ones (${citation})`, async () => {
    expect(await runValidIndex(sampleIndex("2026-11-18T00:00:00.001Z"))).toEqual({
      ok: false,
      tag: "CycleIndexRefused",
      message: "cycle index predates one of its cycle entries",
    });
    expect(await runValidIndex(sampleIndex("2026-11-18T00:00:00.000Z"))).toEqual({ ok: true, count: 1 });
    expect(await runValidIndex(sampleIndex("2026-11-17T23:59:59.999Z"))).toEqual({ ok: true, count: 1 });
  });

  it(`refuses a published index.json on disk whose cycle entry has an invalid generatedAt during checkCycleIndex (${citation})`, async () => {
    const program = Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped();
        yield* fs.writeFileString(path.join(dir, "index.json"), JSON.stringify(sampleIndex("not-a-timestamp")));
        const expected = yield* buildIndex(indexGeneratedAt);
        const outcome = yield* Effect.exit(checkCycleIndex(dir, expected));
        if (Exit.isSuccess(outcome)) return { ok: true as const };
        const failure = Cause.squash(outcome.cause);
        return {
          ok: false as const,
          tag: failure instanceof CycleIndexRefused ? failure._tag : String(failure),
          message: failure instanceof CycleIndexRefused ? failure.message : String(failure),
        };
      }),
    );
    const result = await Effect.runPromise(Effect.provide(program, NodeServices.layer));
    expect(result).toEqual({
      ok: false,
      tag: "CycleIndexRefused",
      message: "cycle entry.generatedAt is not a UTC timestamp",
    });
  });
});
