import { describe, expect, it } from "vitest";
import { extraRouteOf } from "../src/app/extraRouteHead.ts";

describe("an extra route address written with underscores", () => {
  it("still names its page", () => {
    expect(extraRouteOf("/sponsored_pools")).toEqual({ kind: "Terms", name: "sponsored-pools" });
    expect(extraRouteOf("/secure_your_repo")).toEqual({ kind: "Terms", name: "secure-your-repo" });
    expect(extraRouteOf("/october_allocation")).toEqual({ kind: "Terms", name: "october-allocation" });
    expect(extraRouteOf("/earnings_board")).toEqual({ kind: "EarningsBoard" });
    expect(extraRouteOf("/proving_ground")).toEqual({ kind: "ProvingGround" });
    expect(extraRouteOf("/sponsor_programmes")).toEqual({ kind: "SponsorProgrammes" });
    expect(extraRouteOf("/sponsored-pools")).toEqual({ kind: "Terms", name: "sponsored-pools" });
  });
  it("keeps underscores inside an id and still refuses unknown addresses", () => {
    expect(extraRouteOf("/sponsor_programmes/Ab_C-1")).toEqual({ kind: "SponsorProgrammes", programmeId: "Ab_C-1" });
    expect(extraRouteOf("/no_such_page")).toBeUndefined();
    expect(extraRouteOf("/record")).toEqual({ kind: "Record" });
  });
});
