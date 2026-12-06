// spec/settlement/money.md, "Each fee rate is named once"; spec/settlement/money.md, "Full-width ordinary and private fee calculations conserve every base unit"; spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"; spec/settlement/money.md, "A security fee charged on top rounds up and leaves the whole award to the researcher"
import { Arbitrary, Schema } from "effect";
import { contract } from "vibestack/testing";
import { ordinaryFeeAmount, ordinaryNetAmount, privateFeeAmount, privateResearcherAmount, securityFeeOnTopAmount, sponsoredReservedAmount } from "../../gen/settlement__money.ts";
import { fromAmount, MAX_BASE_UNITS, toAmount } from "./amounts.ts";
import { bountyFeeBase, bountyResearcherBase, onTopFeeAccepted, ordinaryFeeBase, ordinaryNetBase, payoutAmountsAccepted, securityFeeOnTopBase, sponsoredReservedBase } from "./fees.ts";

const gross = Schema.BigInt.check(Schema.isBetweenBigInt({ minimum: 0n, maximum: MAX_BASE_UNITS }));

const ordinary = (value: bigint) => ({ fee: ordinaryFeeBase(value), net: ordinaryNetBase(value) });

export const ordinaryFeeMatchesTheFullWidthRule = contract({
  input: gross,
  run: ordinary,
  invariant: (value, { fee, net }) =>
    fee + net === value
    && fee === fromAmount(ordinaryFeeAmount(toAmount(value)))
    && net === fromAmount(ordinaryNetAmount(toAmount(value)))
    && (value === 0n || payoutAmountsAccepted(value, fee, net, false, MAX_BASE_UNITS)),
});

const deployedEscrowFee = (value: bigint) => (value + 49n) / 50n;

export const ordinaryFeeMatchesTheDeployedEscrow = contract({
  input: gross,
  run: ordinaryFeeBase,
  invariant: (value, fee) => fee === deployedEscrowFee(value),
});

const divisibleByFour = Arbitrary.schema(Schema.BigInt.check(Schema.isBetweenBigInt({ minimum: 1n, maximum: MAX_BASE_UNITS / 4n })))
  .pipe(Arbitrary.map((quarter) => quarter * 4n));

const bounty = (value: bigint) => ({ fee: bountyFeeBase(value), researcher: bountyResearcherBase(value) });

export const bountySplitMatchesTheFullWidthRule = contract({
  input: divisibleByFour,
  run: bounty,
  invariant: (value, { fee, researcher }) =>
    fee + researcher === value
    && researcher === fee * 3n
    && fee === fromAmount(privateFeeAmount(toAmount(value)))
    && researcher === fromAmount(privateResearcherAmount(toAmount(value)))
    && payoutAmountsAccepted(value, fee, researcher, true, MAX_BASE_UNITS),
});

const award = Schema.BigInt.check(Schema.isBetweenBigInt({ minimum: 1n, maximum: MAX_BASE_UNITS }));

const onTop = (value: bigint) => ({ fee: securityFeeOnTopBase(value), reserved: sponsoredReservedBase(value) });

export const onTopFeeMatchesTheFullWidthRule = contract({
  input: award,
  run: onTop,
  invariant: (value, { fee, reserved }) =>
    reserved - fee === value
    && fee === fromAmount(securityFeeOnTopAmount(toAmount(value)))
    && reserved === fromAmount(sponsoredReservedAmount(toAmount(value)))
    && onTopFeeAccepted(reserved, fee),
});

const deployedSponsoredFee = (value: bigint) => (value / 20n) * 3n + ((value % 20n) * 3n + 19n) / 20n;

export const onTopFeeMatchesTheDeployedEscrow = contract({
  input: award,
  run: securityFeeOnTopBase,
  invariant: (value, fee) => fee === deployedSponsoredFee(value),
});

export const baseUnitsSurviveLimbs = contract({ input: gross, run: toAmount, inverse: fromAmount });
