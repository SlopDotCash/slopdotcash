import { describe, expect, it } from "vitest";
import { afterApproval } from "../src/screens/security/settings/editor.ts";

const project = (fundingPolicy: string | undefined) => ({ existing: { terms: { fundingPolicy } } }) as never;

describe("security terms recorded with underscores", () => {
  it("still funds after approval", () => {
    expect(afterApproval(project("after_approval"))).toBe(true);
    expect(afterApproval(project("After Approval"))).toBe(true);
    expect(afterApproval(project("after-approval"))).toBe(true);
  });
  it("still reads an upfront or absent policy as before", () => {
    expect(afterApproval(project("upfront"))).toBe(false);
    expect(afterApproval(project(undefined))).toBe(false);
    expect(afterApproval({ existing: undefined } as never)).toBe(true);
  });
});
