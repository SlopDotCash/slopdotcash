// spec/backend/sponsorProgrammes.md, "Story: Set up and fund a sponsor programme under recorded rules"
export function capInsertedCharacters(previous: string, next: string, maxCharacters: number): string {
  const before = [...previous];
  const after = [...next];
  if (after.length <= maxCharacters) return next;
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const capacity = Math.max(0, maxCharacters - prefix - suffix);
  const inserted = after.slice(prefix, after.length - suffix).slice(0, capacity);
  return [...after.slice(0, prefix), ...inserted, ...after.slice(after.length - suffix)].join("");
}
