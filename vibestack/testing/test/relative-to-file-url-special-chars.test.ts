import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { relativeTo } from "../../run.ts";

describe("relativeTo file url special chars", () => {
  it("relativizes a checkout path written as a file URL with encoded # and ? and mixed-case hex", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-relative-"));
    const root = path.join(base, "my #checkout? é");
    fs.mkdirSync(root);
    try {
      const url = pathToFileURL(root).href;
      expect(relativeTo(root, `at ${url}/src/a.ts and ${root}/src/b.ts`)).toBe("at src/a.ts and src/b.ts");
      const mixed = url.replace("%C3%A9", "%c3%A9");
      expect(relativeTo(root, `at ${mixed}/src/a.ts`)).toBe("at src/a.ts");
      expect(relativeTo(root, url)).toBe(".");
      expect(relativeTo(root, `${url}2/src/a.ts`)).toBe(`${url}2/src/a.ts`);
      const sibling = `${url}%C3%A9`;
      expect(relativeTo(root, `at ${sibling}/src/a.ts`)).toBe(`at ${sibling}/src/a.ts`);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
  it("does not fold hex case in a plain path that literally contains a percent escape", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "slop-relative-literal-"));
    const root = path.join(base, "%C3%A9checkout");
    fs.mkdirSync(root);
    try {
      expect(relativeTo(root, `${root}/src/a.ts`)).toBe("src/a.ts");
      const distinct = path.join(base, "%c3%a9checkout", "src", "a.ts");
      expect(relativeTo(root, distinct)).toBe(distinct);
      const url = pathToFileURL(root).href;
      expect(relativeTo(root, `${url}/src/a.ts`)).toBe("src/a.ts");
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});
