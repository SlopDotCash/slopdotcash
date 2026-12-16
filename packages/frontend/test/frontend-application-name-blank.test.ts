// spec/backend/projects.md, "An applicant cancels a pending application or update without GitHub access"
import { describe, expect, it } from "vitest";
import { applicationName } from "../src/screens/setup/status/PendingApplications.tsx";
describe("application name blank", () => {
  it("a blank manifest name falls back to the repository", () => {
    expect(applicationName({ id: "app-1", manifest: { name: "  " }, repository: "owner/repo" })).toBe("owner/repo");
    expect(applicationName({ id: "app-1", manifest: { name: "" }, repository: "  " })).toBe("app-1");
  });
  it("a named application still reads by its name", () => {
    expect(applicationName({ id: "app-1", manifest: { name: "Project" }, repository: "owner/repo" })).toBe("Project");
  });
});
