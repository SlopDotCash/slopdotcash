import { describe, expect, it } from "vitest";
import { accountDiscriminator, CONFIG_SIZE, decodeConfig } from "../src/chain/solana/accounts.ts";
const program = "11111111111111111111111111111112";
function account(zeroIdentity: boolean) {
  const data = new Uint8Array(CONFIG_SIZE).fill(7);
  data.set(accountDiscriminator("Config"), 0);
  if (zeroIdentity) data.fill(0, 8, 40);
  return { owner: program, executable: false, lamports: 1n, data } as never;
}
describe("zero config authority", () => {
  it("a config naming the system program as an authority is refused", () => {
    expect(decodeConfig(account(true), program as never)).toEqual({ kind: "malformed", issue: "wrongAuthority" });
    expect(decodeConfig(account(false), program as never).kind).toBe("decoded");
  });
});
