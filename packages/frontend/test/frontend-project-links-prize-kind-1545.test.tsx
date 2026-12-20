// spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"
import { describe, expect, it } from "vitest";
import { deploymentsOf, safeWebsite } from "../src/screens/projects/ProjectLinks.tsx";

describe("project link deployments", () => {
  it("excludes a prize deployment in another case and trims the rest", () => {
    expect(
      deploymentsOf([
        { network: "base", asset: "0xabc", kind: " Prize " },
        { network: " solana ", asset: " ", kind: "monthly" },
        { network: "base", asset: " 0xdef ", kind: "monthly" },
      ]),
    ).toEqual([{ network: "solana" }, { network: "base", asset: "0xdef" }]);
  });

  it("keeps a padded https website and drops a non-https one", () => {
    expect(safeWebsite(" https://example.com ")).toBe("https://example.com");
    expect(safeWebsite("http://example.com")).toBe("");
    expect(safeWebsite("   ")).toBe("");
    expect(safeWebsite(null)).toBe("");
  });
});
