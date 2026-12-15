import { afterEach, describe, expect, it } from "vitest";
import { isRestoredCiCache } from "../../installed.ts";

const saved = { CI: process.env.CI, GITHUB_ACTIONS: process.env.GITHUB_ACTIONS };
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v);
});
describe("isRestoredCiCache", () => {
  it("recognises CI=1 as well as CI=true, and not CI=false", () => {
    delete process.env.GITHUB_ACTIONS;
    process.env.CI = "1";
    expect(isRestoredCiCache()).toBe(true);
    process.env.CI = "True";
    expect(isRestoredCiCache()).toBe(true);
    process.env.CI = "false";
    expect(isRestoredCiCache()).toBe(false);
  });
});
