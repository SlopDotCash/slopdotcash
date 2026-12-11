// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"

const advisoryStateLabels: Readonly<Record<string, string>> = {
  triage: "Open, in triage",
  draft: "Open, draft",
  published: "Published",
  closed: "Closed",
};

/** @throws {never} */
export function advisoryStateLabel(state: string | null | undefined): string | undefined {
  if (!state) return undefined;
  return Object.hasOwn(advisoryStateLabels, state) ? advisoryStateLabels[state] : undefined;
}
