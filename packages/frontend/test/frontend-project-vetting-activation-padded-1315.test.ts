// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { activationClearance, projectVetting } from "../src/screens/admin/vetting.ts";

const overview = (pad: (value: string) => string) => ({
  projects: [{ id: pad("demo"), revision: 3, clearance: { state: "cleared", repositories: [] } }],
  assessments: [{ projectId: pad("demo"), state: pad("pending"), revision: 3 }],
  exemptions: [{ projectId: pad("demo"), revokedAt: null }],
  flags: [{ projectId: pad("demo") }],
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("vetted project naming spelling", () => {
  it("gathers a padded project's vetting the same as an ordinary one", () => {
    const gathered = projectVetting(overview(padded), " demo ");
    expect(gathered?.queued).toBe(true);
    expect(gathered?.history).toHaveLength(1);
    expect(gathered?.exemptions).toHaveLength(1);
    expect(gathered?.activeExemption).toBeDefined();
    expect(gathered?.flags).toHaveLength(1);
    expect(projectVetting(overview(plain), "demo")?.queued).toBe(true);
    expect(projectVetting(overview(padded), " nope ")).toBeUndefined();
  });

  it("activates a padded project on its revision the same as an ordinary one", () => {
    expect(activationClearance(overview(padded), " demo ", 3).kind).toBe("ready");
    expect(activationClearance(overview(plain), "demo", 3).kind).toBe("ready");
    expect(activationClearance(overview(padded), " demo ", 2))
      .toEqual({ kind: "message", text: "Revision changed. Reload the page." });
    expect(activationClearance(overview(padded), " nope ", 3).kind).toBe("message");
  });
});
