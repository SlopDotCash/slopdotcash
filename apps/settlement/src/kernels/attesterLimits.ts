//@ backend dafny
// spec/settlement/signer.md, "Cancellation of an obsolete intent uses the same nonce and an empty zero-value self-transfer"; spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"

export const MAX_FEE_PER_GAS = 10000000000n;
export const MIN_PRIORITY_FEE = 1000000n;
export const CANCELLATION_GAS = 21000n;

export interface SendFees {
  ok: boolean;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
}

/** @throws {never} */
export function gasEnvelope(gasCeiling: bigint): bigint {
  //@ ensures gasCeiling >= 0 ==> \result === gasCeiling * 10000000000
  //@ ensures gasCeiling < 0 ==> \result === 0
  return gasCeiling < 0n ? 0n : gasCeiling * MAX_FEE_PER_GAS;
}

/** @throws {never} */
export function gasWithMargin(estimate: bigint): bigint {
  //@ ensures estimate >= 0 ==> \result * 10 <= estimate * 12 && estimate * 12 < (\result + 1) * 10
  //@ ensures estimate < 0 ==> \result === 0
  return estimate < 0n ? 0n : (estimate * 12n) / 10n;
}

/** @throws {never} */
export function sendFees(baseFee: bigint): SendFees {
  //@ ensures \result.ok <==> baseFee >= 0 && baseFee * 2 + 1000000 <= 10000000000
  //@ ensures \result.ok ==> \result.maxPriorityFeePerGas === 1000000 && \result.maxFeePerGas === baseFee * 2 + 1000000
  //@ ensures !\result.ok ==> \result.maxFeePerGas === 0 && \result.maxPriorityFeePerGas === 0
  const maxFee = baseFee * 2n + MIN_PRIORITY_FEE;
  if (baseFee < 0n || maxFee > MAX_FEE_PER_GAS) return { ok: false, maxFeePerGas: 0n, maxPriorityFeePerGas: 0n };
  return { ok: true, maxFeePerGas: maxFee, maxPriorityFeePerGas: MIN_PRIORITY_FEE };
}
