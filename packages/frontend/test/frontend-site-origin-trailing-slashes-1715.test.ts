// spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"
import { describe, expect, it } from "vitest";
import { bootstrapPrompt, siteOrigin } from "../src/screens/home/agentLinks.ts";
describe("site origin trailing slashes", () => {
  it("strips every trailing slash", () => {
    expect(siteOrigin("https://example.com//")).toBe("https://example.com");
    expect(siteOrigin("https://example.com///")).toBe("https://example.com");
    expect(bootstrapPrompt("https://example.com//", "/SKILL.md")).toBe("Read https://example.com/SKILL.md and follow it.");
  });
  it("still reads an ordinary origin as before", () => {
    expect(siteOrigin("https://example.com/")).toBe("https://example.com");
    expect(siteOrigin("https://example.com")).toBe("https://example.com");
  });
});
