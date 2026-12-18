// spec/settlement/signer.md, "Each service key permits only its named operations, and only the approved exceptions move funds"
import { describe, expect, it } from "vitest";
import { evmKey } from "../src/signer/evmKey.ts";

describe("evmKey secret shape", () => {
  it("accepts an uppercase 0X prefix like the lowercase one", () => {
    const digits = "0000000000000000000000000000000000000000000000000000000000000001";
    expect(evmKey(`0X${digits}`)?.address).toBe(evmKey(`0x${digits}`)?.address);
    expect(evmKey(`0X${digits}`)?.address).toBe("0x7e5f4552091a69125d5dfcb7b8c2659029395bdf");
  });

  it("still refuses a secret that is not 32 bytes of hex", () => {
    expect(evmKey("0X1234")).toBeUndefined();
    expect(evmKey("1234")).toBeUndefined();
  });
});
