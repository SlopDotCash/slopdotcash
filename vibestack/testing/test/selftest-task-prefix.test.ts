import { describe, expect, it } from "vitest";
import { isFormalTask } from "../../tasks.ts";

describe("isFormalTask selftest names", () => {
  it("counts only selftest itself and its colon forms as formal", () => {
    expect(isFormalTask("selftestfoo")).toBe(false);
    expect(isFormalTask("pkg#selftestfoo")).toBe(false);
    expect(isFormalTask("selftest")).toBe(true);
    expect(isFormalTask("selftest:models")).toBe(true);
    expect(isFormalTask("selftest:docs")).toBe(false);
    expect(isFormalTask("check")).toBe(true);
  });
});
