import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { tests as checkTests } from "../check.ts";

describe("the tests stage in nightly mode", () => {
  it("does not append --mode nightly to a test script that is not Vitest", async () => {
    const dir = fs.mkdtempSync(path.join(tmpdir(), "vibestack-nightly-"));
    try {
      fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({
        name: "nightly-non-vitest",
        type: "module",
        scripts: { test: `node -e "process.exit(process.argv.includes('--mode') ? 1 : 0)"` },
      }));
      const specs = [{ file: "spec/index.md", name: "index", stories: [{ title: "Story: Go", text: "" }], rules: [] }] as unknown as Parameters<typeof checkTests>[2];
      const remember: Parameters<typeof checkTests>[3] = async (_k, run) => run();
      const results = await checkTests(dir, "", specs, remember, "nightly", true, false);
      expect(results.some(([ok, stage, msg]) => ok && stage === "tests" && msg === "pass")).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
