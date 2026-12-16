import { describe, expect, it } from "vitest";
import { requestDownload, requestText } from "../src/screens/security/payments/request.ts";

describe("request text", () => {
  it("a circular or bigint request still reads as text", () => {
    const shared = { amount: 10n };
    const value: Record<string, unknown> = { first: shared, second: shared };
    value.self = value;
    const text = requestText(value);
    expect(text).toContain('"amount": "10"');
    expect(text).toContain('"self": "[circular]"');
    expect(text.match(/"amount"/gu)).toHaveLength(2);
    expect(requestText(undefined)).toBe("null");
    expect(requestDownload(value)).toContain("data:application/json");
  });
});
