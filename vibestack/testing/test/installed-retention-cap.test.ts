import { describe, expect, it } from "vitest";
import { retainSaidEntries } from "../../installed.ts";

const entry = (at: number) => ({ files: [], stamp: "s", value: "v", at });

describe("retainSaidEntries", () => {
  it("caps touched entries newest-first", () => {
    const entries = Array.from({ length: 600 }, (_, i) => [`k${i}`, entry(i)] as [string, ReturnType<typeof entry>]);
    const retained = retainSaidEntries(entries as never, new Set(entries.map(([k]) => k)));
    expect(retained).toHaveLength(512);
    expect(retained[0][0]).toBe("k599");
    expect(retained.at(-1)?.[0]).toBe("k88");
  });
  it("fills remaining room with untouched entries", () => {
    const entries = [["old", entry(1)], ["touched", entry(2)], ["newer", entry(3)]] as never;
    expect(retainSaidEntries(entries, new Set(["touched"]), 2).map(([k]) => k)).toEqual(["touched", "newer"]);
  });
});
