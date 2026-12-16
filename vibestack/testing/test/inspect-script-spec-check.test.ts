import { describe, expect, it } from "vitest";
import { addMissingScripts } from "../../upgrade.ts";

describe("addMissingScripts", () => {
  it("a check script that runs inspect does not count as running spec", () => {
    const json: Record<string, any> = { scripts: { check: "inspect ." } };
    addMissingScripts(json, "typescript", false);
    expect(json.scripts["spec:check"]).toBe("spec check");
    const already: Record<string, any> = { scripts: { check: "spec check" } };
    addMissingScripts(already, "typescript", false);
    expect(already.scripts["spec:check"]).toBeUndefined();
  });
});
