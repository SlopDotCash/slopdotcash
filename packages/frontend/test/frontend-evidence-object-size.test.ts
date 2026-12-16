// spec/security/evidence.md, "Successful admission stays permanent and ordinary evidence waits ninety days"
import { describe, expect, it } from "vitest";
import { objectSizeText } from "../src/screens/admin/EvidenceRunCard.tsx";
describe("evidence object size", () => {
  it("an impossible evidence object size reads as a dash", () => {
    expect(objectSizeText(-1)).toBe("— bytes");
    expect(objectSizeText(1.5)).toBe("— bytes");
    expect(objectSizeText(Number.NaN)).toBe("— bytes");
  });
  it("whole object sizes keep their reading", () => {
    expect(objectSizeText(0)).toBe("0 bytes");
    expect(objectSizeText(12)).toBe("12 bytes");
  });
});
