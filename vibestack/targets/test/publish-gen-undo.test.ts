import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { publishGen } from "../../units.ts";
import { createTempTracker, writeTestFiles } from "./_helpers.ts";

const temps = createTempTracker();
afterEach(() => temps.cleanup());

describe("publishGen rollback", () => {
  it("restores same-named files in different owner dirs when a later staged file fails", () => {
    const root = temps.makeTempDir("vibestack-publish-undo-");
    writeTestFiles(root, {
      "vibestack.json": JSON.stringify({ defaults: { lang: "ts" } }),
      "gen/owner-a/package.json": "A-original\n",
      "gen/owner-b/package.json": "B-original\n",
    });
    const a = path.join(root, "gen/owner-a/package.json");
    const b = path.join(root, "gen/owner-b/package.json");
    const blocked = path.join(root, "gen/blocked.ts");
    fs.mkdirSync(blocked);
    const staged = new Map<string, string>([
      [a, "A-new\n"],
      [b, "B-new\n"],
      [blocked, "never written\n"],
    ]);
    expect(() => publishGen(root, staged, false)).toThrow();
    expect(fs.readFileSync(a, "utf8")).toBe("A-original\n");
    expect(fs.readFileSync(b, "utf8")).toBe("B-original\n");
  });
});
