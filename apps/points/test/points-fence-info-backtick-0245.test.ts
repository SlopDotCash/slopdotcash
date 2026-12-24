import { describe, expect, test } from "vitest";
import { fenceOf, hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("fence info strings containing a backtick", () => {
  test("a backtick fence whose info string contains a backtick is not a fence", () => {
    expect(fenceOf("```ts`x").marker).toBe(0);
    expect(hasClaimLine("```ts`x\nCLAIMING: item one\n", false)).toBe(true);
  });

  test("ordinary backtick fences and tilde fences still hide their body", () => {
    expect(fenceOf("```ts").marker).toBe(96);
    expect(hasClaimLine("```ts\nCLAIMING: item one\n```\n", false)).toBe(false);
    expect(fenceOf("~~~ts`x").marker).toBe(126);
    expect(hasClaimLine("~~~ts`x\nCLAIMING: item one\n~~~\n", false)).toBe(false);
  });
});
