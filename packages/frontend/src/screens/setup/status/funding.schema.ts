// spec/frontend/presentation.md, "Setup readiness shows authority, Slopbot, security and funding separately"
import { Result, Schema } from "effect";

export const NoFunding = Schema.Struct({ mode: Schema.Literal("none") });

const MinorAmount = Schema.String.check(Schema.isPattern(/^(?:0|[1-9]\d*)$/u));
const Decimals = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 255 }));

export const MonthlyFunding = Schema.Struct({
  mode: Schema.Literal("monthly"),
  network: Schema.String,
  symbol: Schema.String,
  monthlyAmountMinor: MinorAmount,
  decimals: Decimals,
});

export const BountyFunding = Schema.Struct({
  mode: Schema.Literal("bounty"),
  network: Schema.optional(Schema.NullOr(Schema.String)),
  symbol: Schema.String,
  awardAmountMinor: MinorAmount,
  decimals: Decimals,
  state: Schema.String,
});

export const SetupFunding = Schema.Union([NoFunding, MonthlyFunding, BountyFunding]);

export type SetupFunding = typeof SetupFunding.Type;

const decodeFunding = Schema.decodeUnknownResult(SetupFunding);

/** @throws {never} */
export function setupFundingOf(funding: unknown): SetupFunding | undefined {
  const decoded = decodeFunding(funding);
  return Result.isSuccess(decoded) ? decoded.success : undefined;
}
