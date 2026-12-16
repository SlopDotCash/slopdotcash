import { describe, expect, it } from "vitest";
import { parseJunitXml } from "../runners.ts";

describe("parseJunitXml", () => {
  it("keeps a testcase whose attributes contain >", () => {
    const xml = '<testsuite><testcase classname="math" name="a > b" time="0.01"><failure message="expected a > b">detail</failure></testcase><testcase classname="math" name="plain" /></testsuite>';
    expect(parseJunitXml(xml)).toEqual([
      { classname: "math", name: "a > b", status: "failed", durationMs: 10, failureMessages: ["expected a > b\ndetail"] },
      { classname: "math", name: "plain", status: "passed", durationMs: 0, failureMessages: [] },
    ]);
  });
});
