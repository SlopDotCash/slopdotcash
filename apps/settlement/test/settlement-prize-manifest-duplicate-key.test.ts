// spec/settlement/prizePots.md, "Story: Sponsor picks name their source"
import { describe, expect, it } from "vitest";
import { listedRepositoryIn, repeatedJsonKey } from "../src/prizes/record.ts";

const citation = `spec/settlement/prizePots.md, "Story: Sponsor picks name their source"`;

describe("listedRepositoryIn", () => {
  it(`refuses a prize manifest naming one field twice (${citation})`, () => {
    const manifest = '{"repositories":[{"id":"acme/widgets","githubId":7}]}';
    const repeated = '{"repositories":[{"id":"acme/widgets","githubId":7,"githubId":8}]}';
    const escaped = '{"repositories":[{"id":"acme/widgets","githubId":7,"\\u0067ithubId":8}]}';
    expect([manifest, repeated, escaped].map((text) => listedRepositoryIn(text, "acme/widgets"))).toEqual([{ fullName: "acme/widgets", githubId: "7" }, undefined, undefined]);
    expect(['{"a":"\\"a\\":1"}', '[{"a":1},{"a":2}]'].map((text) => repeatedJsonKey(text))).toEqual([false, false]);
  });
});
