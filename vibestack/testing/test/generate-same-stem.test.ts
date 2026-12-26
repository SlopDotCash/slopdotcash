import { describe, expect, it } from "@effect/vitest";
import fs from "node:fs";
import path from "node:path";
import { generateTests } from "../generate.ts";

describe("generated tests", () => {
  it("a schema kept as both .ts and .vibe gets a generated test for each, not one overwriting the other", async () => {
    const dir = path.join(import.meta.dirname, ".cache", "generate-same-stem");
    fs.rmSync(dir, { recursive: true, force: true });
    fs.cpSync(path.join(import.meta.dirname, "fixture/good"), dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "src/point.schema.vibe"),
      `import { Schema } from "effect"\n\nexport const Extra = Schema.Struct({ z: Schema.Int })\n`,
    );
    const out = path.join(dir, ".cache/generated/tests");
    const first = await generateTests(dir);
    expect(first.written).toContain("src/point.schema.test.ts");
    expect(first.written).toContain("src/point.schema.vibe.test.ts");
    expect(fs.readFileSync(path.join(out, "src/point.schema.test.ts"), "utf8")).toContain("from src/point.schema.ts");
    expect(fs.readFileSync(path.join(out, "src/point.schema.vibe.test.ts"), "utf8")).toContain("from src/point.schema.vibe");
    const manifest = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")) as {
      files: Record<string, { source: string }>;
    };
    expect(manifest.files["src/point.schema.test.ts"]?.source).toBe("src/point.schema.ts");
    expect(manifest.files["src/point.schema.vibe.test.ts"]?.source).toBe("src/point.schema.vibe");
    const second = await generateTests(dir);
    expect(second.written).toEqual([]);
    expect(second.unchanged).toContain("src/point.schema.test.ts");
    expect(second.unchanged).toContain("src/point.schema.vibe.test.ts");
  });
});
