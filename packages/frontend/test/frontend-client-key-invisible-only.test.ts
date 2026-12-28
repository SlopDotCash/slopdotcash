// spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { describe, expect, it } from "vitest";
import { clientKey } from "../src/projections/modelIdentity.ts";

describe("client key", () => {
  it(`a client name made only of invisible characters names no client row (spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum")`, () => {
    expect(clientKey("\u0001\u0002\u007f")).toBeNull();
    expect(clientKey("\u200b\ufeff")).toBeNull();
    expect(clientKey(" \u200b ")).toBeNull();
    expect(clientKey("\u034f")).toBeNull();
    expect(clientKey("\ufe00")).toBeNull();
    expect(clientKey("\u180b")).toBeNull();
    expect(clientKey("   ")).toBeNull();
    expect(clientKey(undefined)).toBeNull();
    expect(clientKey(" Muse ")).toBe("muse");
  });
});
