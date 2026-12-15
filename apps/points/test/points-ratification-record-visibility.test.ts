// spec/points/scoringPolicy.md, "A valid ratification takes precedence and a later assessment cannot replace it"
import { describe, expect, it } from "vitest";
import { fencedRecord } from "../src/kernels/scoring/ratification.ts";

const record = (json: string) => "```slop-score\n" + json + "\n```";

describe("ratification record visibility", () => {
  it("counts a top-level record once", () => {
    expect(fencedRecord(record('{"a":1}'), "slop-score")).toEqual({ count: 1, text: '{"a":1}' });
    expect(fencedRecord(record('{"a":1}') + "\n" + record('{"b":2}'), "slop-score")).toEqual({ count: 2, text: '{"a":1}' });
  });

  it("does not count a record quoted inside another fence", () => {
    expect(fencedRecord("Example:\n\n````markdown\n" + record('{"a":1}') + "\n````", "slop-score")).toEqual({ count: 0, text: "" });
    expect(fencedRecord("~~~\n" + record('{"a":1}') + "\n~~~", "slop-score")).toEqual({ count: 0, text: "" });
    expect(fencedRecord(record('{"a":1}') + "\n\nQuoted:\n\n````\n" + record('{"a":1}') + "\n````", "slop-score")).toEqual({ count: 1, text: '{"a":1}' });
  });

  it("does not count a record hidden in an HTML comment", () => {
    expect(fencedRecord("<!--\n" + record('{"a":1}') + "\n-->", "slop-score")).toEqual({ count: 0, text: "" });
    expect(fencedRecord("<!-- note\n" + record('{"x":9}') + "\n-->\n" + record('{"a":1}'), "slop-score")).toEqual({ count: 1, text: '{"a":1}' });
  });

  it("keeps fence and comment state separate", () => {
    expect(fencedRecord("<!--\n```\n-->\n" + record('{"a":1}'), "slop-score")).toEqual({ count: 1, text: '{"a":1}' });
    expect(fencedRecord("```\n<!--\n```\n" + record('{"a":1}'), "slop-score")).toEqual({ count: 1, text: '{"a":1}' });
  });
});
