import { describe, expect, it } from "vitest";
import { externalHref } from "../src/components/ExternalLink.tsx";
describe("external link", () => {
  it("a non-web external link offers no link", () => {
    expect(externalHref("javascript:alert(1)")).toBeUndefined();
    expect(externalHref("data:text/html,hi")).toBeUndefined();
    expect(externalHref("")).toBeUndefined();
    expect(externalHref("not a url")).toBeUndefined();
  });
  it("a web link stands as given", () => {
    expect(externalHref("https://example.com/x")).toBe("https://example.com/x");
    expect(externalHref(" http://example.com ")).toBe("http://example.com");
  });
});
