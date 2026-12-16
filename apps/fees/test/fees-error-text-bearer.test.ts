// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { errorText } from "../src/kernels/errorText.ts";

describe("errorText bearer credential redaction", () => {
  it("redacts the credential after a Bearer scheme instead of recording it", () => {
    expect(errorText("request failed: Authorization: Bearer abc.def-123 rejected")).toBe("request failed: Authorization: Bearer <redacted> rejected");
    expect(errorText("bearer abc123")).toBe("bearer <redacted>");
    expect(errorText("BEARER abc123 expired")).toBe("BEARER <redacted> expired");
  });

  it("keeps ordinary error text and url redaction as they were", () => {
    expect(errorText("provider timeout after 30s")).toBe("provider timeout after 30s");
    expect(errorText("see https://example.com/path?key=abc for details")).toBe("see <url> for details");
    expect(errorText("")).toBe("unknown error");
  });
});
