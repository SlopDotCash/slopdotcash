import { channel } from "node:diagnostics_channel";
import { describe, expect, it } from "vitest";
import { startPhaseTimings } from "../../commands.ts";

describe("startPhaseTimings", () => {
  it("adds up a phase that runs more than once", () => {
    const done = startPhaseTimings();
    const publish = (phase: string, event: string, elapsedMs: number) =>
      channel("vibestack:check:phase").publish({ root: "/repo", phase, event, elapsedMs });
    publish("gen", "start", 0);
    publish("gen", "end", 1000);
    publish("gen", "start", 2000);
    publish("gen", "end", 3500);
    publish("check", "start", 3500);
    publish("check", "end", 4000);
    const out = done();
    expect(out).toContain("gen          2.50s");
    expect(out).toContain("check        0.50s");
  });
});
