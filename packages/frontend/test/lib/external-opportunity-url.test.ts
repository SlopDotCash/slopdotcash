// spec/backend/projects.md, external prize opportunity
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { ManagedExternalOpportunity } from "../../src/screens/setup/update/manifest.schema.ts";

const decode = Schema.decodeUnknownResult(ManagedExternalOpportunity);
const withUrl = (url: string) => ({ name: "Prize", advertisedAmountDisplay: "$1,000", url });

it("reads an external opportunity whose url is an https url within bounds", () => {
  for (const url of ["https://example.org/", "https://prize.example.org/rules?round=1", "https://example.org/" + "a".repeat(480)]) expect(Result.isSuccess(decode(withUrl(url)))).toBe(true);
});

it("refuses an external opportunity whose url is no https url within bounds", () => {
  for (const url of ["", "example.org/rules", "http://example.org/rules", "https://", "https://user@example.org/rules", "https://example.org/rules#top", "https://example.org/a b", "https://example.org/" + "a".repeat(481)]) expect(Result.isSuccess(decode(withUrl(url)))).toBe(false);
});
