// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { describe, expect, it } from "vitest";
import { extraRouteOf } from "../src/app/extraRouteHead.ts";

describe("card route owner", () => {
  it("a card or deposit address whose owner is not a GitHub login names no card page", () => {
    expect(extraRouteOf("/slopbot/card/Octo-Org/repo.js/12")).toEqual({ kind: "Card", owner: "Octo-Org", repo: "repo.js", number: "12" });
    expect(extraRouteOf("/slopbot/deposit/octo-org/repo_name.js/12")).toEqual({ kind: "CardDeposit", owner: "octo-org", repo: "repo_name.js", number: "12" });
    expect(extraRouteOf("/slopbot/card/octo_org/repo/12")).toBeUndefined();
    expect(extraRouteOf("/slopbot/card/octo.org/repo/12")).toBeUndefined();
    expect(extraRouteOf(`/slopbot/card/${"a".repeat(40)}/repo/12`)).toBeUndefined();
    expect(extraRouteOf("/slopbot/deposit/octo_org/repo/12")).toBeUndefined();
  });
});
