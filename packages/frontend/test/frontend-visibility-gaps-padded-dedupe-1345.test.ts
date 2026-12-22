// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { visibilityOf } from "../src/screens/admin/vetting.ts";

describe("visibility gap recording spelling", () => {
  it("lists padded or repeated gaps once, the same as ordinary ones", () => {
    const padded = { telemetry: { tamperDetected: true, visibilityGaps: [" no-logs ", "no-logs", "  ", "no-network"] } } as never;
    const plain = { telemetry: { tamperDetected: true, visibilityGaps: ["no-logs", "no-network"] } } as never;
    expect(visibilityOf(padded)).toEqual(visibilityOf(plain));
    expect(visibilityOf(plain)).toEqual({ tampered: true, gaps: ["no-logs", "no-network"] });
  });

  it("reads the fallback gaps when telemetry gaps are only padding", () => {
    const result = { telemetry: { tamperDetected: false, visibilityGaps: ["   "] }, visibilityGaps: [" no-logs "] } as never;
    expect(visibilityOf(result)).toEqual({ tampered: false, gaps: ["no-logs"] });
    expect(visibilityOf({} as never)).toEqual({ tampered: false, gaps: [] });
  });
});
