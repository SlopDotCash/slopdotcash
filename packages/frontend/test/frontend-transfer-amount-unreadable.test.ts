import { describe, expect, it } from "vitest";
import { transferAmount } from "../src/screens/security/payments/request.ts";
const request = { asset: { decimals: 6 } } as never;
describe("transfer amount unreadable", () => {
  it("an unreadable amount shows as recorded instead of throwing", () => {
    expect(transferAmount(request, { amountBase: "abc" } as never)).toBe("abc");
    expect(transferAmount(request, { amountBase: "1500000" } as never)).toBe("1.5");
  });
});
