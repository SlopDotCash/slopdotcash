// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { describe, expect, it } from "vitest";
import { extraRouteOf } from "../src/app/extraRouteHead.ts";

describe("extra route address case", () => {
  it("names the page behind a capitalised address", () => {
    expect(extraRouteOf("/Record")).toEqual({ kind: "Record" });
    expect(extraRouteOf("/PRIVACY")).toEqual({ kind: "Terms", name: "privacy" });
    expect(extraRouteOf("/Sponsor-Programmes/AbC-1")).toEqual({ kind: "SponsorProgrammes", programmeId: "AbC-1" });
  });

  it("still reads ordinary and unknown addresses as before", () => {
    expect(extraRouteOf("/record")).toEqual({ kind: "Record" });
    expect(extraRouteOf("/no-such-page")).toBeUndefined();
  });
});
