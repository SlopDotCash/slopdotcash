// spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { describe, expect, it } from "vitest";
import { clientKey } from "../src/projections/modelIdentity.ts";
describe("client recorded with doubled inner spaces", () => {
  it("still keys as the same client", () => {
    expect(clientKey("Muse  Code")).toBe("Muse");
    expect(clientKey("Muse\tCode")).toBe("Muse");
    expect(clientKey("  Muse \n Code  ")).toBe("Muse");
    expect(clientKey("Muse   Code")).toBe(clientKey("Muse"));
  });
  it("reads an ordinary name as before and still keys a blank to nothing", () => {
    expect(clientKey("Muse")).toBe("Muse");
    expect(clientKey("cursor")).toBe("cursor");
    expect(clientKey("   ")).toBeNull();
    expect(clientKey("")).toBeNull();
    expect(clientKey(null)).toBeNull();
    expect(clientKey(undefined)).toBeNull();
  });
});
