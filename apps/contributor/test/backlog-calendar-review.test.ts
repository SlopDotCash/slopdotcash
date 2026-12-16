// spec/contributor/publication.md, "Discovery leaves out a monthly pool its vaults do not fund this month, a project paused at its intake cap or out of rotation, and a failed count or funding read leaves out nothing"
import { expect, test } from "vitest";
import { intakeListingFor } from "../src/publication/listing.vibe";

test("an impossible observation does not pause agent discovery, and an impossible merge does not clear dormancy", () => {
  const now = Date.parse("2027-03-02T12:00:00.000Z");
  const manifest = { reward: { kind: "monthly-pool", monthlyCapMinor: "1" } };
  const project = { projectId: "pool", active: true, revision: 1, manifest: JSON.stringify(manifest), manifestSha256: "", updatedAt: "2027-03-02T00:00:00.000Z" };
  const intake = (observedAt: string, waitingOutside = 60, lastMergedAt: string | null = null) => new Map([[project.projectId, [{ observedAt, openOutside: 60, waitingOutside, lastMergedAt }]]]);
  expect(intakeListingFor(intake(project.updatedAt), project, manifest, now)).toBe("IntakePaused");
  expect(intakeListingFor(intake("2027-02-30T00:00:00.000Z"), project, manifest, now)).toBe("IntakeOpen");
  expect(intakeListingFor(intake(project.updatedAt, 3, "2027-02-30T00:00:00Z"), project, manifest, now)).toBe("IntakePaused");
});
