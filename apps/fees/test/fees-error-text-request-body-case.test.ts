// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { errorText } from "../src/kernels/errorText.ts";

describe("errorText request body marker", () => {
  it("cuts a request body named in any letter case", () => {
    expect(errorText("RPC failed request body: {secret}")).toBe("RPC failed");
    expect(errorText("RPC failed REQUEST BODY: {secret}")).toBe("RPC failed");
  });
  it("keeps the exact marker and plain text unchanged", () => {
    expect(errorText("RPC failed Request body: {secret}")).toBe("RPC failed");
    expect(errorText("RPC failed plainly")).toBe("RPC failed plainly");
  });
});
