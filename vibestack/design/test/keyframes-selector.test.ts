import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseTokens } from "../tokens.ts";

const tokens = JSON.parse(readFileSync(resolve(import.meta.dirname, "../../../packages/design-system/tokens.json"), "utf8"));
const withKeyframes = (blink: string) => () => parseTokens({ ...tokens, keyframes: { blink } });

describe("keyframes tokens", () => {
  it("accepts keyframe stops", () => {
    expect(withKeyframes("50%{opacity:0}")).not.toThrow();
    expect(withKeyframes("0% { opacity: 0; }\n100% { opacity: 1; }")).not.toThrow();
    expect(withKeyframes("from{opacity:0} 50%, 75.5%{opacity:.5} to{opacity:1}")).not.toThrow();
  });

  it("refuses a selector that is not a keyframe stop", () => {
    for (const bad of ["evil{color:red}", "150%{opacity:0}", "50{opacity:0}", "100.1%{opacity:0}"]) {
      expect(withKeyframes(bad)).toThrow(/expected keyframe stops/);
    }
  });
});
