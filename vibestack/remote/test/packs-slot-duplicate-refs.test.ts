import { describe, expect, it } from "vitest";
import { parseSlot } from "../packs.ts";
const ref = (sha: string, at: string) => ({ sha256: sha.repeat(64), bytes: 1, entries: 1, at });
describe("parseSlot duplicate refs", () => {
  it("keeps the newest copy of a pack once, so distinct packs keep their slots", () => {
    const packs = [ref("b", "2026-01-01T00:00:00Z"),
      ...Array.from({ length: 512 }, () => ref("a", "2026-01-02T00:00:00Z")),
      ref("a", "2026-01-03T00:00:00Z")];
    const parsed = parseSlot(Buffer.from(JSON.stringify({ v: 1, packs })));
    expect(parsed.map((p) => p.sha256[0])).toEqual(["b", "a"]);
    expect(parsed[1]?.at).toBe("2026-01-03T00:00:00Z");
  });
  it("still rejects a non-slot body", () => {
    expect(parseSlot(Buffer.from("{}"))).toEqual([]);
  });
});
