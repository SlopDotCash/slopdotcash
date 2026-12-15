import { describe, expect, it } from "vitest";
import { syncDoc } from "../generate.ts";

const tokens = {
  color: { light: { primary: "oklch(0.5 0.1 10)" }, dark: {} },
  motion: { duration: {}, ease: {} },
} as never;

describe("syncDoc", () => {
  it("syncs when the prose mentions the end marker before the table", () => {
    const doc = "<!-- tokens:end --> is the end marker\n<!-- tokens:start -->\nold\n<!-- tokens:end -->\n";
    const synced = syncDoc(doc, tokens);
    expect(synced).toContain("is the end marker");
    expect(synced).toContain("`primary`");
    expect(synced).not.toContain("\nold\n");
  });
  it("still refuses a doc with no table", () => {
    expect(() => syncDoc("no markers", tokens)).toThrow();
  });
});
