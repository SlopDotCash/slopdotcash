// spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts"
import { describe, expect, it } from "vitest";
import { requestDownload, requestText } from "../src/screens/security/payments/request.ts";

describe("the unsigned request text", () => {
  it("is JSON text even when the raw request has no JSON form", () => {
    expect(requestText(undefined)).toBe("null");
    expect(requestText(() => undefined)).toBe("null");
    expect(requestText(1n)).toBe("null");
    const circular: { self?: unknown } = {};
    circular.self = circular;
    expect(requestText(circular)).toBe("null");
    expect(decodeURIComponent(requestDownload(undefined).split(",")[1] ?? "")).toBe("null\n");
  });

  it("keeps an ordinary request exactly as written", () => {
    expect(requestText({ network: "base-mainnet", amountBase: "100" })).toBe(
      '{\n  "network": "base-mainnet",\n  "amountBase": "100"\n}',
    );
  });
});
