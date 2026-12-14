import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateTests } from "../generate.ts";

describe("generateTests source collision", () => {
  it("reports a .schema.vibe shadowed by a same-stem .schema.ts instead of overwriting its tests", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-generate-collision-"));
    try {
      fs.mkdirSync(path.join(root, "src"), { recursive: true });
      fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "fixture", type: "module" }));
      fs.writeFileSync(path.join(root, "src/user.schema.ts"), "export const nothing = 1;\n");
      fs.writeFileSync(path.join(root, "src/user.schema.vibe"), "export const nothing = 1;\n");
      const result = await generateTests(root);
      const written = [...result.written, ...result.unchanged].filter((file) => file.endsWith("user.schema.test.ts"));
      expect(written.length).toBeLessThanOrEqual(1);
      expect(result.skipped.some((entry) => entry.reason.includes("already generated from"))).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
