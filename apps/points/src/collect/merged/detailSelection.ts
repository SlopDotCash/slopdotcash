//@ backend dafny
// spec/points/census.md, "A live collection spends at most 9,900 GraphQL cost points per rate-limit window, keeps a 100-point reserve and recollects a changed review census once within the same budget"

export const detailedMergedPullRequestsPerMonth = 5;

//@ pure
export function earlierInGroup(groups: readonly number[], count: number, group: number): number {
  //@ requires 0 <= count
  //@ requires count <= groups.length
  //@ ensures \result >= 0
  //@ ensures \result <= count
  //@ decreases count
  if (count === 0) return 0;
  if (groups[count - 1] === group) return earlierInGroup(groups, count - 1, group) + 1;
  return earlierInGroup(groups, count - 1, group);
}

//@ pure
export function detailed(groups: readonly number[], reviewed: readonly boolean[], index: number): boolean {
  //@ requires 0 <= index
  //@ requires index < groups.length
  //@ requires groups.length === reviewed.length
  return reviewed[index] || (groups[index] >= 0 && earlierInGroup(groups, index, groups[index]) < 5);
}

/** @throws {never} */
export function selectDetailed(groups: readonly number[], reviewed: readonly boolean[], _groupCount: number): boolean[] {
  //@ ensures \result.length === groups.length
  //@ ensures forall(k, 0 <= k && k < groups.length && reviewed[k] ==> \result[k])
  const counts = new Map<number, number>();
  const selected: boolean[] = [];
  let i = 0;
  while (i < groups.length) {
    //@ invariant 0 <= i && i <= groups.length
    //@ invariant selected.length === i
    const current = groups[i];
    const valid = Number.isSafeInteger(current) && current >= 0;
    selected.push(reviewed[i] === true || (valid && (counts.get(current) ?? 0) < detailedMergedPullRequestsPerMonth));
    if (valid) counts.set(current, (counts.get(current) ?? 0) + 1);
    i = i + 1;
  }
  return selected;
}
