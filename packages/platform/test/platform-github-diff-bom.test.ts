// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { changes, lineDiff } from "../src/testing/github/diff.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("lineDiff byte order mark", () => {
  it("counts a BOM-only change as a changed first line", () => {
    const diff = lineDiff(bytes("a\n"), bytes("\uFEFFa\n"));
    expect(diff?.additions).toBe(1);
    expect(diff?.deletions).toBe(1);
    expect(diff?.patch).toContain("\uFEFFa");
  });

  it("reports a BOM-only file change with its patch, not zero changes", () => {
    const [entry] = changes(new Map([["f.txt", bytes("a\n")]]), new Map([["f.txt", bytes("\uFEFFa\n")]]));
    expect(entry?.status).toBe("modified");
    expect(entry?.changes).toBe(2);
    expect(entry?.patch).toContain("\uFEFFa");
  });

  it("still reports identical BOM files as unchanged", () => {
    expect(lineDiff(bytes("\uFEFFa\n"), bytes("\uFEFFa\n"))).toEqual({ additions: 0, deletions: 0, patch: "" });
  });
});
