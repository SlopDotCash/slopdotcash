import { describe, expect, it } from "vitest";
import { decodeToBox } from "../wire.ts";

const sha = "a".repeat(40);
const needs = {
  memoryBytes: 1024, reserveBytes: 128, setupMemoryBytes: 256, cpus: 1,
  watch: false, local: false, lifetime: { kind: "result", ceilingMs: 1000, stallMs: 1000 },
  include: [], outputs: [], lazyOutputs: [], envNames: [], envValues: {},
  setup: [], setupInputs: [], provision: [], provisionInputs: [], start: [], node: "22",
};
const run = {
  agent: "agent-1", repoKey: "repo", key: "job-1", worktree: "/tmp/work", home: "/home/box", cwd: "",
  origin: null, upstream: null, state: sha, tree: sha, head: null, delivered: null,
  argv: ["pnpm", "check"], script: null, env: {}, needs, job: "b".repeat(32), stayOn: null, packs: null,
};
const frame = (value: unknown) => JSON.stringify({ n: 1, t: "start", run: value });

describe("run request wire validation", () => {
  it("accepts a complete start frame", () => {
    expect(decodeToBox(frame(run))).toMatchObject({ n: 1, frame: { t: "start" } });
  });
  it("rejects start frames missing required run fields", () => {
    for (const field of ["agent", "worktree", "origin", "head", "delivered", "script", "env"] as const) {
      const bad: Record<string, unknown> = { ...run };
      delete bad[field];
      expect(() => decodeToBox(frame(bad)), field).toThrow(/unexpected frame/);
    }
  });
  it("rejects malformed env and needs", () => {
    expect(() => decodeToBox(frame({ ...run, env: { FOO: 1 } }))).toThrow(/unexpected frame/);
    expect(() => decodeToBox(frame({ ...run, needs: { lifetime: { kind: "result", ceilingMs: 1000, stallMs: 1000 } } }))).toThrow(/unexpected frame/);
    expect(() => decodeToBox(frame({ ...run, needs: { ...needs, include: [1] } }))).toThrow(/unexpected frame/);
  });
});
