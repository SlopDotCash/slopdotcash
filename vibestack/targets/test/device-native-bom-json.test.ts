import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { capacitorDepsHash, planCapacitorDev } from "../../device-native.ts";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "vsr-bom-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe("planCapacitorDev with BOM-prefixed JSON", () => {
  it("keeps the tracked config fields and hashes the plugin deps", () => {
    fs.writeFileSync(
      path.join(root, "capacitor.config.json"),
      `\uFEFF${JSON.stringify({ appId: "dev.vibestack.demo", appName: "Demo", webDir: "dist" })}\n`,
      "utf8",
    );
    fs.writeFileSync(
      path.join(root, "package.json"),
      `\uFEFF${JSON.stringify({ name: "demo", dependencies: { "@capacitor/camera": "7.0.0" } })}\n`,
      "utf8",
    );
    const plan = planCapacitorDev({ appDir: root, platform: "android", serverUrl: "http://127.0.0.1:5173" });
    expect(plan.ephemeralConfig?.appId).toBe("dev.vibestack.demo");
    expect(plan.ephemeralConfig?.webDir).toBe("dist");
    const before = capacitorDepsHash(root);
    fs.writeFileSync(
      path.join(root, "package.json"),
      `\uFEFF${JSON.stringify({ name: "demo", dependencies: { "@capacitor/camera": "7.1.0" } })}\n`,
      "utf8",
    );
    expect(capacitorDepsHash(root)).not.toBe(before);
  });
});
