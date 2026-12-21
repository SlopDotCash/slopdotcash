// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"; spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"
import { describe, expect, it } from "vitest";
import { bootstrapPrompt, siteOrigin } from "../src/screens/home/agentLinks.ts";

describe("agent link origin", () => {
  it("strips every trailing slash so the skill address has one slash", () => {
    expect(siteOrigin("https://slop.cash//")).toBe("https://slop.cash");
    expect(bootstrapPrompt("https://slop.cash//", "/SKILL.md")).toBe("Read https://slop.cash/SKILL.md and follow it.");
  });
  it("still leaves an origin without a trailing slash untouched", () => {
    expect(siteOrigin("https://slop.cash")).toBe("https://slop.cash");
  });
});
