// spec/slopbot/humanChecks.md, "The fee follows only finalized contract events: revoke and expiry refund it whole, release and collection pay the split"
import { describe, expect, it } from "vitest";
import { storedFields } from "../src/humanChecks/abi.ts";

describe("stored human-check fields", () => {
  it("refuses stored fields whose values do not carry the types their names promise", () => {
    expect(storedFields('{"amount":123}')).toBeUndefined();
    expect(storedFields('{"amount":"-5"}')).toBeUndefined();
    expect(storedFields('{"shareBps":20000}')).toBeUndefined();
    expect(storedFields('{"shareBps":1.5}')).toBeUndefined();
    expect(storedFields('{"refund":"yes"}')).toBeUndefined();
    expect(storedFields('{"surprise":true}')).toBeUndefined();
    expect(storedFields(JSON.stringify({ checker: `0x${"A".repeat(40)}` }))).toBeUndefined();
  });

  it("still reads well-formed stored fields", () => {
    const fields = {
      checkId: `0x${"a".repeat(64)}`,
      requester: `0x${"b".repeat(40)}`,
      amount: "100",
      shareBps: 2500,
      refund: false,
    };
    expect(storedFields(JSON.stringify(fields))).toEqual(fields);
    expect(storedFields("{}")).toEqual({});
  });
});
