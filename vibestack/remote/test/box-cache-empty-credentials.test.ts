import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { boxCache } from "../packs.ts";

const tempDirs: string[] = [];
function home(cache: unknown): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-box-cache-"));
  tempDirs.push(root);
  const dir = path.join(root, ".config", "vibestack");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "turbo-cache.json"), JSON.stringify(cache));
  return root;
}
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("box cache credentials", () => {
  it("treats an empty apiUrl or token as no cache", () => {
    expect(boxCache(home({ apiUrl: "", boxToken: "tok" }))).toBeNull();
    expect(boxCache(home({ apiUrl: "https://cache.example", boxToken: "  " }))).toBeNull();
  });

  it("falls back to a write token when the box token is empty", () => {
    expect(boxCache(home({ apiUrl: "https://cache.example", boxToken: "", writeToken: "w" })))
      .toEqual({ apiUrl: "https://cache.example", token: "w", role: "write" });
  });

  it("still prefers a real box token", () => {
    expect(boxCache(home({ apiUrl: "https://cache.example", boxToken: "b", writeToken: "w" })))
      .toEqual({ apiUrl: "https://cache.example", token: "b", role: "box" });
  });
});
