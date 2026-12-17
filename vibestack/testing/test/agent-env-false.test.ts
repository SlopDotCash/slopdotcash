import { describe, expect, it } from "vitest";
import { agentOfEnvironment } from "../../worktrees.ts";

describe("agentOfEnvironment", () => {
  it("does not treat a false marker value as the agent running", () => {
    expect(agentOfEnvironment({ CLAUDECODE: "0" })).toBeUndefined();
    expect(agentOfEnvironment({ CLAUDECODE: "false" })).toBeUndefined();
    expect(agentOfEnvironment({ GEMINI_CLI: "off" })).toBeUndefined();
    expect(agentOfEnvironment({ CODEX_THREAD_ID: "0" })).toBeUndefined();
  });
  it("still recognises a real marker", () => {
    expect(agentOfEnvironment({ CLAUDECODE: "1" })?.agent).toBe("claude");
    expect(agentOfEnvironment({ AI_AGENT: "claude-code" })?.agent).toBe("claude");
  });
});
