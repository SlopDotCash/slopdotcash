import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { capacitorDepsHash } from "../../device-native.ts";

describe("capacitorDepsHash catalog definitions", () => {
  it("changes when the catalog version changes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cap-catalog-"));
    const app = path.join(root, "apps", "mobile");
    fs.mkdirSync(app, { recursive: true });
    fs.writeFileSync(path.join(app, "package.json"), JSON.stringify({ dependencies: { "@capacitor/core": "catalog:" } }));
    fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "catalog:\n  '@capacitor/core': 6.0.0\n");
    const before = capacitorDepsHash(app);
    fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "catalog:\n  '@capacitor/core': 7.0.0\n");
    expect(capacitorDepsHash(app)).not.toBe(before);
  });
  it("ignores workspace text for a pinned dependency", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cap-pinned-"));
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ dependencies: { "@capacitor/core": "7.0.0" } }));
    fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "catalog: {}\n");
    const before = capacitorDepsHash(root);
    fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "catalog:\n  other: 1.0.0\n");
    expect(capacitorDepsHash(root)).toBe(before);
  });
});
