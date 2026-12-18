// spec/app/index.md, "Story: Open a page by its address"
import { describe, expect, it } from "vitest";
import { extraRouteOf } from "../src/app/extraRouteHead.ts";

describe("an extra route address with doubled slashes", () => {
  it("names the same route as the single-slash address", () => {
    expect(extraRouteOf("//deposit")).toEqual({ kind: "Deposit" });
    expect(extraRouteOf("/sponsor-programmes//abc")).toEqual({ kind: "SponsorProgrammes", programmeId: "abc" });
    expect(extraRouteOf("//blog")).toEqual(extraRouteOf("/blog"));
    expect(extraRouteOf("/deposit")).toEqual({ kind: "Deposit" });
    expect(extraRouteOf("//nope")).toBeUndefined();
  });
});
