// spec/contributor/traceServer.md, "The run, its intents, reservation, objects and events are separate records"
import { describe, expect, it } from "vitest";
import { validGithubUrl, validRepository } from "../src/runs/validation.ts";

describe("contributor run validation helpers", () => {
  it("rejects dot-segment traversal in validRepository", () => {
    expect(validRepository("SlopDotCash/slopdotcash")).toBe(true);
    expect(validRepository("acme/my.repo-1_2")).toBe(true);
    expect(validRepository("../..")).toBe(false);
    expect(validRepository("./repo")).toBe(false);
    expect(validRepository("owner/..")).toBe(false);
    expect(validRepository("owner/.")).toBe(false);
  });

  it("rejects embedded userinfo and non-default ports in validGithubUrl", () => {
    expect(validGithubUrl("https://github.com/SlopDotCash/slopdotcash/pull/1")).toBe(true);
    expect(validGithubUrl("https://github.com:443/SlopDotCash/slopdotcash/pull/1")).toBe(true);
    expect(validGithubUrl("https://user:pass@github.com/SlopDotCash/slopdotcash/pull/1")).toBe(false);
    expect(validGithubUrl("https://token@github.com/SlopDotCash/slopdotcash/pull/1")).toBe(false);
    expect(validGithubUrl("https://github.com:8443/SlopDotCash/slopdotcash/pull/1")).toBe(false);
    expect(validGithubUrl("http://github.com/SlopDotCash/slopdotcash/pull/1")).toBe(false);
  });
});
