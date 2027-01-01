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
  const takenBy = new Array<number>(long.length).fill(-1);
  const place = (index: number, seen: boolean[]): boolean => {
    const word = short[index] ?? "";
    for (let other = 0; other < long.length; other += 1) {
      const candidate = long[other] ?? "";
      if (seen[other] || (word !== candidate && !oneLetterApart(word, candidate))) continue;
      seen[other] = true;
      if (takenBy[other] === -1 || place(takenBy[other] ?? -1, seen)) {
        takenBy[other] = index;
        return true;
      }
    }
    return false;
  };
  return short.every((_, index) => place(index, new Array<boolean>(long.length).fill(false)));
}

/** @throws {never} */
export function comparableName(name: string): boolean {
  const words = wordsOf(name);
  return words.length > 0 && words.every((word) => /^[\p{Script=Latin}\p{N}]+$/u.test(word));
}

function sameWords(one: readonly string[], other: readonly string[]): boolean {
  return covers(one, other) || covers(withoutEnding(one), withoutEnding(other));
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
      for (const word of new Set(words)) add(holders, word, names.length);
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
  const close = new Set(words);
  for (const word of new Set(words)) for (const key of nearKeys(word)) for (const other of near.get(key) ?? []) if (oneLetterApart(word, other)) close.add(other);
  const found = new Set<number>();
  for (const word of close) {
    for (const index of holders.get(word) ?? []) {
      const listed = names[index];
      if (listed !== undefined && !found.has(listed.entry) && sameWords(words, listed.words)) found.add(listed.entry);
    }
  }
  return entries.filter((_, index) => found.has(index));
}
