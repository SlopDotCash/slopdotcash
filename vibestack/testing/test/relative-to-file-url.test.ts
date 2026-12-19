import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { relativeTo } from "../../run.ts";

describe("relativeTo file url", () => {
  it("relativizes a checkout path written as a file URL", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-relative-to-"));
    try {
      expect(relativeTo(root, `at file://${root}/src/a.ts and ${root}/src/b.ts`)).toBe("at src/a.ts and src/b.ts");
      expect(relativeTo(root, `file://${root}`)).toBe(".");
      expect(relativeTo(root, `file://${root}2/src/a.ts`)).toBe(`file://${root}2/src/a.ts`);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
