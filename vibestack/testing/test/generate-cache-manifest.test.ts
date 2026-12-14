import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateTests } from "../generate.ts";

describe("generateTests cache manifest", () => {
  it("regenerates instead of crashing on a wrong-shaped manifest", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-generate-cache-"));
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "fixture", type: "module" }));
      fs.writeFileSync(path.join(root, "src/user.schema.ts"), "export const nothing = 1;\n");
      await generateTests(root);
      const manifest = path.join(root, ".cache/generated/tests/manifest.json");
      for (const broken of ["null", JSON.stringify({ generator: 1, inputHash: "h", files: {}, skipped: [null] }), JSON.stringify({ generator: 1, inputHash: "h", files: { "a.test.ts": null }, skipped: [] })]) {
        if (fs.existsSync(manifest)) fs.writeFileSync(manifest, broken);
        await expect(generateTests(root)).resolves.toBeDefined();
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
