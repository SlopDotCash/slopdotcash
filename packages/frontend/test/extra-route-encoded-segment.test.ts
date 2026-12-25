// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { describe, expect, it } from "vitest";
import { extraRouteHead, extraRouteOf } from "../src/app/extraRouteHead.ts";

describe("extra route address decoding", () => {
  it("a percent-encoded spelling of an extra route opens that route, like the main routes", () => {
    expect(extraRouteOf("/%72ecord")).toEqual({ kind: "Record" });
    expect(extraRouteOf("/sponsor-programmes/prog%5F42")).toEqual({ kind: "SponsorProgrammes", programmeId: "prog_42" });
    expect(extraRouteOf("/slopbot/card/Octo%2DOrg/repo.js/12")).toEqual({ kind: "Card", owner: "Octo-Org", repo: "repo.js", number: "12" });
  });

  it("a blog slug is decoded once, so its canonical is not double-encoded", () => {
    const route = extraRouteOf("/blog/hello%2Dworld");
    expect(route).toEqual({ kind: "Blog", target: { view: "BlogPost", slug: "hello-world" } });
    expect(route === undefined ? undefined : extraRouteHead(route).canonical).toBe("https://slop.cash/blog/hello-world");
  });

  it("an encoded slash stays inside its segment and an undecodable address names no route", () => {
    expect(extraRouteOf("/slopbot%2Fterms")).toBeUndefined();
    expect(extraRouteOf("/record%")).toBeUndefined();
    expect(extraRouteOf("/record")).toEqual({ kind: "Record" });
  });
});
