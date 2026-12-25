// spec/settlement/money.md, "The pool fee changes only together with the deployed vaults"
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { basisPointsScale, deployedVaultFeeDivisor, ordinaryFeeDivisor, withdrawalFeeBasisPoints } from "../gen/settlement__money.ts";
import { ordinaryFeeBase } from "../src/kernels/fees.ts";

const source = (path: string): string => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");

test("the EVM vault fee divides by the deployed divisor", () => {
  const math = source("packages/contracts/evm/src/EscrowMath.sol");
  const fee = /fee = gross \/ (\d+) \+ \(gross % (\d+) == 0 \? 0 : 1\);/.exec(math);
  expect(fee, "EscrowMath.payoutFee no longer has the expected shape").not.toBeNull();
  expect(Number(fee?.[1])).toBe(deployedVaultFeeDivisor);
  expect(Number(fee?.[2])).toBe(deployedVaultFeeDivisor);
  const escrow = source("packages/contracts/evm/src/ProjectEscrow.sol");
  expect(escrow).toMatch(/function withdrawalFee\(uint128 gross\) public pure returns \(uint128\) \{\s*return payoutFee\(gross\);/);
});

test("the Solana vault fee divides by the deployed divisor", () => {
  const program = source("packages/contracts/solana/programs/slop-escrow/src/lib.rs");
  const divisor = /const FEE_DIVISOR: u64 = (\d+);/.exec(program);
  expect(divisor, "slop-escrow FEE_DIVISOR not found").not.toBeNull();
  expect(Number(divisor?.[1])).toBe(deployedVaultFeeDivisor);
  expect(program).toMatch(/fn fee_for\(gross: u64\) -> u64 \{\s*gross\.div_ceil\(FEE_DIVISOR\)/);
});

test("the off-chain award and withdrawal rates equal the deployed vault rate", () => {
  const divisor = BigInt(deployedVaultFeeDivisor);
  for (const gross of [1n, divisor - 1n, divisor, divisor + 1n, 1_000_000_000n, 530_000n * 10n ** 18n + 1n]) {
    expect(ordinaryFeeBase(gross)).toBe(gross / divisor + (gross % divisor === 0n ? 0n : 1n));
  }
  expect(ordinaryFeeDivisor).toBe(deployedVaultFeeDivisor);
  expect(withdrawalFeeBasisPoints).toBe(basisPointsScale / deployedVaultFeeDivisor);
});
