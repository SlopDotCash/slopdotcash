import { describe, expect, it } from "vitest";
import { declaredIntegrationBranch } from "../src/value/evidence/policy.ts";

describe("integration-branch declaration after abruptly closed HTML comments", () => {
  it("reads the declaration after an abrupt empty comment", () => {
    expect(declaredIntegrationBranch("<!-->\nPull requests target `develop`.\n")).toBe("develop");
    expect(declaredIntegrationBranch("<!--->\nPull requests target `develop`.\n")).toBe("develop");
  });

  it("reads the declaration after an incorrectly closed comment", () => {
    expect(declaredIntegrationBranch("<!-- note --!>\nPull requests target `develop`.\n")).toBe("develop");
  });

  it("still ignores a declaration inside a real comment", () => {
    expect(declaredIntegrationBranch("<!--\nPull requests target `develop`.\n-->\n")).toBeNull();
    expect(declaredIntegrationBranch("<!-- note -->\nPull requests target `develop`.\n")).toBe("develop");
  });
});
