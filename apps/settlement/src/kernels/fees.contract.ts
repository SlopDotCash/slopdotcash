// spec/settlement/money.md, "The project pool fee follows the reward month: 2% through December 2026 and 10% from January 2027"; spec/settlement/money.md, "Each fee rate is named once"; spec/settlement/money.md, "Full-width ordinary and private fee calculations conserve every base unit"; spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"; spec/settlement/money.md, "A security fee charged on top rounds up and leaves the whole award to the researcher"; spec/settlement/escrow.md, "A sponsored bounty award reserves the accepted award plus the security fee on top"
import { Arbitrary, Schema } from "effect";
import { contract } from "vibestack/testing";
import { ordinaryFeeAmount, ordinaryNetAmount, poolFeeAmount, poolNetAmount, privateFeeAmount, privateResearcherAmount, securityFeeOnTopAmount, sponsoredReservedAmount } from "../../gen/settlement__money.ts";
import { fromAmount, MAX_BASE_UNITS, toAmount } from "./amounts.ts";
import { bountyFeeBase, bountyResearcherBase, modeFeeAccepted, onTopFeeAccepted, ordinaryFeeBase, ordinaryNetBase, payoutAmountsAccepted, poolFeeBase, securityFeeOnTopBase, sponsoredReservedBase } from "./fees.ts";

const gross = Schema.BigInt.check(Schema.isBetweenBigInt({ minimum: 0n, maximum: MAX_BASE_UNITS }));

const ordinary = (value: bigint) => ({ fee: ordinaryFeeBase(value), net: ordinaryNetBase(value) });

export const ordinaryFeeMatchesTheFullWidthRule = contract({
  input: gross,
  run: ordinary,
  invariant: (value, { fee, net }) =>
    fee + net === value
    && fee === fromAmount(ordinaryFeeAmount(toAmount(value)))
    && net === fromAmount(ordinaryNetAmount(toAmount(value)))
    && (value === 0n || payoutAmountsAccepted(value, fee, net, false, 202612, MAX_BASE_UNITS)),
});

const raisedMonth = 202701;

export const raisedFeeMatchesTheFullWidthRule = contract({
  input: gross,
  run: (value: bigint) => poolFeeBase(value, raisedMonth),
  invariant: (value, fee) =>
    fee === (value + 9n) / 10n
    && fee === fromAmount(poolFeeAmount(raisedMonth, toAmount(value)))
    && value - fee === fromAmount(poolNetAmount(raisedMonth, toAmount(value)))
    && (value === 0n || payoutAmountsAccepted(value, fee, value - fee, false, raisedMonth, MAX_BASE_UNITS)),
});

export const earlierMonthsKeepTheOrdinaryFee = contract({
  input: gross,
  run: (value: bigint) => poolFeeBase(value, 202612),
  invariant: (value, fee) => fee === ordinaryFeeBase(value),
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
    && payoutAmountsAccepted(value, fee, researcher, true, 0, MAX_BASE_UNITS),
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

const realisticAward = Schema.BigInt.check(Schema.isBetweenBigInt({ minimum: 100n, maximum: MAX_BASE_UNITS / 8n }));

const bothModes = (value: bigint) => {
  const sponsored = { gross: sponsoredReservedBase(value), fee: securityFeeOnTopBase(value) };
  const quarter = { gross: value * 4n, fee: bountyFeeBase(value * 4n) };
  return {
    onTopAccepted: modeFeeAccepted(true, true, sponsored.gross, sponsored.fee, 0),
    onTopAsQuarter: modeFeeAccepted(false, true, sponsored.gross, sponsored.fee, 0),
    quarterAccepted: modeFeeAccepted(false, true, quarter.gross, quarter.fee, 0),
    quarterAsOnTop: modeFeeAccepted(true, true, quarter.gross, quarter.fee, 0),
  };
};

export const eachFeeModeRefusesTheOther = contract({
  input: realisticAward,
  run: bothModes,
  invariant: (_value, { onTopAccepted, onTopAsQuarter, quarterAccepted, quarterAsOnTop }) =>
    onTopAccepted && !onTopAsQuarter && quarterAccepted && !quarterAsOnTop,
});

export const baseUnitsSurviveLimbs = contract({ input: gross, run: toAmount, inverse: fromAmount });
