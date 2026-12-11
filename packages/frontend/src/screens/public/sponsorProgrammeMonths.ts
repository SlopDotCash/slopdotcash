// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
const monthsPattern = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/u;

export function parseProgrammeMonths(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!monthsPattern.test(trimmed)) return undefined;
  const months = Number(trimmed);
  return Number.isSafeInteger(months) && months >= 1 && months <= 36 ? months : undefined;
}
