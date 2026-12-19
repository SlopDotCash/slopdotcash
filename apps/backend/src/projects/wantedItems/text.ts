// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"; spec/slopbot/submissionFeeGate.md, "A paid fee runs the held review, and Slopbot sets only a due outcome on a paid row"
export function characterCount(text: string): number {
  return [...text].length;
}

export interface WantedReference {
  readonly projectId: string;
  readonly number: number;
}

const referencePattern = /\/projects\/([a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?)#wanted-([1-9][0-9]{0,6})(?![0-9A-Za-z_-])/gu;

export const referencesRead = 10;

/** @throws {never} */
export function wantedReferences(text: string): ReadonlyArray<WantedReference> {
  const found: WantedReference[] = [];
  for (const match of text.matchAll(referencePattern)) {
    const reference = { projectId: match[1] ?? "", number: Number(match[2]) };
    if (!found.some((each) => each.projectId === reference.projectId && each.number === reference.number)) found.push(reference);
    if (found.length === referencesRead) break;
  }
  return found;
}
