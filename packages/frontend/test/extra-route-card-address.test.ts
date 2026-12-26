// spec/slopbot/cardPages.md, "Save a card, see what it paid, and run the gate from the site"
import { describe, expect, it } from "vitest";
import { extraRouteOf } from "../src/app/extraRouteHead.ts";

describe("slopbot card address", () => {
  it("names a card only for a GitHub owner and repository", () => {
    expect(extraRouteOf("/slopbot/card/acme/tool/1")).toEqual({ kind: "Card", owner: "acme", repo: "tool", number: "1" });
    expect(extraRouteOf("/slopbot/deposit/acme-org/my.tool_repo/42")).toEqual({ kind: "CardDeposit", owner: "acme-org", repo: "my.tool_repo", number: "42" });
    for (const path of ["/slopbot/card/../../123", "/slopbot/card/././1", "/slopbot/deposit/-foo/bar/1", "/slopbot/card/foo-/bar/1", "/slopbot/card/foo--bar/baz/1", "/slopbot/card/foo_bar/baz/1"]) {
      expect(extraRouteOf(path)).toBeUndefined();
    }
  });
});
