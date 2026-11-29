// packages/contracts/evm/src/MonthlyCalendar.sol, "A monthly allocation for calendar UTC month M can be committed from MONTHLY_CUTOFF_DELAY after M ends until MONTHLY_CUTOFF_DELAY after the next month ends"; packages/contracts/solana/programs/slop-escrow/src/lib.rs, "November 2026 opens at 00:00 UTC on 4 December 2026 and closes on 4 January 2027"
import { vectors } from "../../kernels/vectors.ts";
import { vaultMonthlyCap, type MonthlyCap, type ProjectReward } from "./commitmentCalls.ts";

const asset = "0x0000000000000000000000000000000000000000";
const deployment = { network: "base-mainnet", vault: "0x00000000000000000000000000000000000000aa", asset };
const rewardAsset = { network: "base", address: asset, decimals: 18 };

type CapInput = readonly [ProjectReward, typeof deployment, number, number];

const reward = (monthlyCapMinor: string, cycleCaps: NonNullable<ProjectReward["cycleCaps"]>): ProjectReward =>
  ({ kind: "monthly-pool", chain: "base", monthlyCapMinor, cycleCaps, asset: rewardAsset });
const novemberPin = [{ cycleId: "2026-11", monthlyCapMinor: "400000000" }] as const;
const at = (iso: string): number => Date.parse(iso);

export const aMonthPinStaysLiveUntilItsCommitWindowCloses = vectors<CapInput, MonthlyCap>([
  [[reward("250000000", [{ cycleId: "2026-11", monthlyCapMinor: "500000000" }, { cycleId: "2026-09", monthlyCapMinor: "900000000" }]), deployment, 18, at("2026-11-15T00:00:00Z")], { kind: "cap", cap: 500_000_000n }],
  [[reward("0", [...novemberPin]), deployment, 18, at("2026-12-03T23:59:59Z")], { kind: "cap", cap: 400_000_000n }],
  [[reward("0", [...novemberPin]), deployment, 18, at("2026-12-04T00:00:00Z")], { kind: "cap", cap: 400_000_000n }],
  [[reward("0", [...novemberPin]), deployment, 18, at("2027-01-03T23:59:59Z")], { kind: "cap", cap: 400_000_000n }],
  [[reward("0", [...novemberPin]), deployment, 18, at("2027-01-04T00:00:00Z")], { kind: "cap", cap: 0n }],
  [[reward("0", [{ cycleId: "2026-12", monthlyCapMinor: "400000000" }]), deployment, 18, at("2026-12-05T00:00:00Z")], { kind: "cap", cap: 400_000_000n }],
  [[reward("250000000", [{ cycleId: "2026-09", monthlyCapMinor: "900000000" }]), deployment, 18, at("2026-11-04T00:00:00Z")], { kind: "cap", cap: 250_000_000n }],
  [[reward("250000000", []), deployment, 18, at("2026-11-15T00:00:00Z")], { kind: "cap", cap: 250_000_000n }],
], ([inputReward, inputDeployment, decimals, nowMs]) => vaultMonthlyCap(inputReward, inputDeployment, decimals, nowMs));
