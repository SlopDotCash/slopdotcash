import { describe, expect, it } from "vitest";
import { parseFoundryTestJson } from "../runners.ts";

describe("parseFoundryTestJson", () => {
  it("reads the JSON report when log lines follow it", () => {
    const report = JSON.stringify({
      "test/Foo.t.sol:FooTest": {
        duration: "1ms",
        test_results: { "testBar()": { status: "Success" } },
      },
    });
    const out = parseFoundryTestJson(`${report}\nDone.`);
    expect([...out.keys()]).toEqual(["test/Foo.t.sol"]);
    expect(parseFoundryTestJson(report).size).toBe(1);
    expect(parseFoundryTestJson("no json here").size).toBe(0);
  });
});
