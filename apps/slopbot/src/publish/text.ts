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
export function unsafeAt(text: string, i: number): boolean {
  //@ requires 0 <= i && i < text.length
  return text.charCodeAt(i) === 60 ||
    (text.charCodeAt(i) === 93 && i + 1 < text.length && (text.charCodeAt(i + 1) === 40 || text.charCodeAt(i + 1) === 58)) ||
    (text.charCodeAt(i) === 58 && i + 2 < text.length && text.charCodeAt(i + 1) === 47 && text.charCodeAt(i + 2) === 47) ||
    (text.charCodeAt(i) === 64 && i + 1 < text.length && text.charCodeAt(i + 1) !== 8203) ||
    wwwDotAt(text, i);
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
export function neutralizedWithin(text: string, i: number, room: number): string {
  //@ requires 0 <= i && i <= text.length
  //@ decreases text.length - i
  if (i === text.length || room <= 0) return "";
  const code = text.charCodeAt(i);
  const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
  const paired = code >= 0xd800 && code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff;
  const shown = paired ? text.slice(i, i + 2) : piece(text, i);
  if (shown.length > room) return "";
  return shown + neutralizedWithin(text, i + (paired ? 2 : 1), room - shown.length);
}

/** @throws {never} */
//@ pure
export function neutralize(text: string): string {
  //@ ensures \result.length <= echoLimit
  //@ ensures isNeutral(\result)
  return neutralizedWithin(boundedSource(text), 0, echoLimit);
}
