//@ backend dafny
// spec/points/census.md, "Collection starts only for a collected project and never moves its window back"

export interface Reward { committedMinor: string; monthlyCapMinor: string; publishAtRoot: boolean }

export function minorOrder(left: string, right: string): number {
  //@ ensures -1 <= \result && \result <= 1
  let i = 0;
  while (i < left.length - 1 && left.charCodeAt(i) === 48) {
    //@ invariant 0 <= i && i <= left.length
    //@ decreases left.length - i
    i = i + 1;
  }
  let j = 0;
  while (j < right.length - 1 && right.charCodeAt(j) === 48) {
    //@ invariant 0 <= j && j <= right.length
    //@ decreases right.length - j
    j = j + 1;
  }
  const leftDigits = left.length - i;
  const rightDigits = right.length - j;
  if (leftDigits !== rightDigits) return leftDigits > rightDigits ? -1 : 1;
  let k = 0;
  while (k < leftDigits) {
    //@ invariant 0 <= k && k <= leftDigits
    //@ decreases leftDigits - k
    if (left.charCodeAt(i + k) !== right.charCodeAt(j + k)) return left.charCodeAt(i + k) > right.charCodeAt(j + k) ? -1 : 1;
    k = k + 1;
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
