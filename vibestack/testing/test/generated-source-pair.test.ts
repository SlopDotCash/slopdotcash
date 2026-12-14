import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { generateTests } from "../generate.ts";

const root = path.resolve(import.meta.dirname, "../../..");

describe("generateTests with a schema in both forms", () => {
  it("keeps the .ts of a .ts/.vibe pair instead of letting one overwrite the other's test", async () => {
    const dir = fs.mkdtempSync(path.join(tmpdir(), "vibestack-gen-pair-"));
    try {
      fs.mkdirSync(path.join(dir, "src"));
      fs.mkdirSync(path.join(dir, "node_modules"));
      fs.symlinkSync(path.join(root, "node_modules/effect"), path.join(dir, "node_modules/effect"), "dir");
      fs.writeFileSync(path.join(dir, "src/point.schema.ts"), 'import { Schema } from "effect";\nexport const Point = Schema.Struct({ x: Schema.Int });\n');
      fs.writeFileSync(path.join(dir, "src/point.schema.vibe"), "import { Schema } from \"effect\"\n\nexport const Point = Schema.Struct({ x: Schema.Int })\n");
      const result = await generateTests(dir);
      expect(result).toEqual({ written: ["src/point.schema.test.ts"], unchanged: [], removed: [], skipped: [] });
      const generated = fs.readFileSync(path.join(dir, ".cache/generated/tests/src/point.schema.test.ts"), "utf8");
      expect(generated).toContain("from src/point.schema.ts");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
