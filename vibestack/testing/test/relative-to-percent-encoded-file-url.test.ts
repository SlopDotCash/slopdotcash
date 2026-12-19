import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { relativeTo } from "../../run.ts";

describe("relativeTo percent-encoded file url", () => {
  it("relativizes a checkout path written as a percent-encoded file URL", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop relative to-"));
    try {
      const encoded = root.replaceAll(" ", "%20");
      expect(relativeTo(root, `at file://${encoded}/src/a.ts and ${root}/src/b.ts`)).toBe("at src/a.ts and src/b.ts");
      expect(relativeTo(root, `file://${encoded}`)).toBe(".");
      expect(relativeTo(root, `file://${encoded}2/src/a.ts`)).toBe(`file://${encoded}2/src/a.ts`);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
