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

interface SpelledWord {
  readonly text: string;
  readonly joined: boolean;
}

function covers(first: readonly SpelledWord[], second: readonly SpelledWord[]): boolean {
  const [short, long] = first.length <= second.length ? [first, second] : [second, first];
  if (short.length === 0) return false;
  if (short.length === 1 && long.length > 1) return false;
  return short.every((word) => long.some((other) => word.text === other.text || (!word.joined && !other.joined && oneLetterApart(word.text, other.text))));
}

/** @throws {never} */
export function comparableName(name: string): boolean {
  const words = wordsOf(name);
  return words.length > 0 && words.every((word) => /^[\p{Script=Latin}\p{N}]+$/u.test(word));
}

function joinedVariants(words: readonly string[]): readonly (readonly SpelledWord[])[] {
  if (words.length < 2 || words.length > 6) return [words.map((text) => ({ text, joined: false }))];
  const [first = "", ...rest] = words;
  return joinedVariants(rest).flatMap((tail) => [
    [{ text: first, joined: false }, ...tail],
    [{ text: `${first}${tail[0]?.text ?? ""}`, joined: true }, ...tail.slice(1)],
  ]);
}

function variantsOf(words: readonly string[]): readonly (readonly SpelledWord[])[] {
  const seen = new Set<string>();
  return [...joinedVariants(words), ...joinedVariants(withoutEnding(words))].filter((variant) => {
    const key = variant.map((word) => `${word.joined ? "+" : ""}${word.text}`).join("\0");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function sameWords(one: readonly string[], other: readonly string[]): boolean {
  const theirs = variantsOf(other);
  return variantsOf(one).some((mine) => theirs.some((variant) => covers(mine, variant)));
}

/** @throws {never} */
export function possiblySame(first: string, second: string): boolean {
  return sameWords(wordsOf(first), wordsOf(second));
}

interface PreparedName {
  readonly entry: number;
  readonly words: readonly string[];
}

interface Prepared {
  readonly names: readonly PreparedName[];
  readonly holders: ReadonlyMap<string, readonly number[]>;
  readonly near: ReadonlyMap<string, readonly string[]>;
}

const nearKeys = (word: string): readonly string[] => (word.length < longWord ? [] : [`^${word.slice(0, 3)}`, `$${word.slice(-2)}`]);

function add<T>(into: Map<string, T[]>, key: string, value: T): void {
  const held = into.get(key);
  if (held === undefined) into.set(key, [value]);
  else held.push(value);
}

function prepare(entries: readonly ListedEntry[]): Prepared {
  const names: PreparedName[] = [];
  const holders = new Map<string, number[]>();
  const near = new Map<string, string[]>();
  for (const [entry, { names: all }] of entries.entries()) {
    for (const name of all) {
      const words = wordsOf(name);
      for (const word of new Set(variantsOf(words).flatMap((variant) => variant.map((word) => word.text)))) add(holders, word, names.length);
      names.push({ entry, words });
    }
  }
  for (const word of holders.keys()) for (const key of nearKeys(word)) add(near, key, word);
  return { names, holders, near };
}

const prepared = new WeakMap<readonly ListedEntry[], Prepared>();

function preparedOf(entries: readonly ListedEntry[]): Prepared {
  const kept = prepared.get(entries) ?? prepare(entries);
  prepared.set(entries, kept);
  return kept;
}

/** @throws {never} */
export function possibleMatches(name: string, entries: readonly ListedEntry[]): readonly ListedEntry[] {
  const { names, holders, near } = preparedOf(entries);
  const words = wordsOf(name);
  const spelled = new Set(variantsOf(words).flatMap((variant) => variant.map((word) => word.text)));
  const close = new Set(spelled);
  for (const word of spelled) for (const key of nearKeys(word)) for (const other of near.get(key) ?? []) if (oneLetterApart(word, other)) close.add(other);
  const found = new Set<number>();
  for (const word of close) {
    for (const index of holders.get(word) ?? []) {
      const listed = names[index];
      if (listed !== undefined && !found.has(listed.entry) && sameWords(words, listed.words)) found.add(listed.entry);
    }
  }
  return entries.filter((_, index) => found.has(index));
}
