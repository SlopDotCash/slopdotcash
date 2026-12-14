// spec/contributor/traceServer.md, "The run, its intents, reservation, objects and events are separate records"
import { assert, describe, it } from "@effect/vitest";
import { validGithubUrl } from "../src/runs/validation.ts";

const citation = 'spec/contributor/traceServer.md, "The run, its intents, reservation, objects and events are separate records"';

describe("validGithubUrl", () => {
  it(`reads the root-dot GitHub host as the same host (${citation})`, () => {
    assert.deepStrictEqual(
      {
        plain: validGithubUrl("https://github.com/SlopDotCash/slopdotcash/pull/1"),
        rootDot: validGithubUrl("https://github.com./SlopDotCash/slopdotcash/pull/1"),
        upperHost: validGithubUrl("https://GITHUB.COM/SlopDotCash/slopdotcash/pull/1"),
        doubleDot: validGithubUrl("https://github.com../SlopDotCash/slopdotcash/pull/1"),
        lookalike: validGithubUrl("https://github.com.evil.example/SlopDotCash/slopdotcash/pull/1"),
        userinfo: validGithubUrl("https://token@github.com./SlopDotCash/slopdotcash/pull/1"),
        otherPort: validGithubUrl("https://github.com.:8443/SlopDotCash/slopdotcash/pull/1"),
      },
      { plain: true, rootDot: true, upperHost: true, doubleDot: false, lookalike: false, userinfo: false, otherPort: false },
    );
  });
});
