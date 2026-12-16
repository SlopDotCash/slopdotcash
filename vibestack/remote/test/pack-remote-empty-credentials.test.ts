import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { packRemote } from "../machine.ts";

function homeWith(cache: unknown): string {
  const home = mkdtempSync(path.join(tmpdir(), "vibe-packremote-"));
  mkdirSync(path.join(home, ".config", "vibestack"), { recursive: true });
  writeFileSync(path.join(home, ".config", "vibestack", "turbo-cache.json"), JSON.stringify(cache));
  return home;
}

describe("packRemote", () => {
  it("treats blank credentials as no shared cache", () => {
    expect(packRemote({}, homeWith({ apiUrl: "", boxToken: "tok" }))).toBeNull();
    expect(packRemote({}, homeWith({ apiUrl: "https://cache.example", boxToken: "  " }))).toBeNull();
  });
});
