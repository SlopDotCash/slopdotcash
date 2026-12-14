//@ backend dafny
// spec/backend/identity.md, "At most one poll receives the flow's identity"

export function identityPollDelay(intervalSeconds: number, remaining: number): number {
  //@ ensures 0 <= \result && \result <= 10000
  //@ ensures remaining >= 0 ==> \result <= remaining
  //@ ensures 1 <= intervalSeconds && intervalSeconds <= 10 && remaining <= intervalSeconds * 1000 && remaining >= 0 ==> \result === remaining
  //@ ensures 1 <= intervalSeconds && intervalSeconds <= 10 && intervalSeconds * 1000 <= remaining ==> \result === intervalSeconds * 1000
  if (!Number.isFinite(intervalSeconds) || !Number.isFinite(remaining)) return 0;
  const wait = Math.min(Math.max(intervalSeconds, 0) * 1000, 10000);
  return Math.min(wait, Math.max(remaining, 0));
}
