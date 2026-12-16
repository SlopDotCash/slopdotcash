import { describe, expect, it } from "vitest";
import { identityHref } from "../src/components/Identity.tsx";
describe("identity href", () => {
  it("a blank identity href offers no profile link", () => {
    expect(identityHref("")).toBeUndefined();
    expect(identityHref("  ")).toBeUndefined();
    expect(identityHref(undefined)).toBeUndefined();
  });
  it("a named href stands as given", () => {
    expect(identityHref("/profiles/alice")).toBe("/profiles/alice");
  });
});
