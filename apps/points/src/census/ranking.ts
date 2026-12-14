//@ backend dafny
// spec/points/census.md, "Collection starts only for a collected project and never moves its window back"

export interface Reward { committedMinor: string; monthlyCapMinor: string; publishAtRoot: boolean }

export function minorOrder(left: string, right: string): number {
  //@ ensures -1 <= \result && \result <= 1
  const canonical = (value: string): string | undefined => (/^\d+$/u.test(value) ? value.replace(/^0+(?=\d)/u, "") : undefined);
  const a = canonical(left);
  const b = canonical(right);
  if (a === undefined || b === undefined) return a === b ? 0 : a === undefined ? 1 : -1;
  if (a.length !== b.length) return a.length > b.length ? -1 : 1;
  let i = 0;
  while (i < a.length) {
    //@ invariant 0 <= i && i <= a.length
    //@ invariant a.length === b.length
    //@ decreases a.length - i
    if (a.charCodeAt(i) !== b.charCodeAt(i)) return a.charCodeAt(i) > b.charCodeAt(i) ? -1 : 1;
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
