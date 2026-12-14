import { describe, expect, it } from "vitest";
import { websiteLabel } from "../src/kernels/projectLinks.ts";

describe("frontend website label", () => {
  it("a website on the trailing-dot host labels as its host", () => {
    expect(websiteLabel("https://www.example.com./about")).toBe("example.com/about");
    expect(websiteLabel("https://example.com./")).toBe("example.com");
    expect(websiteLabel("https://example.com/about")).toBe("example.com/about");
    expect(websiteLabel("https://www.example.com../about")).toBe("example.com/about");
    expect(websiteLabel("https://example.com../")).toBe("example.com");
  });
});
