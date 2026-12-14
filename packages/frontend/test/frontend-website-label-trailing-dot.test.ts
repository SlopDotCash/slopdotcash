// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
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
