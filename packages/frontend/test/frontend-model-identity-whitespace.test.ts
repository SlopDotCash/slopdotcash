// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { clientKey, exactModelKey, modelIdentityKey } from "../src/projections/modelIdentity.ts";

describe("model and client identity keys", () => {
  it("a self-reported identity differing only in inner whitespace is one row", () => {
    expect(modelIdentityKey("Meta", "Muse  Spark\t1.3")).toEqual(modelIdentityKey("Meta", "Muse Spark 1.3"));
    expect(exactModelKey("meta/muse  spark 1.3")).toBe("meta/muse spark 1.3");
    expect(clientKey("Muse  Code")).toBe("muse code");
    expect(clientKey("Muse\tCode")).toBe(clientKey("Muse Code"));
    expect(clientKey("   ")).toBeNull();
  });
});
