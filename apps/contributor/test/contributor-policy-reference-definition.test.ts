// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { markdownReferenceUrls, withReferencedDefinitions } from "../src/artifacts/policy.ts";

describe("withReferencedDefinitions angle-bracket destinations", () => {
  it("round-trips a definition whose URL contains a space", () => {
    const body = "[spec]: <https://example.com/a b>\n\nSee [spec].";
    const row = "See [spec].";
    const combined = withReferencedDefinitions(body, row);
    expect(markdownReferenceUrls(combined)).toEqual([{ url: "https://example.com/a b", presentation: "link" }]);
  });

  it("leaves an ordinary bare definition unchanged", () => {
    const body = "[spec]: https://example.com/ab\n\nSee [spec].";
    expect(withReferencedDefinitions(body, "See [spec].")).toBe("[spec]: https://example.com/ab\nSee [spec].");
  });
});
