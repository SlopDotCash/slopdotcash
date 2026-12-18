//@ backend dafny
// spec/points/census.md, "Collection starts only for a collected project and never moves its window back"

export interface Reward { committedMinor: string; monthlyCapMinor: string; publishAtRoot: boolean }

export function minorOrder(left: string, right: string): number {
  //@ ensures -1 <= \result && \result <= 1
  const leftDigits = left.replace(/^0+(?=\d)/u, "");
  const rightDigits = right.replace(/^0+(?=\d)/u, "");
  if (leftDigits.length !== rightDigits.length) return leftDigits.length > rightDigits.length ? -1 : 1;
  let i = 0;
  while (i < leftDigits.length) {
    //@ invariant 0 <= i && i <= leftDigits.length
    //@ invariant leftDigits.length === rightDigits.length
    //@ invariant forall(k, 0 <= k && k < i ==> leftDigits.charCodeAt(k) === rightDigits.charCodeAt(k))
    //@ decreases leftDigits.length - i
    if (leftDigits.charCodeAt(i) !== rightDigits.charCodeAt(i)) return leftDigits.charCodeAt(i) > rightDigits.charCodeAt(i) ? -1 : 1;
    i = i + 1;
  }
  return 0;
}

export function rewardOrder(left: Reward, right: Reward): number {
  //@ ensures -1 <= \result && \result <= 1
  //@ ensures \result === 0 ==> left.publishAtRoot === right.publishAtRoot
  const committed = minorOrder(left.committedMinor, right.committedMinor);
  if (committed !== 0) return committed;
  const cap = minorOrder(left.monthlyCapMinor, right.monthlyCapMinor);
  if (cap !== 0) return cap;
  if (left.publishAtRoot === right.publishAtRoot) return 0;
  return left.publishAtRoot ? -1 : 1;
}
