// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { xHandle } from "../src/kernels/projectLinks.ts";
describe("x handle trailing slash", () => {
  it("a stored profile link with a trailing slash still names its handle", () => {
    expect(xHandle("https://x.com/slopcash/")).toBe("slopcash");
  });
  it("a link naming no handle still reads as none", () => {
    expect(xHandle("https://x.com/")).toBeNull();
    expect(xHandle("https://example.org/slopcash")).toBeNull();
  });
});
