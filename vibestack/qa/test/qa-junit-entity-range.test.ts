import { describe, expect, it } from "vitest";
import { parseJunitXml } from "../runners.ts";

describe("parseJunitXml entities", () => {
  it("does not throw or double-decode on an out-of-range or escaped entity", () => {
    const xml = `<testsuite><testcase classname="C" name="a &#x110000; b &#38;lt; c"><failure message="x &amp; y"/></testcase></testsuite>`;
    const [c] = parseJunitXml(xml);
    expect(c!.name).toBe("a \uFFFD b &lt; c");
    expect(c!.failureMessages).toEqual(["x & y"]);
  });
});
