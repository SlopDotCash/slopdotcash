import { describe, expect, it } from "vitest";
import { clientKey } from "../src/projections/modelIdentity.ts";

describe("clientKey", () => {
  it("folds internal whitespace so one client is one statistics row", () => {
    expect(clientKey("Claude Code")).toBe("claude code");
    expect(clientKey("claude  code")).toBe("claude code");
    expect(clientKey("claude\tcode")).toBe("claude code");
    expect(clientKey("  ")).toBeNull();
    expect(clientKey(undefined)).toBeNull();
  });
});
