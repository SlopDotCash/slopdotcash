import { describe, expect, it } from "vitest";
import { isVitestScript } from "../check.ts";

describe("isVitestScript", () => {
  it("recognises package-runner spellings of vitest", () => {
    expect(isVitestScript("vitest run")).toBe(true);
    expect(isVitestScript("pnpm vitest run")).toBe(true);
    expect(isVitestScript("pnpm exec vitest run")).toBe(true);
    expect(isVitestScript("yarn vitest run")).toBe(true);
    expect(isVitestScript("bunx vitest run")).toBe(true);
    expect(isVitestScript("CI=1 yarn dlx vitest run")).toBe(true);
  });
  it("does not claim other scripts or a script that sets its own workers", () => {
    expect(isVitestScript("pnpm run build")).toBe(false);
    expect(isVitestScript("echo vitest")).toBe(false);
    expect(isVitestScript("pnpm vitest run --maxWorkers=2")).toBe(false);
    expect(isVitestScript("vitest run && echo done")).toBe(false);
  });
});
