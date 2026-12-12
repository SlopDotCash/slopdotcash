import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { loadManifest } from "../registry.ts";

it("refuses a manifest that names one emulator service twice", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-emu-dup-"));
  const entry = (service: string) => ({
    service,
    kind: "http",
    provider: "vibestack-custom",
    baseUrlEnv: "X_BASE_URL",
    files: [],
    status: "unverified",
    contractHash: "",
  });
  fs.mkdirSync(path.join(root, "emulators"), { recursive: true });
  try {
    fs.writeFileSync(
      path.join(root, "emulators", "manifest.json"),
      JSON.stringify({ version: 1, entries: [entry("dup"), entry(" dup ")] }),
    );
    expect(() => loadManifest(root)).toThrow(/duplicate emulator service "dup"/);
    fs.writeFileSync(
      path.join(root, "emulators", "manifest.json"),
      JSON.stringify({ version: 1, entries: [entry("one"), entry("two")] }),
    );
    expect(loadManifest(root).entries.map((e) => e.service)).toEqual(["one", "two"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
