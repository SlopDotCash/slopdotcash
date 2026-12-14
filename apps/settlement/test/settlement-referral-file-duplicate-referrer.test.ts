// spec/settlement/referralAccrual.md, "Filed records, first-use wallet pins and exact roots commit atomically"
import { describe, expect, it } from "vitest";
import { type FileInput, assembleFile } from "../src/referrals/fileBytes.ts";

const input = (referrers: FileInput["referrers"]): FileInput => ({
  period: "2027-01",
  epoch: 1,
  mode: "dry_run",
  generatedAt: "2027-02-01T00:00:00.000Z",
  runId: "run-1",
  parameters: { rateBasePerMicro: "1", tokenDecimals: 6, poolBase: "1000", projectCapBase: "1000", windowMonths: 1 },
  accruals: [],
  poolAccruedBase: 200n,
  referrers,
});

describe("referral file duplicate referrers", () => {
  it("refuses one referrer named twice with two wallets", () => {
    expect(() => assembleFile(input([
      { githubId: "701", githubLogin: "alice", cumulativeBase: 100n, wallet: "0x1111111111111111111111111111111111111111" },
      { githubId: "701", githubLogin: "alice", cumulativeBase: 100n, wallet: "0x2222222222222222222222222222222222222222" },
    ]))).toThrow(/Duplicate referrer github id 701/u);
  });

  it("still assembles distinct referrers", () => {
    const file = assembleFile(input([
      { githubId: "701", githubLogin: "alice", cumulativeBase: 100n, wallet: "0x1111111111111111111111111111111111111111" },
      { githubId: "702", githubLogin: "bob", cumulativeBase: 100n, wallet: "0x2222222222222222222222222222222222222222" },
    ]));
    expect(file.leafCount).toBe(2);
    expect(file.treeTotalBase).toBe("200");
  });
});
