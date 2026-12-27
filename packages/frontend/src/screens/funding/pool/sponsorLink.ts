// spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
import { linkMonths } from "../../../../gen/frontend__fundPool.ts";

export type LinkMonths = 1 | 3;

const parameter = "months";

/** @throws {never} */
export function sponsorLink(slug: string, months: LinkMonths): string {
  return `/projects/${encodeURIComponent(slug)}/fund?${parameter}=${months}`;
}

/** @throws {never} */
export function linkedMonths(search: string): LinkMonths {
  const linked = new URLSearchParams(search).get(parameter) ?? "";
  return linkMonths(/^\d{1,3}$/u.test(linked) ? Number(linked) : 0) === 3 ? 3 : 1;
}
