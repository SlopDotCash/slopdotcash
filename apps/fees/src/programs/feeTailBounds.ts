//@ backend dafny
// spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"

//@ pure
export function keptCount(available: number, limit: number): number {
  //@ ensures \result >= 0
  //@ ensures available >= 0 && limit >= 0 && available % 1 === 0 && limit % 1 === 0 ==> \result <= limit && \result <= available
  //@ ensures available <= limit && available >= 0 && limit >= 0 && available % 1 === 0 && limit % 1 === 0 ==> \result == available
  if (!Number.isSafeInteger(available) || !Number.isSafeInteger(limit) || available < 0 || limit < 0) return 0;
  return available < limit ? available : limit;
}

//@ pure
export function candidateAccepted(https: boolean, heliusHost: boolean, userEmpty: boolean, passwordEmpty: boolean, hashEmpty: boolean, defaultPort: boolean): boolean {
  //@ ensures \result <==> (https && heliusHost && userEmpty && passwordEmpty && hashEmpty && defaultPort)
  return https && heliusHost && userEmpty && passwordEmpty && hashEmpty && defaultPort;
}
