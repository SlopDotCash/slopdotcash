//@ backend dafny
// spec/points/quotaRecovery.md, "Quota waits use the strictest safe observation from the drained pass"

export const latestSafeHint = 9007199254680991;

/** @throws {never} */
export function hintTime(millis: number): number {
  //@ ensures \result === 0 || (\result === millis && 0 < millis && millis <= 9007199254680991)
  //@ ensures (0 < millis && millis <= 9007199254680991 && millis === Math.floor(millis)) ==> \result === millis
  return Number.isSafeInteger(millis) && 0 < millis && millis <= latestSafeHint ? millis : 0;
}

/** @throws {never} */
export function secondsLater(now: number, seconds: number): number {
  //@ ensures (now === Math.floor(now) && seconds >= 0 && seconds === Math.floor(seconds)) ==> \result === now + seconds * 1000
  return Number.isSafeInteger(now) && Number.isSafeInteger(seconds) && seconds >= 0 ? now + seconds * 1000 : 0;
}
