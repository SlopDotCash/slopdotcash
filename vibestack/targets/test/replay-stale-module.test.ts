import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tsTarget } from "../ts.ts";

describe("ts replay", () => {
  it("replays the generated module as it is now, not as first imported", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-replay-"));
    const ownerDir = path.join(root, "owner");
    const gen = path.join(ownerDir, "gen");
    fs.mkdirSync(gen, { recursive: true });
    const file = path.join(gen, "spec.ts");
    const req = { root, ownerDir, owner: {} as never, spec: { name: "spec" } as never, model: {} as never, traces: [], memory: {} as never };
    const counter = globalThis as { __replay382?: number };
    counter.__replay382 = 0;
    fs.writeFileSync(file, "globalThis.__replay382 = (globalThis.__replay382 ?? 0) + 1;\n");
    await tsTarget.replay!(req);
    fs.writeFileSync(file, "globalThis.__replay382 = (globalThis.__replay382 ?? 0) + 10;\n");
    await tsTarget.replay!(req);
    expect(counter.__replay382).toBe(11);
  });
});
