import { describe, expect, it } from "vitest";
import { parseAderynJson } from "../solidity.ts";

describe("parseAderynJson", () => {
  it("does not pass an invalid report", () => {
    const result = parseAderynJson("not json");
    expect(result.ok).toBe(false);
    expect(result.findings).toHaveLength(1);
  });
  it("still passes a valid empty report and reports findings", () => {
    expect(parseAderynJson('{"high_issues":{"issues":[]}}')).toMatchObject({ ok: true, findings: [] });
    expect(parseAderynJson('{"high_issues":{"issues":[{"title":"Bad","detector_name":"x"}]}}').ok).toBe(false);
  });
});
