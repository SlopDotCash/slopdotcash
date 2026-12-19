// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { errorText } from "../src/kernels/errorText.ts";

describe("errorText", () => {
  it("redacts a scheme-less host address like a scheme URL", () => {
    expect(errorText("failed www.example.com/path?token=abc123 retry")).toBe("failed <url> retry");
    expect(errorText("failed example.com/path?token=abc123 retry")).toBe("failed <url> retry");
    expect(errorText("failed user:pass@example.com:8443/path retry")).toBe("failed <url> retry");
  });

  it("keeps ordinary dotted words", () => {
    expect(errorText("failed in errorText.ts today")).toBe("failed in errorText.ts today");
    expect(errorText("see example.com today")).toBe("see example.com today");
  });
});
