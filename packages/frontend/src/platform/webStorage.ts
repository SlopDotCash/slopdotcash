// spec/frontend/projectDrafts.md, "The legacy setup draft is imported once and the store falls back to memory when storage or locks are unavailable"

export type StorageArea = "session" | "local";

/** @throws {never} */
export function webStorage(area: StorageArea): Storage | undefined {
  try {
    const wanted = typeof area === "string" ? area.trim().toLowerCase() : "";
    if (wanted === "session") return typeof sessionStorage === "undefined" ? undefined : sessionStorage;
    if (wanted === "local") return typeof localStorage === "undefined" ? undefined : localStorage;
    return undefined;
  } catch {
    return undefined;
  }
}
