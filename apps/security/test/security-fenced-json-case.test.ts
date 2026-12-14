// spec/security/assessment.md, "Attempts are permanent, version-bound and finish once"
import { describe, expect, it } from "vitest";
import { fencedText, jsonValue } from "../src/analysis/prompts.ts";

describe("security fenced reply text", () => {
  it("a JSON fence labelled in another case still unwraps", () => {
    expect(jsonValue(fencedText("```JSON\n{\"ok\":true}\n```"))).toEqual({ ok: true });
    expect(jsonValue(fencedText("```Json\n{\"ok\":true}\n```"))).toEqual({ ok: true });
    expect(jsonValue(fencedText("```json\n{\"ok\":true}\n```"))).toEqual({ ok: true });
    expect(fencedText("plain text")).toBe("plain text");
  });
});
