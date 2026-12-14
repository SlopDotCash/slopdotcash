import { describe, expect, it } from "vitest";
import { AGENT_GUIDANCE, withAgentBlock, withShellBlock } from "../cli.ts";

describe("remote setup blocks", () => {
  it("removes later copies when replacing a shell or agent block", () => {
    const shell = [
      "export KEEP=1",
      withShellBlock("", "/old/bin"),
      "export MIDDLE=1",
      withShellBlock("", "/older/bin"),
      "export AFTER=1",
    ].join("\n");
    const fixedShell = withShellBlock(shell, "/new/bin");
    expect(fixedShell.split("# >>> vibestack remote >>>")).toHaveLength(2);
    expect(fixedShell).toContain("/new/bin");
    expect(fixedShell).not.toContain("/old/bin");
    expect(fixedShell).not.toContain("/older/bin");
    expect(fixedShell).toContain("export KEEP=1");
    expect(fixedShell).toContain("export MIDDLE=1");
    expect(fixedShell).toContain("export AFTER=1");
    expect(withShellBlock(fixedShell, "/new/bin")).toBe(fixedShell);

    const agent = `${AGENT_GUIDANCE}\n# mine\n${AGENT_GUIDANCE}\n`;
    const fixedAgent = withAgentBlock(agent);
    expect(fixedAgent.split("<!-- >>> vibestack remote >>> -->")).toHaveLength(2);
    expect(fixedAgent).toContain("# mine");
    expect(withAgentBlock(fixedAgent)).toBe(fixedAgent);
  });
});
