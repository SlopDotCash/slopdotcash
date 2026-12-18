// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"
import { describe, expect, it } from "vitest";
import { bootstrapPrompt, siteOrigin } from "../src/screens/home/agentLinks.ts";

describe("siteOrigin", () => {
  it("strips every trailing slash, not only the last one", () => {
    expect(siteOrigin("https://slop.cash")).toBe("https://slop.cash");
    expect(siteOrigin("https://slop.cash/")).toBe("https://slop.cash");
    expect(siteOrigin("https://slop.cash///")).toBe("https://slop.cash");
    expect(bootstrapPrompt("https://slop.cash//")).toBe("Read https://slop.cash/SKILL.md and follow it.");
  });
});
