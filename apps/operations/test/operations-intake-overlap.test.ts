// spec/operations/intakeHealth.md, "Story: Renew the observation only from a usable GitHub answer"
import { Effect, Layer } from "effect";
import { describe, expect, it } from "vitest";
import { d1 } from "@repo/platform/d1";
import { outboundVia } from "@repo/platform/http";
import { openMemoryD1 } from "@repo/platform/sqliteD1";
import { settableClock } from "@repo/platform/testing/clock";
import { readMigrations } from "@repo/platform/testing/paths";
import { renewIntake } from "../src/intakeHealth/renewal.vibe";
import { storedObservation } from "../src/intakeHealth/store.vibe";

describe("overlapping intake renewals", () => {
  it.each([0, 1])("report the stored disabled answer to a late enabled renewal %i ms behind it", async (gap) => {
    const db = openMemoryD1(readMigrations());
    const clock = settableClock(1000);
    const storage = d1(db.database);
    const run = (fetch: () => Promise<Response>) => Effect.runPromise(
      Effect.provide(renewIntake("OperatorScript", undefined), Layer.mergeAll(storage, clock.layer, outboundVia({ fetch }))));
    try {
      const late = await run(async () => {
        clock.advance(gap);
        const first = await run(() => Promise.resolve(Response.json({ enabled: false })));
        expect(first.result.tag).toBe("Renewed");
        return Response.json({ enabled: true });
      });
      const row = await Effect.runPromise(Effect.provide(storedObservation(), storage));
      expect(row).toEqual({ tag: "Observed", enabled: false, verifiedAt: 1000 + gap });
      expect({ result: late.result.tag, observation: late.observation }).toEqual({ result: "OlderThanStored", observation: row });
    } finally {
      db.close();
    }
  });
});
