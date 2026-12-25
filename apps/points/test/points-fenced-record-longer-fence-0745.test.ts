// spec/points/scoringPolicy.md, "A valid ratification takes precedence and a later assessment cannot replace it"
import { describe, expect, it } from "vitest";
import { fencedRecord } from "../src/kernels/scoring/ratification.ts";

describe("fenced record fence length", () => {
  it("reads a record opened and closed with four backticks", () => {
    const body = ["````slop-review", "{\"tier\":\"small\"}", "````"].join("\n");
    expect(fencedRecord(body, "slop-review")).toEqual({ count: 1, text: "{\"tier\":\"small\"}" });
  });

  it("reads a three-backtick record closed by a longer fence", () => {
    const body = ["```slop-review", "{\"tier\":\"small\"}", "`````"].join("\n");
    expect(fencedRecord(body, "slop-review")).toEqual({ count: 1, text: "{\"tier\":\"small\"}" });
  });

  it("does not close a four-backtick record with three backticks", () => {
    const body = ["````slop-review", "{\"tier\":\"small\"}", "```"].join("\n");
    expect(fencedRecord(body, "slop-review")).toEqual({ count: 0, text: "" });
  });

  it("keeps the plain three-backtick record unchanged", () => {
    const body = ["```slop-review", "{\"tier\":\"small\"}", "```"].join("\n");
    expect(fencedRecord(body, "slop-review")).toEqual({ count: 1, text: "{\"tier\":\"small\"}" });
  });
});
