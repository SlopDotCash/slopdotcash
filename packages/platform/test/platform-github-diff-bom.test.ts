import { describe, expect, it } from "vitest";
import { lineDiff } from "../src/testing/github/diff.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("GitHub fake line diff", () => {
  it('counts a leading BOM as a changed first line (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', () => {
    const diff = lineDiff(bytes("a\n"), bytes("\uFEFFa\n"));
    expect(diff?.additions).toBe(1);
    expect(diff?.deletions).toBe(1);
    expect(diff?.patch).toContain("+\uFEFFa");
  });
});
