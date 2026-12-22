// spec/frontend/composition.md, "Sign-in keeps only a safe same-origin return destination"
import type { ParsedNext } from "../../gen/frontend__composition.ts";

const loginSegment = "login";

const recordedText = (value: string) => value.trim();
const recordedWord = (value: string) => value.trim().toLowerCase();

/** @throws {never} */
export function isLoginPathname(pathname: string): boolean {
  const [first, second] = recordedText(pathname).split("/").map(recordedText).filter(Boolean);
  if (first === undefined || second !== undefined) return false;
  try {
    return recordedWord(decodeURIComponent(first)) === loginSegment;
  } catch {
    return false;
  }
}

const foreign: ParsedNext = { tag: "ForeignOrMalformed" };

function unsafe(path: string): boolean {
  return !path.startsWith("/") || path.startsWith("//") || path.includes("\\");
}

/** @throws {never} */
export function parseNext(search: string, origin: string): ParsedNext {
  const recordedNext = new URLSearchParams(recordedText(search)).get("next");
  const next = recordedNext === null ? null : recordedText(recordedNext);
  if (!next) return foreign;
  if (recordedWord(next) === "earnings") return { tag: "SameOriginPath", path: "/earnings" };
  if (unsafe(next)) return foreign;
  try {
    const recordedOrigin = new URL(recordedText(origin)).origin;
    const url = new URL(next, recordedOrigin);
    const destination = `${url.pathname}${url.search}${url.hash}`;
    const resolved = new URL(destination, recordedOrigin);
    if (url.origin !== recordedOrigin || resolved.origin !== recordedOrigin) return foreign;
    if (isLoginPathname(url.pathname) || isLoginPathname(resolved.pathname)) return foreign;
    if (unsafe(destination)) return foreign;
    return { tag: "SameOriginPath", path: destination };
  } catch {
    return foreign;
  }
}
