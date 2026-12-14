// spec/security/assessment.md, "Attempts are permanent, version-bound and finish once"
import { describe, expect, it } from "vitest";
import { firstObjectText } from "../src/analysis/prompts.ts";

const citation = `spec/security/assessment.md, "Attempts are permanent, version-bound and finish once"`;

describe("firstObjectText", () => {
  it(`reads the first JSON object in an analysis answer (${citation})`, () => {
    expect(firstObjectText('{"a":1}')).toBe('{"a":1}');
    expect(firstObjectText('note {"a":{"b":2}} tail {"c":3}')).toBe('{"a":{"b":2}}');
    expect(firstObjectText('{"a":"} not end"}')).toBe('{"a":"} not end"}');
    expect(firstObjectText("no object")).toBeUndefined();
    expect(firstObjectText('{"a":1')).toBeUndefined();
  });
});
