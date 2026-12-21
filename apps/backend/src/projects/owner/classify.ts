//@ backend dafny
// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"; spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"

export type ChangeClass = "presentation" | "executable" | "financial" | "restricted";

export interface RevisionChanges {
  readonly presentation: string[];
  readonly executable: string[];
  readonly financial: string[];
  readonly restricted: string[];
}

/** @throws {never} */
export function presentationField(field: string): boolean {
  const name = field.trim();
  //@ ensures \result === (field === "name" || field === "eyebrow" || field === "headline" || field === "image" || field === "description" || field === "links" || field === "security" || field === "slopbot")
  return name === "name" || name === "eyebrow" || name === "headline" || name === "image" || name === "description" || name === "links" || name === "security" || name === "slopbot";
}

/** @throws {never} */
export function financialField(field: string): boolean {
  const name = field.trim();
  //@ ensures \result === (field === "reward" || field === "rewardAsset" || field === "escrow" || field === "funding" || field === "securityBounty")
  return name === "reward" || name === "rewardAsset" || name === "escrow" || name === "funding" || name === "securityBounty";
}

/** @throws {never} */
export function classOf(field: string, appended: boolean): ChangeClass {
  //@ ensures (\result === "executable") === ((field === "repositories" && appended) || field === "contribution")
  //@ ensures \result === "presentation" ==> presentationField(field)
  //@ ensures \result === "financial" ==> financialField(field)
  //@ ensures (field === "id" || field === "skill" || field === "reviewSkill" || field === "status" || field === "listingTier" || field === "steward" || field === "authority" || field === "terms") ==> \result === "restricted"
  //@ ensures (field === "repositories" && !appended) ==> \result === "restricted"
  const name = field.trim();
  if (name === "repositories") return appended ? "executable" : "restricted";
  if (name === "contribution") return "executable";
  if (presentationField(name)) return "presentation";
  if (financialField(name)) return "financial";
  return "restricted";
}

/** @throws {never} */
export function classifyRevisionChanges(changed: string[], appended: boolean): RevisionChanges {
  //@ ensures \result.presentation.length + \result.executable.length + \result.financial.length + \result.restricted.length === changed.length
  //@ ensures forall(k, 0 <= k && k < \result.presentation.length ==> classOf(\result.presentation[k], appended) === "presentation")
  //@ ensures forall(k, 0 <= k && k < changed.length && classOf(changed[k], appended) === "presentation" ==> \result.presentation.includes(changed[k]))
  //@ ensures forall(k, 0 <= k && k < \result.executable.length ==> classOf(\result.executable[k], appended) === "executable")
  //@ ensures forall(k, 0 <= k && k < changed.length && classOf(changed[k], appended) === "executable" ==> \result.executable.includes(changed[k]))
  //@ ensures forall(k, 0 <= k && k < \result.financial.length ==> classOf(\result.financial[k], appended) === "financial")
  //@ ensures forall(k, 0 <= k && k < changed.length && classOf(changed[k], appended) === "financial" ==> \result.financial.includes(changed[k]))
  //@ ensures forall(k, 0 <= k && k < \result.restricted.length ==> classOf(\result.restricted[k], appended) === "restricted")
  //@ ensures forall(k, 0 <= k && k < changed.length && classOf(changed[k], appended) === "restricted" ==> \result.restricted.includes(changed[k]))
  const presentation: string[] = [];
  const executable: string[] = [];
  const financial: string[] = [];
  const restricted: string[] = [];
  let i = 0;
  while (i < changed.length) {
    //@ invariant 0 <= i && i <= changed.length
    //@ invariant presentation.length + executable.length + financial.length + restricted.length === i
    //@ invariant forall(k, 0 <= k && k < presentation.length ==> classOf(presentation[k], appended) === "presentation")
    //@ invariant forall(k, 0 <= k && k < i && classOf(changed[k], appended) === "presentation" ==> presentation.includes(changed[k]))
    //@ invariant forall(k, 0 <= k && k < executable.length ==> classOf(executable[k], appended) === "executable")
    //@ invariant forall(k, 0 <= k && k < i && classOf(changed[k], appended) === "executable" ==> executable.includes(changed[k]))
    //@ invariant forall(k, 0 <= k && k < financial.length ==> classOf(financial[k], appended) === "financial")
    //@ invariant forall(k, 0 <= k && k < i && classOf(changed[k], appended) === "financial" ==> financial.includes(changed[k]))
    //@ invariant forall(k, 0 <= k && k < restricted.length ==> classOf(restricted[k], appended) === "restricted")
    //@ invariant forall(k, 0 <= k && k < i && classOf(changed[k], appended) === "restricted" ==> restricted.includes(changed[k]))
    const kind = classOf(changed[i], appended);
    if (kind === "presentation") presentation.push(changed[i]);
    else if (kind === "executable") executable.push(changed[i]);
    else if (kind === "financial") financial.push(changed[i]);
    else restricted.push(changed[i]);
    i = i + 1;
  }
  return { presentation, executable, financial, restricted };
}
