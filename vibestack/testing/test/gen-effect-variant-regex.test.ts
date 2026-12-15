import { describe, expect, it } from "vitest";
import { schemaLines } from "../../gen/effect-ts.ts";

describe("schemaLines", () => {
  it("spells a dotted literal variant as itself, not as a pattern", () => {
    const { lines } = schemaLines("counts", [
      { name: "Status", shape: { kind: "literals", values: ["a.b", "c+d"] } },
      { name: "Counts", shape: { kind: "alias", type: "Record<Status, number>" } },
    ], new Map());
    const text = lines.join("\n");
    expect(text).toContain(String.raw`/^(?:a\.b|c\+d)$/`);
    expect(text).not.toContain("/^(?:a.b|c+d)$/");
  });
});
