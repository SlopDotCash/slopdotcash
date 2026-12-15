// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", repositories: [], reward: { kind: "monthly-pool" } };
const good = { repository: "https://github.com/demo/demo", issues: "https://github.com/demo/demo/issues" };

it("reads a managed manifest whose links name its repository and issues", () => {
  for (const links of [good, { ...good, website: "https://demo.example" }])
    expect(Result.isSuccess(decode({ ...base, links }))).toBe(true);
});

it("refuses a managed manifest whose links omit its repository or issues", () => {
  const bad = [{}, { repository: good.repository }, { issues: good.issues }, { website: "https://demo.example" },
    { Repository: good.repository, issues: good.issues }, { repository: good.repository, Issues: good.issues }];
  for (const links of bad) expect(Result.isSuccess(decode({ ...base, links }))).toBe(false);
});
