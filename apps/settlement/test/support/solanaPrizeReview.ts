import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "@repo/platform/testing/paths";

const solana = join(repoRoot, "packages/contracts/solana");

export interface SolanaPrizeBuild {
  readonly sourceCommit: string;
  readonly command: string;
  readonly sbpfArch: string;
  readonly file: string;
  readonly sha256: string;
  readonly cargoFeatures: ReadonlyArray<string>;
}

export function solanaPrizeBuild(): SolanaPrizeBuild {
  return JSON.parse(readFileSync(join(solana, "reviewed/slop-prize.solana-mainnet.manifest.json"), "utf8")) as SolanaPrizeBuild;
}

export function declaredSolanaPrizeProgram(): string | undefined {
  return /declare_id!\("([1-9A-HJ-NP-Za-km-z]+)"\)/.exec(readFileSync(join(solana, "programs/slop-prize/src/lib.rs"), "utf8"))?.[1];
}
