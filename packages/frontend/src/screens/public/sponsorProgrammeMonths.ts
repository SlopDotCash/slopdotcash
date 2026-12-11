// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
const monthsPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/u;

/**
 * The duration a sponsor programme setup submits, from its `type="number"` months field.
 * The field's value can use exponent notation (`1e1` is ten months, and passes the
 * field's own min/max/step checks as ten), so read the whole numeric value instead of
 * a leading integer prefix; anything that is not a whole 1-36 months is refused.
 */
export function parseProgrammeMonths(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!monthsPattern.test(trimmed)) return undefined;
  const months = Number(trimmed);
  return Number.isSafeInteger(months) && months >= 1 && months <= 36 ? months : undefined;
}
