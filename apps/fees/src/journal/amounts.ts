//@ backend dafny
// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"

//@ pure
export function nativeUnits(wei: bigint, solana: boolean): bigint {
  //@ ensures \result >= 0
  //@ ensures wei < 0 ==> \result == 0
  //@ ensures wei >= 0 && solana ==> \result == wei
  //@ ensures wei >= 0 && !solana ==> (\result - 1) * 1000000 < wei && wei <= \result * 1000000
  if (wei < 0n) return 0n;
  return solana ? wei : (wei + 999999n) / 1000000n;
}

//@ pure
export function nativeWei(units: bigint, solana: boolean): bigint {
  //@ ensures \result >= 0
  //@ ensures units < 0 ==> \result == 0
  //@ ensures units >= 0 && solana ==> \result == units
  //@ ensures units >= 0 && !solana ==> \result == units * 1000000
  if (units < 0n) return 0n;
  return solana ? units : units * 1000000n;
}

//@ pure
export function overran(actual: bigint, maximum: bigint): boolean {
  //@ ensures \result <==> actual > maximum
  return actual > maximum;
}

//@ pure
export function withinReservation(gas: bigint, feePerGas: bigint, maximum: bigint): boolean {
  //@ ensures \result <==> gas >= 0 && feePerGas >= 0 && maximum >= 0 && gas * feePerGas <= maximum
  return gas >= 0n && feePerGas >= 0n && maximum >= 0n && gas * feePerGas <= maximum;
}
