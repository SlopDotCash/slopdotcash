import { describe, expect, it } from "vitest";
import { classOf, financialField, presentationField } from "../src/projects/owner/classify.ts";

describe("revision field spelling reading", () => {
  it("reads a padded or capitalised field as that field", () => {
    expect(presentationField("name")).toBe(true);
    expect(presentationField(" Name ")).toBe(true);
    expect(financialField("rewardAsset")).toBe(true);
    expect(financialField(" RewardAsset ")).toBe(true);
    expect(financialField("SECURITYBOUNTY")).toBe(true);
    expect(classOf(" Repositories ", true)).toBe("executable");
    expect(classOf("repositories", false)).toBe("restricted");
    expect(classOf(" Contribution ", false)).toBe("executable");
    expect(classOf(" Description ", false)).toBe("presentation");
    expect(classOf(" Escrow ", false)).toBe("financial");
    expect(classOf("authority", false)).toBe("restricted");
  });
});
