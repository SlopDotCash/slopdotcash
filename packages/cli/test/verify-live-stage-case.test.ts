import { describe, expect, it } from "vitest";
import { defaultOriginsForStage } from "../src/commands/verifyLive.ts";

describe("defaultOriginsForStage", () => {
  it("reads the stage name in any letter case", () => {
    expect(defaultOriginsForStage("production")).toEqual({ siteUrl: "https://slop.cash", identityUrl: "https://identity.slop.cash" });
    expect(defaultOriginsForStage("Production")).toEqual({ siteUrl: "https://slop.cash", identityUrl: "https://identity.slop.cash" });
    expect(defaultOriginsForStage(" PROD ")).toEqual({ siteUrl: "https://slop.cash", identityUrl: "https://identity.slop.cash" });
    expect(defaultOriginsForStage("Staging")).toEqual({ siteUrl: "https://staging.slop.cash", identityUrl: "https://identity-staging.slop.cash" });
    expect(defaultOriginsForStage("preview")).toEqual({});
  });
});
