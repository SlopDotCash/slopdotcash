// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
const monthsPattern = /^(?:[1-9]|[12][0-9]|3[0-6])$/u;

export function parseProgrammeMonths(raw: string): number | undefined {
  const trimmed = raw.trim();
  return monthsPattern.test(trimmed) ? Number(trimmed) : undefined;
}
