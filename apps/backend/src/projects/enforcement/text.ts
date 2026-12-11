// spec/security/enforcement.md, "A moderator quarantines a clear project or bans it, and decides a service ban"; spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
export type BoundedText = { readonly kind: "accepted"; readonly text: string } | { readonly kind: "invalid" } | { readonly kind: "outOfRange" };

/** @throws {never} */
export function boundedTextOf(value: unknown, max: number): BoundedText {
  if (typeof value !== "string") return { kind: "invalid" };
  const trimmed = value.trim();
  const characters = [...trimmed].length;
  return characters < 1 || characters > max ? { kind: "outOfRange" } : { kind: "accepted", text: trimmed };
}
