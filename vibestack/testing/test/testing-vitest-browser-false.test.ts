import { describe, expect, it } from "vitest";
import { wantsBrowserProject } from "../vitest.ts";

describe("wantsBrowserProject", () => {
  it("does not add the browser project for --browser=false", () => {
    expect(wantsBrowserProject(["vitest", "run", "--browser=false"])).toBe(false);
    expect(wantsBrowserProject(["vitest", "run", "--browser.enabled=false"])).toBe(false);
    expect(wantsBrowserProject(["vitest", "run", "--browser"])).toBe(true);
    expect(wantsBrowserProject(["vitest", "run", "--project=node"])).toBe(false);
  });
});
