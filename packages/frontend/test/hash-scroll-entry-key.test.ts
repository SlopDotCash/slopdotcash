// spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
import { describe, expect, it, vi } from "vitest";
import { entryKeyOf } from "../src/platform/hashScroll.ts";

describe("hash scroll entry key", () => {
  it(`still names an entry where crypto.randomUUID is absent, as on a plain-http LAN preview (spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over")`, () => {
    vi.stubGlobal("crypto", {});
    try {
      const first = entryKeyOf();
      expect(first).not.toBe("");
      expect(entryKeyOf()).not.toBe(first);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
