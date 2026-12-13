// spec/frontend/presentation.md, "Agent shortcuts sit beside the generic agent setup and opening one also copies the prompt"
import { describe, expect, it } from "vitest";
import { agentLinks } from "../src/screens/home/agentLinks.ts";

const hrefOf = (prompt: string, agent: string) => agentLinks(prompt, "https://slop.cash").find((link) => link.agent === agent)?.href;

describe("agent shortcut links", () => {
  it("keeps astral characters in the prompt intact instead of replacing each surrogate half", () => {
    const prompt = "Ship 🚀 and play 𝄞";
    expect(hrefOf(prompt, "Claude Code")).toBe(`claude://code/new?q=${encodeURIComponent(prompt)}`);
    expect(hrefOf(prompt, "Codex")).toBe(`codex://new?prompt=${encodeURIComponent(prompt)}`);
  });

  it("still replaces a lone surrogate so encoding cannot throw", () => {
    expect(hrefOf("a\ud800b", "Claude Code")).toBe(`claude://code/new?q=${encodeURIComponent("a\ufffdb")}`);
    expect(hrefOf("a\udc00b", "Claude Code")).toBe(`claude://code/new?q=${encodeURIComponent("a\ufffdb")}`);
  });
});
