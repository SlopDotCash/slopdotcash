import { describe, expect, it } from "vitest";
import { syncDoc } from "../generate.ts";
import { parseTokens } from "../tokens.ts";

// A minimal valid token set is long; syncDoc only reads the tables it prints,
// so the shape is cast from the fields it touches.
const tokens = parseTokens({
  color: {
    light: Object.fromEntries(
      ["background","foreground","card","card-foreground","popover","popover-foreground","primary","primary-foreground","secondary","secondary-foreground","muted","muted-foreground","accent","accent-foreground","destructive","destructive-foreground","border","input","ring","ok","warn","info"]
        .map((name) => [name, "oklch(0.5 0 0)"]),
    ),
    dark: Object.fromEntries(
      ["background","foreground","card","card-foreground","popover","popover-foreground","primary","primary-foreground","secondary","secondary-foreground","muted","muted-foreground","accent","accent-foreground","destructive","destructive-foreground","border","input","ring","ok","warn","info"]
        .map((name) => [name, "oklch(0.5 0 0)"]),
    ),
  },
  radius: "0.5rem",
  font: { sans: "Inter", mono: "Mono" },
});

describe("syncDoc", () => {
  it("closes the table at the end marker after the start marker, not one quoted before it", () => {
    const doc = "Quote <!-- tokens:end --> in prose.\n<!-- tokens:start -->\nold\n<!-- tokens:end -->\nafter\n";
    const synced = syncDoc(doc, tokens);
    expect(synced.startsWith("Quote <!-- tokens:end --> in prose.\n<!-- tokens:start -->\n")).toBe(true);
    expect(synced.endsWith("<!-- tokens:end -->\nafter\n")).toBe(true);
    expect(synced).not.toContain("\nold\n");
  });

  it("still refuses a document with no marker pair", () => {
    expect(() => syncDoc("no markers", tokens)).toThrow();
  });
});
