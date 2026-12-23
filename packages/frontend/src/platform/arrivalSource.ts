// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { webStorage } from "./webStorage.ts";

const key = "slop:arrival-source";
const pattern = /^[a-z0-9][a-z0-9-]{0,31}$/;

export function sourceOf(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const recorded = value.trim().toLowerCase().replace(/[\s_]+/gu, "-").replace(/-+/gu, "-").replace(/^-|-$/gu, "");
  return pattern.test(recorded) ? recorded : null;
}

/** @throws {never} */
export function noteArrivalSource(search: string): void {
  const source = sourceOf(new URLSearchParams(search).get("src"));
  if (source === null) return;
  try {
    webStorage("session")?.setItem(key, source);
  } catch {
    return;
  }
}

/** @throws {never} */
export function arrivalSource(): string | null {
  try {
    return sourceOf(webStorage("session")?.getItem(key));
  } catch {
    return null;
  }
}
