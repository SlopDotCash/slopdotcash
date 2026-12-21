// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { describe, expect, it } from "vitest";
import { extraRouteOf } from "../src/app/extraRouteHead.ts";

describe("extra route address", () => {
  it("names the page behind a doubled slash", () => {
    expect(extraRouteOf("//record")).toEqual({ kind: "Record" });
    expect(extraRouteOf("/sponsor-programmes//abc-1")).toEqual({ kind: "SponsorProgrammes", programmeId: "abc-1" });
  });
  it("still reads ordinary and unknown addresses as before", () => {
    expect(extraRouteOf("/record")).toEqual({ kind: "Record" });
    expect(extraRouteOf("/no-such-page")).toBeUndefined();
  });
});
