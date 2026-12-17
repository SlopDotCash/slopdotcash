//@ backend dafny
// spec/points/quotaRecovery.md, "Quota waits use the strictest safe observation from the drained pass"

export const latestSafeHint = 9007199254680991;

/** @throws {never} */
export function hintTime(millis: number): number {
  //@ ensures \result === 0 || (\result === millis && 0 < millis && millis <= 9007199254680991)
  //@ ensures (0 < millis && millis <= 9007199254680991) ==> \result === millis
  return 0 < millis && millis <= latestSafeHint ? millis : 0;
}

/** @throws {never} */
export function secondsLater(now: number, seconds: number): number {
  //@ ensures seconds >= 0 && seconds <= 9007199254740991 ==> \result === now + seconds * 1000
  //@ ensures seconds < 0 ==> \result === now
  const wait = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  return now + wait * 1000;
}
