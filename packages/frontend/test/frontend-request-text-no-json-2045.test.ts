// spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts"
import { describe, expect, it } from "vitest";
import { requestDownload, requestText } from "../src/screens/security/payments/request.ts";
describe("unsigned request with no JSON value", () => {
  it("copies and downloads as null instead of undefined", () => {
    expect(requestText(undefined)).toBe("null");
    expect(requestText(() => 1)).toBe("null");
    expect(requestText(Symbol("request"))).toBe("null");
    expect(requestDownload(undefined)).toBe("data:application/json;charset=utf-8,null%0A");
  });
  it("still prints an ordinary request exactly as before", () => {
    expect(requestText({ amount: "100" })).toBe('{\n  "amount": "100"\n}');
    expect(requestText(null)).toBe("null");
    expect(requestDownload({ amount: "100" })).toBe("data:application/json;charset=utf-8,%7B%0A%20%20%22amount%22%3A%20%22100%22%0A%7D%0A");
  });
});
