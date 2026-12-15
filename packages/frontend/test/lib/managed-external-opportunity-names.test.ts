import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedManifest } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedManifest);
const manifest = (name: string, advertisedAmountDisplay: string) => ({
  id: "project-1", slug: "project", name: "Project", headline: "A headline",
  description: "A description", links: {}, repositories: [],
  reward: { kind: "external-prize", externalOpportunity: { name, advertisedAmountDisplay, url: "https://example.com/prize" } },
});
const bad = ["", " ", " named", "named "];

it("reads a managed external opportunity naming its name and advertised amount", () => {
  expect(Result.isSuccess(decode(manifest("Prize", "$1,000")))).toBe(true);
});
it("refuses a managed external opportunity naming no name or advertised amount, or a padded one", () => {
  for (const value of bad) {
    expect(Result.isSuccess(decode(manifest(value, "$1,000")))).toBe(false);
    expect(Result.isSuccess(decode(manifest("Prize", value)))).toBe(false);
  }
});
