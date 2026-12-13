// spec/operations/release.md, "Every required check binds the same source and built artifact"
import { assert, it } from "@effect/vitest";
import { workerBuild } from "../src/vite.ts";

function refused(run: () => unknown): string {
  try {
    run();
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

it('a compat list naming no worker or program is refused, and a named one builds (spec/operations/release.md, "Every required check binds the same source and built artifact")', () => {
  assert.deepStrictEqual(
    {
      typoWorker: refused(() => workerBuild({ workers: { sandbox: "src/workers/sandbox.vibe" }, nodeCompat: ["sandbx"] })),
      typoProgram: refused(() => workerBuild({ programs: { local: "src/programs/local.vibe" }, localPrograms: ["locl"] })),
      named: refused(() => workerBuild({ workers: { sandbox: "src/workers/sandbox.vibe" }, programs: { local: "src/programs/local.vibe" }, nodeCompat: ["sandbox"], localPrograms: ["local"] })),
    },
    {
      typoWorker: "workerBuild nodeCompat names no worker: sandbx",
      typoProgram: "workerBuild localPrograms names no program: locl",
      named: "",
    },
  );
});
