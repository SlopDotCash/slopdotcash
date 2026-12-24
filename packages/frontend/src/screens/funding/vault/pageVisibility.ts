// spec/settlement/vaultSnapshots.md, "A failed refresh keeps the last totals marked stale"

/** @throws {never} */
export function pageHidden(): boolean {
  if (typeof document === "undefined") return false;
  const state = typeof document.visibilityState === "string" ? document.visibilityState.trim().toLowerCase() : undefined;
  if (state !== undefined) return state === "hidden" || state === "prerender";
  return document.hidden === true;
}
