// spec/backend/projects.md, "An external prize opens through self-service with its rules, its event window and its founder's pledge, before the event starts"
import { describe, expect, it } from "vitest";
import { safeProposalHttpsUrl } from "../src/flows/projects/proposal.ts";

describe("a proposal https address", () => {
  it("refuses a host only the proposer can reach", () => {
    for (const value of ["https://localhost/rules", "https://foo.localhost/rules", "https://foo.localhost./rules", "https://foo.local/rules", "https://foo.local./rules", "https://127.0.0.1/rules", "https://192.168.1.1/rules", "https://10.0.0.5/rules", "https://[::1]/rules", "https://example/rules"]) {
      expect(safeProposalHttpsUrl(value)).toBe(false);
    }
  });

  it("still accepts a public https address", () => {
    expect(safeProposalHttpsUrl("https://example.org/rules")).toBe(true);
    expect(safeProposalHttpsUrl("https://github.com/slop/tool/blob/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/TERMS.md")).toBe(true);
  });
});
