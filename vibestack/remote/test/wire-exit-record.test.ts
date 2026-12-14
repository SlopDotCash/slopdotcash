import { describe, expect, it } from "vitest";
import { decodeFromBox, encode } from "../wire.ts";

const record = {
  runId: "r1", box: "b", worktree: "w", script: null, argv: ["true"], outcome: "exited", exitCode: 0,
  waitedMs: 1, setupMs: 1, durationMs: 1, requestedBytes: 1, limitBytes: 1, peakBytes: 1,
  cgroupPeakBytes: 0, oomKills: 0, boxMemoryBytes: 1, endedAt: "2026-12-14T00:00:00Z",
};

describe("wire exit record", () => {
  it("accepts a complete run record", () => {
    expect(decodeFromBox(encode({ t: "exit", record } as never, 1))).toEqual({ n: 1, frame: { t: "exit", record } });
  });

  it("refuses a record missing the fields the client reads", () => {
    for (const bad of [
      { exitCode: 0 },
      { ...record, outcome: "oom", argv: undefined },
      { ...record, outcome: "vanished" },
      { ...record, waitedMs: "soon" },
      { ...record, facts: {} },
      { ...record, oomCause: "bogus" },
      { ...record, swapPeakBytes: -1 },
      { ...record, warm: { seeded: 1 } },
    ]) {
      expect(() => decodeFromBox(JSON.stringify({ n: 1, t: "exit", record: bad }))).toThrow();
    }
  });
});
