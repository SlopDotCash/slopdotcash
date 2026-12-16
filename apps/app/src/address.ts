// spec/app/index.md, "The shell shows one route, opened from the address"; spec/app/index.md, "An old address opens the page that replaced it"
import { canonical, equal_app, type Event } from "../gen/app.ts";

export function segmentsOf(path: string): string[] | undefined {
  try {
    return path.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return undefined;
  }
}

const encodeSegment = (segment: string): string =>
  segment === "." ? "%2E" : segment === ".." ? "%2E%2E" : encodeURIComponent(segment);

export const pathTo = (segments: readonly string[]) => `/${segments.map(encodeSegment).join("/")}`;

export function openingOf(path: string, search: string, hash: string): Event {
  const segments = segmentsOf(path);
  return segments === undefined
    ? { type: "openUndecodable" }
    : { type: "open", segments, withX: new URLSearchParams(search).has("x"), securitySettings: hash === "#security-settings" };
}

const sections: Readonly<Record<string, string>> = { awards: "#monthly-awards", funding: "#funding" };

export function canonicalAddress(path: string, search: string, hash: string): string | undefined {
  const segments = segmentsOf(path);
  if (segments === undefined) return undefined;
  const target = canonical(segments, hash === "#security-settings");
  if (equal_app(target, segments)) return undefined;
  const section = segments[0] === "wallet" ? "#wallets" : hash || (sections[segments[2] ?? ""] ?? "");
  return `${pathTo(target)}${search}${section}`;
}
