//@ backend dafny
// spec/settlement/money.md, "Each fee rate is named once"; spec/settlement/money.md, "The project pool fee follows the reward month: 2% through December 2026 and 10% from January 2027"; spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"; spec/settlement/money.md, "A security fee charged on top rounds up and leaves the whole award to the researcher"; spec/settlement/money.md, "Full-width ordinary and private fee calculations conserve every base unit"; spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"; spec/settlement/escrow.md, "A sponsored bounty award reserves the accepted award plus the security fee on top"
import { basisPointsScale, ordinaryFeeDivisor, poolFeeDivisor, securityFeeOnTopBasisPoints } from "../../gen/settlement__money.ts";

/** @throws {never} */
//@ pure
export function ordinaryFeeBase(gross: bigint): bigint {
  //@ ensures \result >= 0
  //@ ensures gross <= 0 ==> \result === 0
  //@ ensures gross > 0 ==> \result <= gross
  //@ ensures gross > 0 ==> (\result - 1) * ordinaryFeeDivisor < gross && gross <= \result * ordinaryFeeDivisor
  return gross > 0n ? (gross + BigInt(ordinaryFeeDivisor) - 1n) / BigInt(ordinaryFeeDivisor) : 0n;
}

/** @throws {never} */
export function ordinaryNetBase(gross: bigint): bigint {
  //@ requires gross >= 0
  //@ ensures \result >= 0 && \result <= gross
  //@ ensures \result + ordinaryFeeBase(gross) === gross
  return gross - ordinaryFeeBase(gross);
}

/** @throws {never} */
//@ pure
export function poolFeeBase(gross: bigint, month: number): bigint {
  //@ ensures \result >= 0
  //@ ensures gross <= 0 ==> \result === 0
  //@ ensures gross > 0 ==> \result <= gross
  //@ ensures gross > 0 ==> (\result - 1) * poolFeeDivisor(month) < gross && gross <= \result * poolFeeDivisor(month)
  //@ ensures poolFeeDivisor(month) === ordinaryFeeDivisor ==> \result === ordinaryFeeBase(gross)
  return gross > 0n ? (gross + BigInt(poolFeeDivisor(month)) - 1n) / BigInt(poolFeeDivisor(month)) : 0n;
}

/** @throws {never} */
//@ pure
export function privateSplitPossibleBase(gross: bigint): boolean {
  //@ ensures \result <==> gross > 0 && gross % 4 === 0
  return gross > 0n && gross % 4n === 0n;
}

/** @throws {never} */
export function bountyFeeBase(gross: bigint): bigint {
  //@ requires gross > 0 && gross % 4 === 0
  //@ ensures \result > 0 && \result * 4 === gross
  //@ ensures gross - \result === 3 * \result
  return gross / 4n;
}

/** @throws {never} */
export function bountyResearcherBase(gross: bigint): bigint {
  //@ requires gross > 0 && gross % 4 === 0
  //@ ensures \result > 0 && \result * 4 === 3 * gross
  return gross - gross / 4n;
}

/** @throws {never} */
//@ pure
export function securityFeeOnTopBase(award: bigint): bigint {
  //@ ensures \result >= 0
  //@ ensures award <= 0 ==> \result === 0
  //@ ensures award > 0 ==> 1 <= \result && \result <= award
  //@ ensures award > 0 ==> (\result - 1) * basisPointsScale < award * securityFeeOnTopBasisPoints && award * securityFeeOnTopBasisPoints <= \result * basisPointsScale
  return award > 0n ? (award * BigInt(securityFeeOnTopBasisPoints) + BigInt(basisPointsScale) - 1n) / BigInt(basisPointsScale) : 0n;
}

/** @throws {never} */
export function sponsoredReservedBase(award: bigint): bigint {
  //@ requires award > 0
  //@ ensures \result > award
  //@ ensures \result - securityFeeOnTopBase(award) === award
  return award + securityFeeOnTopBase(award);
}

/** @throws {never} */
//@ pure
export function onTopFeeAccepted(gross: bigint, fee: bigint): boolean {
  //@ ensures \result <==> 0 < fee && fee < gross && fee === securityFeeOnTopBase(gross - fee)
  return 0n < fee && fee < gross && fee === securityFeeOnTopBase(gross - fee);
}

/** @throws {never} */
//@ pure
export function payoutFeeAccepted(gross: bigint, fee: bigint, bounty: boolean, month: number): boolean {
  //@ requires gross > 0
  //@ ensures \result <==> gross > 0 && (bounty ? gross % 4 === 0 && fee * 4 === gross : fee === poolFeeBase(gross, month))
  //@ ensures \result ==> 0 <= fee && fee <= gross
  if (gross <= 0n) return false;
  if (bounty) return gross % 4n === 0n && fee * 4n === gross;
  return fee === poolFeeBase(gross, month);
}

/** @throws {never} */
export function modeFeeAccepted(onTop: boolean, bounty: boolean, gross: bigint, fee: bigint, month: number): boolean {
  //@ ensures \result <==> gross > 0 && (onTop ? onTopFeeAccepted(gross, fee) : payoutFeeAccepted(gross, fee, bounty, month))
  return gross > 0n && (onTop ? onTopFeeAccepted(gross, fee) : payoutFeeAccepted(gross, fee, bounty, month));
}

/** @throws {never} */
export function payoutAmountsAccepted(gross: bigint, fee: bigint, net: bigint, bounty: boolean, month: number, maximum: bigint): boolean {
  //@ ensures \result <==> gross > 0 && gross <= maximum && payoutFeeAccepted(gross, fee, bounty, month) && gross === fee + net
  //@ ensures \result ==> 0 <= fee && fee <= gross && 0 <= net && net <= gross
  return gross > 0n && gross <= maximum && payoutFeeAccepted(gross, fee, bounty, month) && gross === fee + net;
}
