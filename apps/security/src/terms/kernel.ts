//@ backend dafny
// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"; spec/security/terms.md, "A fixed offer permits its receipt-time gross amount or no award"; spec/settlement/money.md, "A security fee charged on top rounds up and leaves the whole award to the researcher"
import { basisPointsScale, securityFeeOnTopBasisPoints } from "../../gen/settlement__money.ts";

/** @throws {never} */
//@ pure
export function splitPossible(gross: bigint, full: boolean): boolean {
  //@ ensures \result <==> gross > 0 && (full || gross % 4 === 0)
  return gross > 0n && (full || gross % 4n === 0n);
}

/** @throws {never} */
//@ pure
export function feeOnTop(award: bigint): bigint {
  //@ ensures award <= 0 ==> \result === 0
  //@ ensures award > 0 ==> 1 <= \result && \result <= award
  //@ ensures award > 0 ==> (\result - 1) * basisPointsScale < award * securityFeeOnTopBasisPoints && award * securityFeeOnTopBasisPoints <= \result * basisPointsScale
  return award <= 0n ? 0n : (award * BigInt(securityFeeOnTopBasisPoints) + BigInt(basisPointsScale) - 1n) / BigInt(basisPointsScale);
}

/** @throws {never} */
//@ pure
export function researcherShare(gross: bigint, full: boolean): bigint {
  //@ requires gross <= 0 || full || gross % 4 === 0
  //@ ensures gross <= 0 ==> \result === 0
  //@ ensures gross > 0 && full ==> \result === gross
  //@ ensures gross > 0 && !full ==> \result * 4 === gross * 3
  return gross <= 0n ? 0n : full ? gross : (gross / 4n) * 3n;
}

/** @throws {never} */
//@ pure
export function platformShare(gross: bigint, full: boolean): bigint {
  //@ requires gross <= 0 || full || gross % 4 === 0
  //@ ensures \result >= 0
  //@ ensures gross <= 0 ==> \result === 0
  //@ ensures gross > 0 ==> researcherShare(gross, full) + \result === gross
  return gross <= 0n || full ? 0n : gross / 4n;
}
