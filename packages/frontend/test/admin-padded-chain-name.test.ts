// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { chainOf, networkName } from "../src/screens/admin/projects.ts";

describe("a padded recorded chain still names its chain", () => {
  it("trims the recorded chain before the lookup", () => {
    expect(chainOf("solana")).toBe("solana");
    expect(chainOf(" solana ")).toBe("solana");
    expect(chainOf("\tbase\n")).toBe("base");
    expect(networkName(" solana ")).toBe("Solana");
    expect(networkName("\trobinhood\n")).toBe("Robinhood Chain");
  });

  it("still refuses names that are not chains", () => {
    expect(chainOf(" not-a-chain ")).toBeUndefined();
    expect(chainOf("__proto__")).toBeUndefined();
    expect(chainOf("")).toBeUndefined();
    expect(networkName(" not-a-chain ")).toBe("not-a-chain");
  });
});
