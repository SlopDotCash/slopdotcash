import { describe, expect, it } from "vitest";
import { projectPromise } from "../src/screens/home/promise.ts";
describe("cased promise network", () => {
  it("a cased promise network still names its vault", () => {
    const vault = "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd";
    const facts = projectPromise({
      pool: { read: "PoolCurrent" } as never,
      honorSystem: true,
      deployments: [{ network: "base", vault }] as never,
      vaults: [{ network: " Base ", vault: ` ${vault.toUpperCase().replace("0X", "0x")} `, freeBalance: 1n }] as never,
      networkPays: () => true,
    });
    expect(facts.vaultUnread).toBe(false);
  });
});
