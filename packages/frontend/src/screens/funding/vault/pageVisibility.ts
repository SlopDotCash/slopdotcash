// spec/settlement/vaultSnapshots.md, "A failed refresh keeps the last totals marked stale"

/** @throws {never} */
export function pageHidden(): boolean {
  if (typeof document === "undefined") return false;
  const recorded = document.visibilityState.trim().toLowerCase();
  return recorded === "" ? document.hidden : recorded === "hidden";
}
