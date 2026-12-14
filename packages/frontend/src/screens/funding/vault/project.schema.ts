// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"; spec/settlement/vault.md, "Only the fixed refund destination receives free funds"; spec/frontend/monthLock.md, "Story: Lock months from the owner's wallet"; spec/settlement/prizeSigner.md, "A prize vault is never a project's monthly vault"
import { type Period, formatPeriod } from "@repo/settlement/kernels/calendar";
import { Result, Schema } from "effect";

export const FundingDeployment = Schema.Struct({
  network: Schema.String,
  vault: Schema.String,
  asset: Schema.String,
  owner: Schema.String,
  codeSha256: Schema.optional(Schema.NullOr(Schema.String)),
  factory: Schema.optional(Schema.NullOr(Schema.String)),
  factoryCodeSha256: Schema.optional(Schema.NullOr(Schema.String)),
  registrar: Schema.optional(Schema.NullOr(Schema.String)),
  feeRecipient: Schema.optional(Schema.NullOr(Schema.String)),
  bindingDelaySeconds: Schema.optional(Schema.NullOr(Schema.String)),
  evmUpgrade: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        vaultImplementation: Schema.String,
        vaultImplementationCodeSha256: Schema.String,
        factoryImplementation: Schema.String,
        factoryImplementationCodeSha256: Schema.String,
      }),
    ),
  ),
  programId: Schema.optional(Schema.NullOr(Schema.String)),
  projectPda: Schema.optional(Schema.NullOr(Schema.String)),
  kind: Schema.optional(Schema.String),
});

export const FundingAsset = Schema.Struct({ network: Schema.String, address: Schema.String, decimals: Schema.Number });

export const FundingReward = Schema.Struct({
  kind: Schema.String,
  chain: Schema.optional(Schema.String),
  monthlyCapMinor: Schema.optional(Schema.String),
  monthlyCapDisplay: Schema.optional(Schema.String),
  cycleCaps: Schema.optional(Schema.Array(Schema.Struct({ cycleId: Schema.String, monthlyCapMinor: Schema.String }))),
  asset: Schema.optional(Schema.NullOr(FundingAsset)),
});

const FundingDeployments = Schema.Array(FundingDeployment).check(
  Schema.makeFilter(
    (deployments: ReadonlyArray<{ readonly network: string; readonly vault: string }>) =>
      new Set(deployments.map((deployment) => JSON.stringify([deployment.network, deployment.network.startsWith("solana") ? deployment.vault : deployment.vault.toLowerCase()]))).size === deployments.length,
    { expected: "deployments that name each vault once per network" },
  ),
);

export const FundingProject = Schema.Struct({
  id: Schema.String,
  slug: Schema.String,
  reward: FundingReward,
  escrow: Schema.optional(Schema.Struct({ chain: Schema.optional(Schema.String), feeMode: Schema.optional(Schema.Literals(["deduct-from-gross", "charged-on-top"])), deployments: FundingDeployments })),
});

export type FundingDeployment = typeof FundingDeployment.Type;
export type FundingReward = typeof FundingReward.Type;
export type FundingProject = typeof FundingProject.Type;

const decodeProject = Schema.decodeUnknownResult(FundingProject);

/** @throws {never} */
export function fundingProjectOf(record: unknown): FundingProject | undefined {
  const decoded = decodeProject(record);
  return Result.isSuccess(decoded) ? decoded.success : undefined;
}

/** @throws {never} */
export function deploymentsOf(project: FundingProject): ReadonlyArray<FundingDeployment> {
  return (project.escrow?.deployments ?? []).filter((deployment) => deployment.kind !== "prize");
}

const minorPattern = /^(0|[1-9][0-9]*)$/u;

/** @throws {never} */
export function monthlyCapAt(project: FundingProject, period: Period): bigint {
  const month = formatPeriod(period);
  const text = project.reward.cycleCaps?.find((cap) => cap.cycleId === month)?.monthlyCapMinor ?? project.reward.monthlyCapMinor ?? "0";
  return minorPattern.test(text) ? BigInt(text) : 0n;
}
