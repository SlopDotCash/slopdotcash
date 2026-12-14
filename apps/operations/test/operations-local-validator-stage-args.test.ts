// spec/operations/localValidator.md, "Stage identity is fresh and readiness admits the correct next action"
import { describe, expect, it } from "vitest";
import { parsedStages } from "../src/local/commands.vibe";

const citation = 'spec/operations/localValidator.md, "Stage identity is fresh and readiness admits the correct next action"';
const head = ["--program", "11111111111111111111111111111111=/tmp/program.so"];
const stage = ["--stage", "--account", "22222222222222222222222222222222=/tmp/account.json", "--"];

describe("local validator stage arguments", () => {
  it(`keeps a --stage argument of the test command in that stage (${citation})`, () => {
    const parsed = parsedStages(["acceptance", ...head, ...stage, "run-tests", "--stage", "nightly"], "/tmp");
    expect(parsed?.stages).toHaveLength(1);
    expect(JSON.stringify(parsed?.stages)).toContain("--stage");
    expect(JSON.stringify(parsed?.stages)).toContain("nightly");
  });

  it(`rejects --stage where the test command belongs (${citation})`, () => {
    expect(parsedStages(["acceptance", ...head, ...stage, "--stage", "run-tests"], "/tmp")).toBeUndefined();
  });

  it(`only starts a new stage after a full header and command (${citation})`, () => {
    expect(parsedStages(["shell", ...head, "--stage", "--account", "22222222222222222222222222222222=/tmp/account.json", "--stage", ...stage.slice(1), "run-tests"], "/tmp")).toBeUndefined();
    const parsed = parsedStages(["shell", ...head, ...stage, "run-tests", ...stage, "run-more"], "/tmp");
    expect(parsed?.stages).toHaveLength(2);
    expect(parsedStages(["shell", ...head, "--stage", "--", "first", "--stage", "--", "second"], "/tmp")?.stages).toHaveLength(2);
    expect(parsedStages(["acceptance", ...head, ...stage, "run-tests", ...stage, "child"], "/tmp")?.stages).toHaveLength(1);
  });
});
