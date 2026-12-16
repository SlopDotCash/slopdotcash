// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { describe, expect, it } from "vitest";
import { pinned } from "../src/workers/attester.classes.ts";
describe("attester pinned empty list", () => {
  it("an empty deployment list with spaces pins nothing", () => {
    expect(pinned("[ ]")).toBe(false);
    expect(pinned("[\n]")).toBe(false);
    expect(pinned("[]")).toBe(false);
  });
  it("a named deployment still pins", () => {
    expect(pinned('[{"network":"base-mainnet"}]')).toBe(true);
    expect(pinned(undefined)).toBe(false);
  });
});
