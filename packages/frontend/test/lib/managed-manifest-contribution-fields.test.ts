// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", links: {}, repositories: [], reward: { kind: "monthly-pool" } };
const good = { approvedScope: "Fix bugs", contributionGuide: "", supportedTasks: "", requiredTests: "", reviewExpectations: "", securityContact: "", closurePolicy: "", maintainerNotes: "" };

it("reads a managed manifest whose contribution names exactly the published fields", () => {
  expect(Result.isSuccess(decode({ ...base, contribution: good }))).toBe(true);
});

it("refuses a managed manifest whose contribution fields are not the published set", () => {
  const { maintainerNotes: _dropped, ...missing } = good;
  for (const contribution of [{}, { approvedScope: "Fix bugs" }, missing, { ...good, extra: "x" }, { ...good, approvedScope: "Fix" }])
    expect(Result.isSuccess(decode({ ...base, contribution }))).toBe(false);
});
