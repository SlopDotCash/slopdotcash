// spec/settlement/vaultSnapshots.md, "A failed refresh keeps the last totals marked stale"
import { describe, expect, it, vi } from "vitest";
import { pageHidden } from "../src/screens/funding/vault/pageVisibility.ts";

describe("page visibility recording spelling", () => {
  it("reads a padded visibility the same as an ordinary one", () => {
    vi.stubGlobal("document", { visibilityState: " Hidden ", hidden: false });
    try {
      expect(pageHidden()).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
    vi.stubGlobal("document", { visibilityState: " Visible ", hidden: true });
    try {
      expect(pageHidden()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("still falls back to the hidden flag for a blank visibility", () => {
    vi.stubGlobal("document", { visibilityState: "  ", hidden: true });
    try {
      expect(pageHidden()).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
