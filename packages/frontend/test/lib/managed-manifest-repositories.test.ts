// spec/backend/projects.md, managed manifest identity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const base = { id: "demo", slug: "demo", name: "Demo Project", headline: "A demo project", description: "A demo project description.", links: {}, reward: { kind: "monthly-pool" } };
const listed = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `demo/repo-${index}` }));

it("reads a managed manifest listing one to twenty distinct repositories", () => {
  for (const repositories of [listed(1), listed(20), [{ id: "demo/one" }, { id: "demo/two" }]])
    expect(Result.isSuccess(decode({ ...base, repositories }))).toBe(true);
});

it("refuses a managed manifest listing no, too many, or repeated repositories", () => {
  const bad = [[], listed(21), [{ id: "demo/one" }, { id: "demo/one" }], [{ id: "demo/one" }, { id: "Demo/One" }]];
  for (const repositories of bad) expect(Result.isSuccess(decode({ ...base, repositories }))).toBe(false);
});
