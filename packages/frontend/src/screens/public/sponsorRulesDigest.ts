// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
export interface ComputedRulesDigest {
  readonly text: string;
  readonly digest: string;
}

export function digestAfterRulesTextEdit(computed: ComputedRulesDigest | undefined, currentDigest: string, nextText: string): string {
  if (computed === undefined || nextText === computed.text || currentDigest !== computed.digest) return currentDigest;
  return "";
}

export function computedDigestStillApplies(hashedText: string, currentText: string): boolean {
  return hashedText === currentText;
}
