import { describe, expect, it } from "vitest";
import { requirementsFor } from "../project.ts";
import { decodeToBox, encode, type RunRequest } from "../wire.ts";
import { jobKey } from "./helpers.ts";

const sha = "a".repeat(40);
const run: RunRequest = {
  agent: "a", repoKey: "r", key: "k", worktree: "/w", home: "/h", cwd: "", origin: null, upstream: null, state: sha, tree: sha, head: null, delivered: null,
  argv: ["pnpm", "check"], script: "check", env: {}, needs: requirementsFor([], "check"), job: jobKey("ab"), stayOn: null, packs: null,
};
const start = (changed: Record<string, unknown>) => JSON.stringify({ n: 1, t: "start", run: { ...run, ...changed } });

describe("wire start frame", () => {
  it("round-trips a well-formed run request", () => {
    expect(decodeToBox(encode({ t: "start", run }, 1))).toEqual({ n: 1, frame: { t: "start", run } });
  });

  it("refuses a run request whose fields are not what the box reads them as", () => {
    for (const changed of [
      { agent: 42 },
      { worktree: 123 },
      { origin: 7 },
      { head: { evil: true } },
      { delivered: "not-a-sha" },
      { script: 9 },
      { env: "PATH=/x" },
      { env: { PATH: 7 } },
    ]) expect(() => decodeToBox(start(changed))).toThrow();
  });
});
