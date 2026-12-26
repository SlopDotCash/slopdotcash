// spec/cards/payouts.md, "A payee's name is compared with the US Treasury's list, and a possible match waits for an administrator"

export interface ListedEntry {
  readonly id: string;
  readonly names: readonly string[];
}

const plain: Readonly<Record<string, string>> = { Ø: "O", Ł: "L", Đ: "D", Ð: "D", Þ: "TH", Æ: "AE", Œ: "OE", Ħ: "H", Ŧ: "T", İ: "I", ı: "I" };
const companyEndings: ReadonlySet<string> = new Set([
  "LLC", "LTD", "LIMITED", "INC", "INCORPORATED", "CORP", "CORPORATION", "CO", "COMPANY", "PLC", "LLP", "LP", "GMBH", "AG", "KG", "UG", "SA", "SARL", "SAS", "SRL", "SPA", "BV", "NV", "OU", "OY", "AB", "AS", "APS", "KFT", "DOO", "OOO", "JSC", "PJSC",
]);
const longWord = 5;

function wordsOf(name: string): readonly string[] {
  const letters = Array.from(name.normalize("NFKD").replace(/\p{M}/gu, "").toUpperCase(), (letter) => plain[letter] ?? letter).join("");
  return letters.replace(/['’`.]/gu, "").split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
}

function withoutEnding(words: readonly string[]): readonly string[] {
  let last = words.length;
  while (last > 1 && companyEndings.has(words[last - 1] ?? "")) last -= 1;
  return words.slice(0, last);
}

function oneLetterApart(first: string, second: string): boolean {
  if (Math.min(first.length, second.length) < longWord || Math.abs(first.length - second.length) > 1) return false;
  let start = 0;
  while (start < first.length && first[start] === second[start]) start += 1;
  const [long, short] = first.length >= second.length ? [first, second] : [second, first];
  return long.slice(start + 1) === short.slice(long.length === short.length ? start + 1 : start);
}

function covers(first: readonly string[], second: readonly string[]): boolean {
  const [short, long] = first.length <= second.length ? [first, second] : [second, first];
  if (short.length === 0) return false;
  if (short.length === 1 && long.length > 1) return false;
  return short.every((word) => long.some((other) => word === other || oneLetterApart(word, other)));
}

/** @throws {never} */
export function comparableName(name: string): boolean {
  const words = wordsOf(name);
  return words.length > 0 && words.every((word) => /^[\p{Script=Latin}\p{N}]+$/u.test(word));
}

/** @throws {never} */
export function possiblySame(first: string, second: string): boolean {
  const [one, other] = [wordsOf(first), wordsOf(second)];
  return covers(one, other) || covers(withoutEnding(one), withoutEnding(other));
}

/** @throws {never} */
export function possibleMatches(name: string, entries: readonly ListedEntry[]): readonly ListedEntry[] {
  return entries.filter((entry) => entry.names.some((listed) => possiblySame(name, listed)));
}
