import { describe, expect, it } from "vitest";
import { buildWsClosePayload } from "../server.ts";

describe("buildWsClosePayload", () => {
  it("fits a long reason inside the 125-byte control-frame payload", () => {
    const payload = buildWsClosePayload(1000, "x".repeat(300));
    expect(payload.byteLength).toBe(125);
    expect(payload.readUInt16BE(0)).toBe(1000);
  });
  it("does not split a multi-byte character at the limit", () => {
    const payload = buildWsClosePayload(1000, "é".repeat(100));
    expect(payload.byteLength).toBeLessThanOrEqual(125);
    expect(payload.subarray(2).toString("utf8")).not.toContain("�");
  });
  it("keeps short reasons untouched", () => {
    expect(buildWsClosePayload(1001, "bye").subarray(2).toString("utf8")).toBe("bye");
    expect(buildWsClosePayload(undefined)).toHaveLength(0);
  });
});
