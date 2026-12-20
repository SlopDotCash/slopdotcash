// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"
import { describe, expect, it } from "vitest";
import { agentLinks } from "../src/screens/home/agentLinks.ts";

describe("agent shortcut links", () => {
  it("keeps a whole emoji in the prompt it encodes", () => {
    const link = agentLinks("Ship it \u{1F680}", "https://slop.cash").find((entry) => entry.agent === "Claude Code");
    expect(link?.href).toContain(encodeURIComponent("\u{1F680}"));
    expect(link?.href).not.toContain(encodeURIComponent("\uFFFD"));
  });

  it("still replaces a lone surrogate half", () => {
    const link = agentLinks("broken \uD83D half", "https://slop.cash").find((entry) => entry.agent === "Claude Code");
    expect(link?.href).toContain(encodeURIComponent("\uFFFD"));
  });
});
