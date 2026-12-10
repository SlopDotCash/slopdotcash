// spec/security/forwarding.md, "A separate exact advisory read links one verified receipt to the saved case"

const advisoryStateLabels: Readonly<Record<string, string>> = {
  triage: "Open, in triage",
  draft: "Open, draft",
  published: "Published",
  closed: "Closed",
};

/** @throws {never} */
export function advisoryStateLabel(state: string | null | undefined): string | undefined {
  if (!state) return undefined;
  return Object.hasOwn(advisoryStateLabels, state) ? advisoryStateLabels[state] : state;
}
