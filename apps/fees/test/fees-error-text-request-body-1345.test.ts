// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { errorText } from "../src/kernels/errorText.ts";

describe("errorText request body marker", () => {
  it("cuts the body when the marker is spelled in another case", () => {
    expect(errorText("provider failed request body: {\"secret\":1}")).toBe("provider failed");
    expect(errorText("provider failed Request Body: {\"secret\":1}")).toBe("provider failed");
  });

  it("still cuts the capitalised marker and keeps a plain error whole", () => {
    expect(errorText("provider failed Request body: {\"secret\":1}")).toBe("provider failed");
    expect(errorText("provider failed")).toBe("provider failed");
  });
});
