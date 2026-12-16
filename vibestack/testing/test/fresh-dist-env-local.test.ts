import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isFreshDist } from "../../explore.ts";

describe("isFreshDist", () => {
  it("a mode-local env file newer than dist means dist is not fresh", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "fresh-dist-"));
    fs.mkdirSync(path.join(root, "dist"));
    const dist = path.join(root, "dist", "index.html");
    fs.writeFileSync(dist, "<html></html>");
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(dist, past, past);
    expect(isFreshDist(root)).toBe(true);
    fs.writeFileSync(path.join(root, ".env.production.local"), "VITE_X=1\n");
    expect(isFreshDist(root)).toBe(false);
  });
});
