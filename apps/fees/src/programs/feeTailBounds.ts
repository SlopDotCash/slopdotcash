//@ backend dafny
// spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"

//@ pure
export function keptCount(available: number, limit: number): number {
  //@ requires 0 <= available && 0 <= limit
  //@ ensures 0 <= \result && \result <= limit && \result <= available
  //@ ensures available <= limit ==> \result == available
  const held = Number.isNaN(available) ? 0 : Math.max(0, Math.floor(available));
  const cap = Number.isNaN(limit) ? 0 : Math.max(0, Math.floor(limit));
  return held < cap ? held : cap;
}

//@ pure
export function candidateAccepted(https: boolean, heliusHost: boolean, userEmpty: boolean, passwordEmpty: boolean, hashEmpty: boolean, defaultPort: boolean): boolean {
  //@ ensures \result <==> (https && heliusHost && userEmpty && passwordEmpty && hashEmpty && defaultPort)
  return https && heliusHost && userEmpty && passwordEmpty && hashEmpty && defaultPort;
}
