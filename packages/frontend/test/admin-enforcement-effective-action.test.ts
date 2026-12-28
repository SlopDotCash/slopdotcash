// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"
import { describe, expect, it } from "vitest";
import { effectiveAction } from "../src/screens/admin/enforcement.ts";

describe("admin enforcement effective action", () => {
  it("keeps a chosen action that is still available", () => {
    expect(effectiveAction(["quarantine", "ban"], "ban")).toBe("ban");
  });

  it("falls to an available action after the recorded decision removes the chosen one", () => {
    expect(effectiveAction(["ban", "request_reinstatement"], "quarantine")).toBe("ban");
    expect(effectiveAction(["request_reinstatement"], "ban")).toBe("request_reinstatement");
  });

  it("previews nothing when no action is available", () => {
    expect(effectiveAction([], "quarantine")).toBeNull();
  });
});
