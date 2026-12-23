// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { websiteLabel } from "../src/kernels/projectLinks.ts";
describe("website label", () => {
  it("keeps the slash before a root query", () => {
    expect(websiteLabel("https://example.com/?ref=slop")).toBe("example.com/?ref=slop");
    expect(websiteLabel("https://www.example.com/?ref=slop")).toBe("example.com/?ref=slop");
  });
  it("still labels an ordinary website as before", () => {
    expect(websiteLabel("https://www.example.com/")).toBe("example.com");
    expect(websiteLabel("https://example.com/docs?ref=slop")).toBe("example.com/docs?ref=slop");
    expect(websiteLabel("not a url")).toBe("not a url");
  });
});
