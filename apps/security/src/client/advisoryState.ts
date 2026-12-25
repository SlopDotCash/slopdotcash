// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
const labels: ReadonlyMap<string, string> = new Map([
  ["triage", "Open, in triage"],
  ["draft", "Open, draft"],
  ["published", "Published"],
  ["closed", "Closed"],
]);

const closingReceipts: ReadonlySet<string> = new Set(["duplicate", "out-of-scope", "rejected"]);

export interface AdvisoryGithubLine {
  readonly label: string;
  readonly closeOnGithub: boolean;
}

/** @throws {never} */
export function advisoryGithubLine(input: {
  readonly githubState: string | null | undefined;
  readonly receiptState: string | null | undefined;
  readonly maintainer: boolean;
}): AdvisoryGithubLine | null {
  const githubState = typeof input.githubState === "string"
    ? input.githubState.trim().toLowerCase() : input.githubState;
  const receiptState = typeof input.receiptState === "string"
    ? input.receiptState.trim().toLowerCase().replaceAll("_", "-") : input.receiptState;
  const label = githubState ? labels.get(githubState) : undefined;
  if (label === undefined) return null;
  return {
    label,
    closeOnGithub:
      input.maintainer &&
      (githubState === "triage" || githubState === "draft") &&
      closingReceipts.has(receiptState ?? ""),
  };
}
