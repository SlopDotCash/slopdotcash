// spec/frontend/navigation.md, "The browser remembers its requested page independently of authentication"
import { describe, expect, it, vi } from "vitest";
import { writeQuery } from "../src/screens/points/query.ts";

describe("points query recording spelling", () => {
  it("writes a padded query the same as an ordinary one", () => {
    const replaceState = vi.fn();
    vi.stubGlobal("location", { href: "https://slop.cash/points?%20page%20=1&keep=2" });
    vi.stubGlobal("history", { state: null, replaceState });
    try {
      writeQuery({ " page ": " 3 " }, false);
      expect(String(replaceState.mock.calls[0]?.[2])).toBe("https://slop.cash/points?keep=2&page=3");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("still clears a key recorded blank", () => {
    const replaceState = vi.fn();
    vi.stubGlobal("location", { href: "https://slop.cash/points?page=1&keep=2" });
    vi.stubGlobal("history", { state: null, replaceState });
    try {
      writeQuery({ page: "  " }, false);
      expect(String(replaceState.mock.calls[0]?.[2])).toBe("https://slop.cash/points?keep=2");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
