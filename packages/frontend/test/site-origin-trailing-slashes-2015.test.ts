// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"
import { describe, expect, it } from "vitest";
import { bootstrapPrompt, siteOrigin } from "../src/screens/home/agentLinks.ts";

describe("site origin", () => {
  it("drops every trailing slash after the host", () => {
    expect(siteOrigin("https://slop.cash//")).toBe("https://slop.cash");
    expect(bootstrapPrompt("https://slop.cash///", "/SKILL.md")).toBe("Read https://slop.cash/SKILL.md and follow it.");
  });

  it("leaves an ordinary origin and a bare scheme alone", () => {
    expect(siteOrigin("https://slop.cash")).toBe("https://slop.cash");
    expect(siteOrigin("https://slop.cash/")).toBe("https://slop.cash");
    expect(siteOrigin("https://")).toBe("https://");
  });
});
