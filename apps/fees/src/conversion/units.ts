//@ backend dafny
// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"

//@ pure
export function isSafe(value: bigint): boolean {
  //@ ensures \result <==> (0 <= value && value <= 9007199254740991)
  return value >= 0n && value <= 9007199254740991n;
}

//@ pure
export function exactNumber(value: bigint): number {
  //@ ensures 0 <= \result && \result <= 9007199254740991
  return value <= 0n ? 0 : value > 9007199254740991n ? 9007199254740991 : Number(value);
}

//@ pure
export function quoteValue(value: bigint): number {
  //@ ensures 0 <= \result && \result <= 9007199254740992
  return value <= 0n ? 0 : value > 9007199254740991n ? 9007199254740992 : Number(value);
}

//@ pure
export function wide(value: number): bigint {
  //@ ensures -9007199254740991 <= \result && \result <= 9007199254740991
  if (!Number.isFinite(value)) return 0n;
  return BigInt(Math.trunc(Math.max(-9007199254740991, Math.min(9007199254740991, value))));
}
