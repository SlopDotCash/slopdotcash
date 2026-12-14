// spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"; spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { describe, expect, it } from "vitest";
import { extraRouteHead, extraRouteOf } from "../src/app/extraRouteHead.ts";

describe("extra route percent-encoding", () => {
  it("decodes each pathname segment before naming the route", () => {
    expect(extraRouteOf("/blog/hello%2Dworld")).toEqual({ kind: "Blog", target: { view: "BlogPost", slug: "hello-world" } });
    expect(extraRouteOf("/sponsor-programmes/prog%5F42")).toEqual({ kind: "SponsorProgrammes", programmeId: "prog_42" });
    expect(extraRouteOf("/%73easons")).toEqual({ kind: "Seasons" });
    expect(extraRouteOf("/%70rivacy")).toEqual({ kind: "Terms", name: "privacy" });
  });

  it("keeps the canonical address single-encoded", () => {
    const route = extraRouteOf("/blog/hello%2Dworld");
    expect(route === undefined ? undefined : extraRouteHead(route).canonical).toBe("https://slop.cash/blog/hello-world");
  });

  it("refuses a pathname segment that is not valid percent-encoding", () => {
    expect(extraRouteOf("/blog/%E0%A4%A")).toBeUndefined();
    expect(extraRouteOf("/sponsor-programmes/%E0%A4%A")).toBeUndefined();
  });

  it("leaves plain addresses and refused shapes unchanged", () => {
    expect(extraRouteOf("/blog/hello-world")).toEqual({ kind: "Blog", target: { view: "BlogPost", slug: "hello-world" } });
    expect(extraRouteOf("/sponsor-programmes/prog-42")).toEqual({ kind: "SponsorProgrammes", programmeId: "prog-42" });
    expect(extraRouteOf("/seasons")).toEqual({ kind: "Seasons" });
    expect(extraRouteOf("/sponsor-programmes/a/b")).toBeUndefined();
    expect(extraRouteOf("/sponsor-programmes/a%2Fb")).toBeUndefined();
    expect(extraRouteOf("/sponsors")).toBeUndefined();
  });
});
