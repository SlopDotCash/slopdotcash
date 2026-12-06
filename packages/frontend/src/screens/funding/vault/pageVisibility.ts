// spec/settlement/vaultSnapshots.md, "A failed refresh keeps the last totals marked stale"

/** @throws {never} */
export function pageHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}
