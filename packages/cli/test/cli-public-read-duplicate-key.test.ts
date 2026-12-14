// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"
import { describe, expect, it } from "vitest";
import { parsePublicJson } from "../src/commands/publicRead.ts";

const citation = 'spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"';

describe("parsePublicJson", () => {
  it(`refuses a public JSON record naming one field twice (${citation})`, () => {
    expect(parsePublicJson('{"sequence":1}', "/record.json")).toEqual({ sequence: 1 });
    expect(parsePublicJson('{"a":{"sequence":1},"b":{"sequence":2}}', "/record.json")).toEqual({ a: { sequence: 1 }, b: { sequence: 2 } });
    expect(() => parsePublicJson('{"sequence":1,"sequence":2}', "/record.json")).toThrow("/record.json names one field twice");
    expect(() => parsePublicJson('{"sequence":1,"\\u0073equence":2}', "/record.json")).toThrow("/record.json names one field twice");
    expect(() => parsePublicJson('{"rows":[{"sequence":1,"sequence":2}]}', "/record.json")).toThrow("/record.json names one field twice");
  });
});
