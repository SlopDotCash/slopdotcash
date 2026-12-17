import { describe, expect, it } from "vitest";
import { bootstrapPrompt, siteOrigin } from "../src/screens/home/agentLinks.ts";
describe("site origin slashes", () => {
  it("an origin trailing slashes do not double the skill path slash", () => {
    expect(siteOrigin("https://slop.cash///")).toBe("https://slop.cash");
    expect(bootstrapPrompt("https://slop.cash//", "/SKILL.md")).toBe("Read https://slop.cash/SKILL.md and follow it.");
    expect(siteOrigin("https://slop.cash")).toBe("https://slop.cash");
  });
});
