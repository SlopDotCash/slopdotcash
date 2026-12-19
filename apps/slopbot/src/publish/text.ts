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
export function isLineBreak(code: number): boolean {
  return code < 32 || (127 <= code && code <= 159) || code === 8232 || code === 8233;
}

/** @throws {never} */
//@ pure
export function isDigit(code: number): boolean {
  return 48 <= code && code <= 57;
}

/** @throws {never} */
//@ pure
export function isWordChar(code: number): boolean {
  return (65 <= code && code <= 90) || (97 <= code && code <= 122) || isDigit(code) || code === 95;
}

/** @throws {never} */
//@ pure
export function bracketAt(text: string, i: number): boolean {
  //@ requires 0 <= i && i < text.length
  return text.charCodeAt(i) === 93 && i + 1 < text.length &&
    (text.charCodeAt(i + 1) === 40 || text.charCodeAt(i + 1) === 58 || text.charCodeAt(i + 1) === 91);
}

/** @throws {never} */
//@ pure
export function hashRefAt(text: string, i: number): boolean {
  //@ requires 0 <= i && i < text.length
  return text.charCodeAt(i) === 35 && i + 1 < text.length && isDigit(text.charCodeAt(i + 1));
}

/** @throws {never} */
//@ pure
export function ghRefAt(text: string, i: number): boolean {
  //@ requires 0 <= i && i < text.length
  // A word character before the G means the GH- is inside a word
  // ("HIGH-123"), not a reference, so it is left faithful.
  return (i === 0 || !isWordChar(text.charCodeAt(i - 1))) &&
    (text.charCodeAt(i) === 71 || text.charCodeAt(i) === 103) && i + 3 < text.length &&
    (text.charCodeAt(i + 1) === 72 || text.charCodeAt(i + 1) === 104) &&
    text.charCodeAt(i + 2) === 45 && isDigit(text.charCodeAt(i + 3));
}

/** @throws {never} */
//@ pure
export function unsafeAt(text: string, i: number): boolean {
  //@ requires 0 <= i && i < text.length
  return isLineBreak(text.charCodeAt(i)) ||
    text.charCodeAt(i) === 60 ||
    bracketAt(text, i) ||
    (text.charCodeAt(i) === 58 && i + 2 < text.length && text.charCodeAt(i + 1) === 47 && text.charCodeAt(i + 2) === 47) ||
    (text.charCodeAt(i) === 64 && i + 1 < text.length && text.charCodeAt(i + 1) !== 8203) ||
    wwwDotAt(text, i) ||
    hashRefAt(text, i) ||
    ghRefAt(text, i);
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
  return isLineBreak(text.charCodeAt(i)) ? " "
    : text.charCodeAt(i) === 64 ? "@" + zeroWidthSpace
    : text.charCodeAt(i) === 60 ? "&lt;"
    : bracketAt(text, i) ? "] "
    : text.charCodeAt(i) === 58 && i + 2 < text.length && text.charCodeAt(i + 1) === 47 && text.charCodeAt(i + 2) === 47 ? ":" + zeroWidthSpace
    : wwwDotAt(text, i) ? zeroWidthSpace + "."
    : hashRefAt(text, i) ? "#" + zeroWidthSpace
    : ghRefAt(text, i) ? text.slice(i, i + 1) + zeroWidthSpace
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
