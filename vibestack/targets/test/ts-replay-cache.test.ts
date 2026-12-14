import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { tsTarget } from "../ts.ts";
import { createTempTracker } from "./_helpers.ts";

const temps = createTempTracker();
afterEach(() => temps.cleanup());

describe("ts replay", () => {
  it("replays the regenerated module, not the previous generation cached at the same path", async () => {
    const root = temps.makeTempDir("vibestack-replay-cache-");
    const gen = path.join(root, "gen");
    fs.mkdirSync(gen, { recursive: true });
    const file = path.join(gen, "counter.ts");
    const moduleOf = (by: number) =>
      `export const initial = { count: 0 };\nexport const enabled = () => true;\nexport const step = (s: { count: number }) => ({ count: s.count + ${by} });\n`;
    const replay = (count: number) =>
      tsTarget.replay!({
        root,
        ownerDir: root,
        owner: undefined as never,
        spec: { name: "counter" } as never,
        model: undefined as never,
        traces: [[{ event: {}, state: { count } } as never]],
        memory: undefined as never,
      });
    fs.writeFileSync(file, moduleOf(1));
    expect((await replay(1)).ok).toBe(true);
    fs.writeFileSync(file, moduleOf(2));
    expect((await replay(2)).ok).toBe(true);
  });

  it("replays the regenerated _machine.ts sibling when only it changes", async () => {
    const root = temps.makeTempDir("vibestack-replay-machine-");
    const gen = path.join(root, "gen");
    fs.mkdirSync(gen, { recursive: true });
    fs.writeFileSync(
      path.join(gen, "counter.ts"),
      `import { inc } from "./_machine.ts";\nexport const initial = { count: 0 };\nexport const enabled = () => true;\nexport const step = (s: { count: number }) => ({ count: s.count + inc });\n`,
    );
    const machine = path.join(gen, "_machine.ts");
    const replay = (count: number) =>
      tsTarget.replay!({
        root,
        ownerDir: root,
        owner: undefined as never,
        spec: { name: "counter" } as never,
        model: undefined as never,
        traces: [[{ event: {}, state: { count } } as never]],
        memory: undefined as never,
      });
    fs.writeFileSync(machine, "export const inc = 1;\n");
    expect((await replay(1)).ok).toBe(true);
    // The entry module is byte-identical; only its _machine.ts dependency regenerated. Replay must
    // observe the new machine behaviour, not the generation Node cached under the plain specifier.
    fs.writeFileSync(machine, "export const inc = 2;\n");
    expect((await replay(2)).ok).toBe(true);
  });
});
