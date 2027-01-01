// spec/backend/payoutHolds.md, "A hold is placed by an administrator, by a refused place or by a listed wallet, once for each cause"
/** @throws {never} */
export function reasonCharacters(reason: string): number {
  return [...reason].length;
}
