//@ backend dafny
// spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App's own actor, and echoed text is neutralized"

export const echoLimit = 1500;
export const zeroWidthSpace = "​";

/** @throws {never} */
//@ pure
export function wwwDotAt(text: string, i: number): boolean {
  //@ requires 0 <= i && i < text.length
  return text.charCodeAt(i) === 46 && i >= 3 &&
    (text.charCodeAt(i - 3) === 87 || text.charCodeAt(i - 3) === 119) &&
    (text.charCodeAt(i - 2) === 87 || text.charCodeAt(i - 2) === 119) &&
    (text.charCodeAt(i - 1) === 87 || text.charCodeAt(i - 1) === 119);
}

/** @throws {never} */
//@ pure
export function hashAt(text: string, i: number): boolean {
  //@ requires 0 <= i && i < text.length
  return text.charCodeAt(i) === 35 && i + 1 < text.length &&
    text.charCodeAt(i + 1) >= 48 && text.charCodeAt(i + 1) <= 57;
}

/** @throws {never} */
//@ pure
export function ghHyphenAt(text: string, i: number): boolean {
  //@ requires 0 <= i && i < text.length
  return text.charCodeAt(i) === 45 && i >= 2 &&
    (text.charCodeAt(i - 2) === 71 || text.charCodeAt(i - 2) === 103) &&
    (text.charCodeAt(i - 1) === 72 || text.charCodeAt(i - 1) === 104) &&
    i + 1 < text.length && text.charCodeAt(i + 1) >= 48 && text.charCodeAt(i + 1) <= 57;
}

/** @throws {never} */
//@ pure
export function unsafeAt(text: string, i: number): boolean {
  //@ requires 0 <= i && i < text.length
  return text.charCodeAt(i) === 60 ||
    (text.charCodeAt(i) === 93 && i + 1 < text.length && (text.charCodeAt(i + 1) === 40 || text.charCodeAt(i + 1) === 58)) ||
    (text.charCodeAt(i) === 58 && i + 2 < text.length && text.charCodeAt(i + 1) === 47 && text.charCodeAt(i + 2) === 47) ||
    (text.charCodeAt(i) === 64 && i + 1 < text.length && text.charCodeAt(i + 1) !== 8203) ||
    wwwDotAt(text, i) || hashAt(text, i) || ghHyphenAt(text, i);
}

/** @throws {never} */
//@ pure
export function neutralFrom(text: string, i: number): boolean {
  //@ requires 0 <= i && i <= text.length
  //@ decreases text.length - i
  return i === text.length || (!unsafeAt(text, i) && neutralFrom(text, i + 1));
}

/** @throws {never} */
//@ pure
export function isNeutral(text: string): boolean {
  return neutralFrom(text, 0);
}

/** @throws {never} */
//@ pure
export function piece(text: string, i: number): string {
  //@ requires 0 <= i && i < text.length
  return text.charCodeAt(i) === 64 ? "@" + zeroWidthSpace
    : text.charCodeAt(i) === 60 ? "&lt;"
    : text.charCodeAt(i) === 93 && i + 1 < text.length && (text.charCodeAt(i + 1) === 40 || text.charCodeAt(i + 1) === 58) ? "] "
    : text.charCodeAt(i) === 58 && i + 2 < text.length && text.charCodeAt(i + 1) === 47 && text.charCodeAt(i + 2) === 47 ? ":" + zeroWidthSpace
    : wwwDotAt(text, i) ? zeroWidthSpace + "."
    : hashAt(text, i) ? "#" + zeroWidthSpace
    : ghHyphenAt(text, i) ? "-" + zeroWidthSpace
    : text.slice(i, i + 1);
}

/** @throws {never} */
//@ pure
export function neutralizedFrom(text: string, i: number): string {
  //@ requires 0 <= i && i <= text.length
  //@ decreases text.length - i
  return i === text.length ? "" : piece(text, i) + neutralizedFrom(text, i + 1);
}

/** @throws {never} */
//@ pure
export function boundedSource(text: string): string {
  return text.length > echoLimit + 2 ? text.slice(0, echoLimit + 2) : text;
}

/** @throws {never} */
//@ pure
export function cut(text: string): string {
  if (text.length <= echoLimit) return text;
  const capped = text.slice(0, echoLimit);
  const last = capped.charCodeAt(capped.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? capped.slice(0, capped.length - 1) : capped;
}

/** @throws {never} */
//@ pure
export function neutralize(text: string): string {
  //@ ensures \result.length <= echoLimit
  //@ ensures isNeutral(\result)
  return cut(neutralizedFrom(boundedSource(text), 0));
}
