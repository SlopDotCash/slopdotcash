import { describe, expect, it } from "vitest";
import { parseJunitXml } from "../runners.ts";

describe("parseJunitXml", () => {
  it("keeps a raw > inside a quoted attribute, CDATA literal, and bad entities non-fatal", () => {
    const cases = parseJunitXml(
      '<testsuite><testcase classname="C" name="a > b"><failure>boom</failure></testcase>' +
      '<testcase classname="C" name="t"><failure><![CDATA[expected &lt;tag&gt;]]></failure></testcase>' +
      '<testcase classname="C" name="bad &#x110000; &#xD800; ok"/></testsuite>',
    );
    expect(cases.map((entry) => entry.name)).toEqual(["a > b", "t", "bad \uFFFD \uFFFD ok"]);
    expect(cases[1]?.failureMessages).toEqual(["expected &lt;tag&gt;"]);
  });
});
