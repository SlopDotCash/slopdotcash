// spec/operations/localCommand.md, "Only a current local stage can start the command"
import { describe, expect, it } from "vitest";
import { extractGlobalFlags } from "../src/runner.ts";

const citation = `spec/operations/localCommand.md, "Only a current local stage can start the command"`;

describe("extractGlobalFlags", () => {
  it(`reads the global json and help flags in any case (${citation})`, () => {
    const byName = new Map();
    expect(extractGlobalFlags(["--json", "status"], byName)).toEqual({ json: true, help: false, rest: ["status"] });
    expect(extractGlobalFlags(["--JSON", "status"], byName)).toEqual({ json: true, help: false, rest: ["status"] });
    expect(extractGlobalFlags(["--Help"], byName)).toEqual({ json: false, help: true, rest: [] });
    expect(extractGlobalFlags(["-H"], byName)).toEqual({ json: false, help: true, rest: [] });
    expect(extractGlobalFlags(["--", "--JSON"], byName)).toEqual({ json: false, help: false, rest: ["--", "--JSON"] });
    expect(extractGlobalFlags(["--jsonx", "status"], byName)).toEqual({ json: false, help: false, rest: ["--jsonx", "status"] });
  });
});
