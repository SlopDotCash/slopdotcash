// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { safeWebsite } from "../src/screens/projects/ProjectLinks.tsx";
describe("project website credentials", () => {
  it("a website carrying credentials is not shown", () => {
    expect(safeWebsite("https://user:secret@example.com/")).toBe("");
    expect(safeWebsite("https://user@example.com/")).toBe("");
    expect(safeWebsite("http://example.com/")).toBe("");
  });
  it("a plain https website still shows", () => {
    expect(safeWebsite("https://example.com/path")).toBe("https://example.com/path");
    expect(safeWebsite(null)).toBe("");
  });
});
