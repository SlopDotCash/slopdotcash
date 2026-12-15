// spec/settlement/referralAccrual.md, "Filed records, first-use wallet pins and exact roots commit atomically"
import { describe, expect, it } from "vitest";
import { assembleFile, type FileInput } from "../src/referrals/fileBytes.ts";

const input = (wallets: string[]): FileInput => ({
  period: "2026-12",
  epoch: 1,
  mode: "dry_run",
  generatedAt: "2026-12-16T00:00:00.000Z",
  runId: "run357",
  parameters: { rateBasePerMicro: "1", tokenDecimals: 6, poolBase: "0", projectCapBase: "0", windowMonths: 1 },
  accruals: [],
  poolAccruedBase: 0n,
  referrers: wallets.map((wallet, index) => ({ githubId: String(index + 1), githubLogin: `user${index}`, cumulativeBase: 10n, wallet })),
});

describe("referral wallet case", () => {
  it("one wallet in two cases is one leaf, not two", () => {
    expect(() => assembleFile(input(["0x00000000000000000000000000000000000000ab", "0x00000000000000000000000000000000000000AB"]))).toThrow(TypeError);
  });
  it("distinct wallets still file", () => {
    const filed = assembleFile(input(["0x00000000000000000000000000000000000000ab", "0x00000000000000000000000000000000000000cd"]));
    expect(filed.leafCount).toBe(2);
    expect(filed.treeTotalBase).toBe("20");
  });
});
