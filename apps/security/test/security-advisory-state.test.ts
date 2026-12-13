// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { describe, expect, it } from "vitest";
import { firstObjectText } from "../src/analysis/prompts.ts";
import { advisoryGithubLine } from "../src/client/advisoryState.ts";

describe("advisoryGithubLine", () => {
  it("maps known GitHub advisory states and closeOnGithub correctly", () => {
    expect(advisoryGithubLine({ githubState: "triage", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Open, in triage",
      closeOnGithub: true,
    });
    expect(advisoryGithubLine({ githubState: "published", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Published",
      closeOnGithub: false,
    });
  });

  it("returns null for unknown states including Object.prototype property names", () => {
    expect(advisoryGithubLine({ githubState: "toString", receiptState: "duplicate", maintainer: true })).toBeNull();
    expect(advisoryGithubLine({ githubState: "constructor", receiptState: "rejected", maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "__proto__", receiptState: null, maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "", receiptState: null, maintainer: false })).toBeNull();
  });
});

describe("firstObjectText", () => {
  it("returns the first complete object, not everything through the last closing brace", () => {
    const raw = 'note {"a":"} not end","b":{"c":1}} trailing {"d":2}';
    expect(firstObjectText(raw)).toBe('{"a":"} not end","b":{"c":1}}');
    expect(JSON.parse(firstObjectText(raw) ?? "")).toEqual({ a: "} not end", b: { c: 1 } });
    expect(firstObjectText('{"a":"x\\"y"} rest')).toBe('{"a":"x\\"y"}');
    expect(firstObjectText("no object")).toBeUndefined();
    expect(firstObjectText('{"a":1')).toBeUndefined();
  });
});
