// spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"
import { expect, test } from "vitest";
import { intakeListingFor } from "../src/publication/listing.vibe";

test("an intake count observed on an impossible day pauses nothing in discovery", () => {
  const now = Date.parse("2027-03-02T12:00:00.000Z");
  const manifest = { reward: { kind: "monthly-pool", monthlyCapMinor: "1" }, slopbot: { intakeCap: 5 } };
  const project = { projectId: "pool", active: true, revision: 1, manifest: JSON.stringify(manifest), manifestSha256: "", updatedAt: "2027-03-02T00:00:00.000Z" };
  const intake = (observedAt: string) => new Map([[project.projectId, [{ observedAt, openOutside: 5, waitingOutside: 0, lastMergedAt: null }]]]);
  expect(intakeListingFor(intake(project.updatedAt), project, manifest, now)).toBe("IntakePaused");
  expect(intakeListingFor(intake("2027-02-30T00:00:00.000Z"), project, manifest, now)).toBe("IntakeOpen");
});
