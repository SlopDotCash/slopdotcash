// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import type { ScanInputFile } from "./model.ts";
import { CMAKE_SOURCE, GYP_SOURCE, PREMAKE_SOURCE } from "./surfaces.ts";

type GypLiteral =
  | { readonly kind: "string"; readonly value: string }
  | { readonly kind: "list"; readonly items: GypLiteral[] }
  | { readonly kind: "tuple"; readonly items: GypLiteral[] }
  | { readonly kind: "unresolved" };

const unresolvedLiteral: GypLiteral = { kind: "unresolved" };

/** @throws {never} */
export function decodeText(bytes: Uint8Array): string | null {
  if (bytes.subarray(0, 8192).includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function isQuote(char: string | undefined): char is "'" | '"' {
  return char === "'" || char === '"';
}

function isOperatorChar(char: string | undefined): boolean {
  return char !== undefined && "+-*/%|&^<>=!~@".includes(char);
}

function startsAtom(char: string | undefined): boolean {
  return char === "(" || char === "[" || char === "{" || isQuote(char) || (char !== undefined && /[A-Za-z0-9_]/u.test(char));
}

function collectGypEntry(item: GypLiteral, paths: string[]): boolean {
  if (item.kind === "string") {
    if (item.value) paths.push(item.value);
    return false;
  }
  if (item.kind === "tuple") {
    if (item.items.length === 0) return true;
    let unresolved = false;
    for (const member of item.items) {
      if (collectGypEntry(member, paths)) unresolved = true;
    }
    return unresolved;
  }
  return true;
}

function collectGypValue(item: GypLiteral, paths: string[]): boolean {
  if (item.kind === "list" || item.kind === "tuple") {
    let unresolved = false;
    for (const entry of item.items) {
      if (collectGypEntry(entry, paths)) unresolved = true;
    }
    return unresolved;
  }
  if (item.kind === "string") {
    if (item.value) {
      paths.push(item.value);
      return false;
    }
    return true;
  }
  return true;
}

class GypReader {
  i = 0;
  readonly text: string;
  readonly n: number;

  constructor(text: string) {
    this.text = text;
    this.n = text.length;
  }

  skipSpaceAndComments() {
    while (this.i < this.n) {
      const c = this.text[this.i];
      if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v") {
        this.i += 1;
        continue;
      }
      if (c === "\\" && (this.text[this.i + 1] === "\n" || this.text[this.i + 1] === "\r")) {
        this.i += 2;
        if (this.text[this.i - 1] === "\r" && this.text[this.i] === "\n") this.i += 1;
        continue;
      }
      if (c === "#") {
        while (this.i < this.n && this.text[this.i] !== "\n" && this.text[this.i] !== "\r") this.i += 1;
        continue;
      }
      return;
    }
  }

  private rawPrefix(at: number) {
    let start = at;
    while (start > 0 && /[rRuUbBfF]/u.test(this.text[start - 1] ?? "")) start -= 1;
    if (start === at) return false;
    if (start > 0 && /[A-Za-z0-9_]/u.test(this.text[start - 1] ?? "")) return false;
    return /r/iu.test(this.text.slice(start, at));
  }

  private decodeEscape(raw: boolean) {
    if (this.i >= this.n) return "\\";
    const next = this.text[this.i] ?? "";
    this.i += 1;
    if (raw) {
      if (next === "\r" && this.text[this.i] === "\n") {
        this.i += 1;
        return "\\\r\n";
      }
      return `\\${next}`;
    }
    if (next === "\n") return "";
    if (next === "\r") {
      if (this.text[this.i] === "\n") this.i += 1;
      return "";
    }
    if (next === "n") return "\n";
    if (next === "r") return "\r";
    if (next === "t") return "\t";
    if (next === "a") return "\u0007";
    if (next === "b") return "\b";
    if (next === "f") return "\f";
    if (next === "v") return "\v";
    if (next === "\\" || next === "'" || next === '"') return next;
    if (next === "x" || next === "u" || next === "U") {
      const width = next === "x" ? 2 : next === "u" ? 4 : 8;
      const digits = this.text.slice(this.i, this.i + width);
      if (digits.length === width && /^[0-9a-fA-F]+$/u.test(digits)) {
        const code = Number.parseInt(digits, 16);
        if (code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)) {
          this.i += width;
          return String.fromCodePoint(code);
        }
      }
      return `\\${next}`;
    }
    if (next >= "0" && next <= "7") {
      let digits = next;
      while (digits.length < 3 && this.i < this.n && (this.text[this.i] ?? "") >= "0" && (this.text[this.i] ?? "") <= "7") {
        digits += this.text[this.i];
        this.i += 1;
      }
      return String.fromCharCode(Number.parseInt(digits, 8));
    }
    return `\\${next}`;
  }

  private readString(): string | null {
    const quote = this.text[this.i];
    if (!isQuote(quote)) return null;
    const raw = this.rawPrefix(this.i);
    const triple = this.text.startsWith(quote.repeat(3), this.i);
    const delimiter = triple ? quote.repeat(3) : quote;
    this.i += delimiter.length;
    let value = "";
    while (this.i < this.n) {
      const c = this.text[this.i] ?? "";
      if (c === "\\") {
        this.i += 1;
        value += this.decodeEscape(raw);
        continue;
      }
      if (this.text.startsWith(delimiter, this.i)) {
        this.i += delimiter.length;
        return value;
      }
      if (!triple && (c === "\n" || c === "\r")) return null;
      value += c;
      this.i += 1;
    }
    return null;
  }

  readConcatenatedString(): string | null {
    const firstQuote = this.stringAt(this.i);
    if (firstQuote === null) return null;
    this.i = firstQuote;
    const first = this.readString();
    if (first === null) return null;
    let value = first;
    while (this.i < this.n) {
      const mark = this.i;
      this.skipSpaceAndComments();
      const nextQuote = this.stringAt(this.i);
      if (nextQuote === null) {
        this.i = mark;
        return value;
      }
      this.i = nextQuote;
      const next = this.readString();
      if (next === null) return value;
      value += next;
    }
    return value;
  }

  private skipOneValue(): boolean {
    this.skipSpaceAndComments();
    if (this.i >= this.n) return false;
    const start = this.text[this.i];
    if (start === "," || start === "]" || start === "}" || start === ")") return false;
    if (this.stringAt(this.i) !== null) {
      this.readConcatenatedString();
      return true;
    }
    if (start === "[" || start === "{" || start === "(") {
      const closing = start === "[" ? "]" : start === "{" ? "}" : ")";
      this.i += 1;
      while (this.i < this.n) {
        this.skipSpaceAndComments();
        if (this.i >= this.n) return false;
        if (this.text[this.i] === closing) {
          this.i += 1;
          return true;
        }
        if (this.text[this.i] === ",") {
          this.i += 1;
          continue;
        }
        if (!this.skipOneValue()) return false;
      }
      return false;
    }
    if (/[A-Za-z0-9_]/u.test(start ?? "")) {
      while (this.i < this.n && /[A-Za-z0-9_]/u.test(this.text[this.i] ?? "")) this.i += 1;
      return true;
    }
    this.i += 1;
    return true;
  }

  private stringAt(at: number): number | null {
    let j = at;
    if (j > 0 && /[A-Za-z0-9_]/u.test(this.text[j - 1] ?? "")) return null;
    while (j < this.n && /[rRuUbBfF]/u.test(this.text[j] ?? "")) j += 1;
    return isQuote(this.text[j]) ? j : null;
  }

  private readOneString(): GypLiteral {
    const quote = this.stringAt(this.i);
    if (quote === null) return unresolvedLiteral;
    this.i = quote;
    const value = this.readString();
    return value === null ? unresolvedLiteral : { kind: "string", value };
  }

  private consumeOperator() {
    while (this.i < this.n && isOperatorChar(this.text[this.i])) this.i += 1;
  }

  private consumeTrailers() {
    while (this.i < this.n) {
      const mark = this.i;
      this.skipSpaceAndComments();
      if (this.text[this.i] === "(") {
        this.readDelimited(")", "tuple");
        continue;
      }
      if (this.text[this.i] === "[") {
        this.readDelimited("]", "list");
        continue;
      }
      if (this.text[this.i] === ".") {
        this.i += 1;
        this.skipSpaceAndComments();
        while (this.i < this.n && /[A-Za-z0-9_]/u.test(this.text[this.i] ?? "")) this.i += 1;
        continue;
      }
      this.i = mark;
      return;
    }
  }

  private readAtom(): GypLiteral {
    this.skipSpaceAndComments();
    if (this.i >= this.n) return unresolvedLiteral;
    if (this.stringAt(this.i) !== null) return this.readOneString();
    if (this.text[this.i] === "(") return this.readDelimited(")", "tuple");
    if (this.text[this.i] === "[") return this.readDelimited("]", "list");
    if (this.text[this.i] === "{") {
      this.skipOneValue();
      return unresolvedLiteral;
    }
    if (/[A-Za-z_]/u.test(this.text[this.i] ?? "")) {
      while (this.i < this.n && /[A-Za-z0-9_]/u.test(this.text[this.i] ?? "")) this.i += 1;
      this.consumeTrailers();
      return unresolvedLiteral;
    }
    if (/[0-9]/u.test(this.text[this.i] ?? "")) {
      while (this.i < this.n && /[0-9A-Za-z_.]/u.test(this.text[this.i] ?? "")) this.i += 1;
      this.consumeTrailers();
      return unresolvedLiteral;
    }
    if (isOperatorChar(this.text[this.i])) {
      this.consumeOperator();
      this.readAtom();
      return unresolvedLiteral;
    }
    this.i += 1;
    return unresolvedLiteral;
  }

  readExpr(): GypLiteral {
    this.skipSpaceAndComments();
    const start = this.i;
    let value = this.readAtom();
    if (this.i === start && this.i < this.n) this.i += 1;
    while (this.i < this.n) {
      const before = this.i;
      this.skipSpaceAndComments();
      if (this.i >= this.n) return value;
      if (value.kind === "string" && this.stringAt(this.i) !== null) {
        const next = this.readOneString();
        value = next.kind === "string" && value.kind === "string" ? { kind: "string", value: value.value + next.value } : unresolvedLiteral;
        continue;
      }
      const char = this.text[this.i];
      if (char === "(" || char === "[" || char === ".") {
        value = unresolvedLiteral;
        if (char === "(") this.readDelimited(")", "tuple");
        else if (char === "[") this.readDelimited("]", "list");
        else this.i += 1;
        if (this.i === before) return unresolvedLiteral;
        continue;
      }
      if (isOperatorChar(char)) {
        value = unresolvedLiteral;
        this.consumeOperator();
        if (this.i === before) return unresolvedLiteral;
        continue;
      }
      if (value.kind !== "string" && startsAtom(char)) {
        value = unresolvedLiteral;
        this.readAtom();
        if (this.i === before) return unresolvedLiteral;
        continue;
      }
      if (char !== undefined && /[A-Za-z_]/u.test(char)) {
        value = unresolvedLiteral;
        while (this.i < this.n && /[A-Za-z0-9_]/u.test(this.text[this.i] ?? "")) this.i += 1;
        if (this.i === before) return unresolvedLiteral;
        continue;
      }
      this.i = before;
      return value;
    }
    return value;
  }

  private readDelimited(closing: ")" | "]", kind: "tuple" | "list"): GypLiteral {
    this.i += 1;
    const items: GypLiteral[] = [];
    let comma = false;
    while (this.i < this.n) {
      this.skipSpaceAndComments();
      if (this.i >= this.n) return unresolvedLiteral;
      if (this.text[this.i] === closing) {
        this.i += 1;
        if (kind === "tuple" && !comma && items.length === 1) return items[0] ?? unresolvedLiteral;
        if (kind === "tuple" && !comma && items.length === 0) return { kind: "tuple", items: [] };
        if (comma && items.length === 0) return unresolvedLiteral;
        return { kind, items };
      }
      if (this.text[this.i] === ",") {
        comma = true;
        this.i += 1;
        continue;
      }
      const before = this.i;
      items.push(this.readExpr());
      if (this.i === before) this.i += 1;
    }
    return unresolvedLiteral;
  }
}

/** @throws {never} */
function gypIncludeSpecifiers(text: string): { paths: string[]; unresolved: boolean } {
  const paths: string[] = [];
  let unresolved = false;
  const reader = new GypReader(text);
  while (reader.i < reader.n) {
    reader.skipSpaceAndComments();
    if (reader.i >= reader.n) break;
    const beforeKey = reader.i;
    const key = reader.readConcatenatedString();
    if (key === null) {
      if (reader.i === beforeKey) reader.i += 1;
      continue;
    }
    if (key !== "includes") continue;
    const afterKey = reader.i;
    reader.skipSpaceAndComments();
    if (reader.text[reader.i] !== ":") {
      reader.i = afterKey;
      continue;
    }
    reader.i += 1;
    if (collectGypValue(reader.readExpr(), paths)) unresolved = true;
  }
  return { paths, unresolved };
}

/** @throws {never} */
function resolveBuildInclude(fromFile: string, specifier: string): string | null {
  const include = specifier.replaceAll("\\", "/").trim();
  if (include === "" || include.startsWith("/") || include.includes(":") || include.includes("\0") || /[<>|?*]/u.test(include)) return null;
  const directory = fromFile.includes("/") ? fromFile.slice(0, fromFile.lastIndexOf("/") + 1) : "";
  const normalized: string[] = [];
  for (const part of `${directory}${include}`.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (normalized.length === 0) return null;
      normalized.pop();
      continue;
    }
    normalized.push(part);
  }
  return normalized.length === 0 ? null : normalized.join("/");
}

/** @throws {never} */
export function gypIncludedPaths(files: ReadonlyArray<ScanInputFile>): { included: ReadonlySet<string>; unacquired: string[] } {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const included = new Set<string>();
  const unacquired = new Set<string>();
  const seen = new Set<string>();
  const queue = files.filter((file) => GYP_SOURCE.test(file.path)).map((file) => file.path);
  while (queue.length > 0) {
    const path = queue.pop();
    if (path === undefined || seen.has(path)) continue;
    seen.add(path);
    const file = byPath.get(path);
    if (!file) continue;
    const text = decodeText(file.bytes);
    if (text === null) continue;
    const includes = gypIncludeSpecifiers(text);
    if (includes.unresolved) unacquired.add("GYP include not acquired: unresolved");
    for (const specifier of includes.paths) {
      const resolved = resolveBuildInclude(path, specifier);
      if (resolved !== null && byPath.has(resolved)) {
        if (seen.has(resolved)) continue;
        included.add(resolved);
        queue.push(resolved);
        continue;
      }
      unacquired.add(`GYP include not acquired: ${specifier.slice(0, 500)}`);
    }
  }
  return { included, unacquired: [...unacquired].sort() };
}

/** @throws {never} */
function readCmakeBracket(text: string, start: number): { readonly value: string; readonly next: number } | null {
  if (text[start] !== "[") return null;
  let equals = 0;
  while (text[start + 1 + equals] === "=") equals += 1;
  if (text[start + 1 + equals] !== "[") return null;
  const openLen = 2 + equals;
  const close = `]${"=".repeat(equals)}]`;
  const end = text.indexOf(close, start + openLen);
  if (end < 0) return { value: "", next: text.length };
  let innerStart = start + openLen;
  if (text[innerStart] === "\r" && text[innerStart + 1] === "\n") innerStart += 2;
  else if (text[innerStart] === "\n") innerStart += 1;
  return { value: text.slice(innerStart, end), next: end + close.length };
}

/** @throws {never} */
function cmakeBracketEnd(text: string, start: number): number {
  const bracket = readCmakeBracket(text, start);
  return bracket === null ? -1 : bracket.next;
}

/** @throws {never} */
function skipCmakeSpaceAndComments(text: string, start: number): number {
  let i = start;
  while (i < text.length) {
    const c = text[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v") {
      i += 1;
      continue;
    }
    if (c === "#") {
      const bracketEnd = cmakeBracketEnd(text, i + 1);
      if (bracketEnd >= 0) {
        i = bracketEnd;
        continue;
      }
      const newline = text.indexOf("\n", i + 1);
      i = newline < 0 ? text.length : newline + 1;
      continue;
    }
    return i;
  }
  return i;
}

/** @throws {never} */
function readCmakeQuoted(text: string, start: number): { readonly value: string; readonly next: number } {
  let i = start + 1;
  let value = "";
  while (i < text.length) {
    const c = text[i] ?? "";
    if (c === '"') return { value, next: i + 1 };
    if (c === "\\") {
      const next = text[i + 1];
      if (next === undefined) return { value: `${value}\\`, next: i + 1 };
      if (next === "\n") {
        i += 2;
        continue;
      }
      if (next === "\r") {
        i += text[i + 2] === "\n" ? 3 : 2;
        continue;
      }
      value += next === "n" ? "\n" : next === "r" ? "\r" : next === "t" ? "\t" : next;
      i += 2;
      continue;
    }
    value += c;
    i += 1;
  }
  return { value, next: i };
}

/** @throws {never} */
function cmakeIncludeSpecifiers(text: string): string[] {
  const specifiers: string[] = [];
  let i = 0;
  while (i < text.length) {
    i = skipCmakeSpaceAndComments(text, i);
    if (i >= text.length) break;
    const c = text[i] ?? "";
    if (c === '"') {
      i = readCmakeQuoted(text, i).next;
      continue;
    }
    if (c === "[") {
      const bracketEnd = cmakeBracketEnd(text, i);
      if (bracketEnd >= 0) {
        i = bracketEnd;
        continue;
      }
    }
    if (/[A-Za-z_]/u.test(c)) {
      const start = i;
      while (i < text.length && /[A-Za-z0-9_]/u.test(text[i] ?? "")) i += 1;
      const preceded = start > 0 && /[A-Za-z0-9_-]/u.test(text[start - 1] ?? "");
      if (!preceded && text.slice(start, i).toLowerCase() === "include") {
        let open = i;
        while (open < text.length && (text[open] === " " || text[open] === "\t" || text[open] === "\r")) open += 1;
        if (text[open] === "(") {
          const argStart = skipCmakeSpaceAndComments(text, open + 1);
          if (argStart < text.length && text[argStart] !== ")") {
            if (text[argStart] === '"') {
              const quoted = readCmakeQuoted(text, argStart);
              if (quoted.value !== "") specifiers.push(quoted.value);
              i = quoted.next;
              continue;
            }
            if (text[argStart] === "[") {
              const bracket = readCmakeBracket(text, argStart);
              if (bracket !== null) {
                if (bracket.value !== "") specifiers.push(bracket.value);
                i = bracket.next;
                continue;
              }
            }
            let argEnd = argStart;
            let value = "";
            while (argEnd < text.length && !/[\s()"#]/u.test(text[argEnd] ?? "")) {
              if (text[argEnd] === "\\" && argEnd + 1 < text.length) {
                value += text[argEnd + 1];
                argEnd += 2;
                continue;
              }
              value += text[argEnd];
              argEnd += 1;
            }
            if (value !== "") specifiers.push(value);
            i = argEnd;
            continue;
          }
          i = open + 1;
          continue;
        }
      }
      continue;
    }
    i += 1;
  }
  return specifiers;
}

/** @throws {never} */
export function cmakeIncludedPaths(files: ReadonlyArray<ScanInputFile>): ReadonlySet<string> {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const included = new Set<string>();
  const seen = new Set<string>();
  const queue = files.filter((file) => CMAKE_SOURCE.test(file.path)).map((file) => file.path);
  while (queue.length > 0) {
    const path = queue.pop();
    if (path === undefined || seen.has(path)) continue;
    seen.add(path);
    const file = byPath.get(path);
    if (!file) continue;
    const text = decodeText(file.bytes);
    if (text === null) continue;
    for (const specifier of cmakeIncludeSpecifiers(text)) {
      const resolved = resolveBuildInclude(path, specifier);
      if (resolved === null || !byPath.has(resolved) || seen.has(resolved)) continue;
      included.add(resolved);
      queue.push(resolved);
    }
  }
  return included;
}

type PremakeCall = "include" | "dofile" | "dofileopt";

/** @throws {never} */
function luaLongBracket(text: string, start: number): { readonly level: number; readonly contentStart: number } | null {
  if (text[start] !== "[") return null;
  let level = 0;
  while (text[start + 1 + level] === "=") level += 1;
  if (text[start + 1 + level] !== "[") return null;
  return { level, contentStart: start + level + 2 };
}

/** @throws {never} */
function readLuaLongString(text: string, start: number): { readonly value: string; readonly next: number } | null {
  const bracket = luaLongBracket(text, start);
  if (bracket === null) return null;
  const close = `]${"=".repeat(bracket.level)}]`;
  const end = text.indexOf(close, bracket.contentStart);
  if (end < 0) return { value: text.slice(bracket.contentStart), next: text.length };
  let valueStart = bracket.contentStart;
  if (text[valueStart] === "\r" && text[valueStart + 1] === "\n") valueStart += 2;
  else if (text[valueStart] === "\n" || text[valueStart] === "\r") valueStart += 1;
  return { value: text.slice(valueStart, end), next: end + close.length };
}

/** @throws {never} */
function readLuaQuoted(text: string, start: number): { readonly value: string; readonly next: number } {
  const quote = text[start] ?? "";
  let i = start + 1;
  let value = "";
  while (i < text.length) {
    const c = text[i] ?? "";
    if (c === quote) return { value, next: i + 1 };
    if (c === "\n" || c === "\r") return { value, next: i };
    if (c !== "\\") {
      value += c;
      i += 1;
      continue;
    }
    const next = text[i + 1];
    if (next === undefined) return { value: `${value}\\`, next: i + 1 };
    i += 2;
    if (next === "\n" || next === "\r") {
      if (next === "\r" && text[i] === "\n") i += 1;
      value += "\n";
    } else if (next === "z") {
      while (i < text.length && /\s/u.test(text[i] ?? "")) i += 1;
    } else if (next === "x") {
      const digits = text.slice(i, i + 2);
      if (/^[0-9a-fA-F]{2}$/u.test(digits)) {
        value += String.fromCharCode(Number.parseInt(digits, 16));
        i += 2;
      } else value += "x";
    } else if (next === "u" && text[i] === "{") {
      const close = text.indexOf("}", i + 1);
      const digits = close < 0 ? "" : text.slice(i + 1, close);
      const code = /^[0-9a-fA-F]+$/u.test(digits) ? Number.parseInt(digits, 16) : -1;
      if (code >= 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)) {
        value += String.fromCodePoint(code);
        i = close + 1;
      } else value += "u";
    } else if (next >= "0" && next <= "9") {
      let digits = next;
      while (digits.length < 3 && (text[i] ?? "") >= "0" && (text[i] ?? "") <= "9") {
        digits += text[i];
        i += 1;
      }
      value += String.fromCharCode(Number.parseInt(digits, 10) % 256);
    } else {
      value += next === "a" ? "\u0007" : next === "b" ? "\b" : next === "f" ? "\f" : next === "n" ? "\n" : next === "r" ? "\r" : next === "t" ? "\t" : next === "v" ? "\v" : next;
    }
  }
  return { value, next: i };
}

/** @throws {never} */
function readLuaString(text: string, start: number): { readonly value: string; readonly next: number } | null {
  if (text[start] === '"' || text[start] === "'") return readLuaQuoted(text, start);
  return readLuaLongString(text, start);
}

/** @throws {never} */
function skipLuaSpaceAndComments(text: string, start: number): number {
  let i = start;
  while (i < text.length) {
    const c = text[i] ?? "";
    if (/\s/u.test(c)) {
      i += 1;
      continue;
    }
    if (c === "-" && text[i + 1] === "-") {
      const long = readLuaLongString(text, i + 2);
      if (long !== null) {
        i = long.next;
        continue;
      }
      const newline = text.indexOf("\n", i + 2);
      i = newline < 0 ? text.length : newline + 1;
      continue;
    }
    return i;
  }
  return i;
}

/** @throws {never} */
function readLuaStringExpr(text: string, start: number): { readonly value: string; readonly next: number } | null {
  const first = readLuaString(text, start);
  if (first === null) return null;
  let value = first.value;
  let i = first.next;
  while (true) {
    const mark = skipLuaSpaceAndComments(text, i);
    if (text[mark] !== "." || text[mark + 1] !== "." || text[mark + 2] === ".") return { value, next: i };
    const operandStart = skipLuaSpaceAndComments(text, mark + 2);
    const operand = readLuaString(text, operandStart);
    if (operand === null) return null;
    value += operand.value;
    i = operand.next;
  }
}

/** @throws {never} */
function premakeCallSpecifiers(text: string, call: PremakeCall, start: number): { readonly values: string[]; readonly next: number } | null {
  const argStart = skipLuaSpaceAndComments(text, start);
  if (text[argStart] === "(") {
    // A literal wrapped in redundant parentheses, dofile(("x")), is
    // still a literal include; unwrap them, but require every opening
    // paren to close right after the literal so a non-literal or
    // concatenated expression is still refused.
    let inner = skipLuaSpaceAndComments(text, argStart + 1);
    let redundant = 0;
    while (text[inner] === "(") {
      redundant += 1;
      inner = skipLuaSpaceAndComments(text, inner + 1);
    }
    if (call === "dofileopt" && text[inner] === "{") return readLuaStringTable(text, inner);
    const expr = readLuaStringExpr(text, inner);
    if (expr === null) return null;
    let after = skipLuaSpaceAndComments(text, expr.next);
    for (let closed = 0; closed < redundant; closed += 1) {
      if (text[after] !== ")") return null;
      after = skipLuaSpaceAndComments(text, after + 1);
    }
    if (text[after] !== ")" && text[after] !== ",") return null;
    return { values: [expr.value], next: expr.next };
  }
  if (call === "dofileopt" && text[argStart] === "{") return readLuaStringTable(text, argStart);
  const bare = readLuaString(text, argStart);
  if (bare === null) return null;
  return { values: [bare.value], next: bare.next };
}

/** @throws {never} */
function readLuaStringTable(text: string, start: number): { readonly values: string[]; readonly next: number } | null {
  const values: string[] = [];
  let i = start + 1;
  while (i < text.length) {
    i = skipLuaSpaceAndComments(text, i);
    if (text[i] === "}") return { values, next: i + 1 };
    if (text[i] === "," || text[i] === ";") {
      i += 1;
      continue;
    }
    const expr = readLuaStringExpr(text, i);
    if (expr === null) return null;
    values.push(expr.value);
    i = expr.next;
  }
  return null;
}

/** @throws {never} */
function premakeIncludeSpecifiers(text: string): Array<{ readonly call: PremakeCall; readonly value: string }> {
  const specifiers: Array<{ readonly call: PremakeCall; readonly value: string }> = [];
  let i = 0;
  while (i < text.length) {
    i = skipLuaSpaceAndComments(text, i);
    if (i >= text.length) break;
    const c = text[i] ?? "";
    if (c === '"' || c === "'" || (c === "[" && luaLongBracket(text, i) !== null)) {
      i = readLuaString(text, i)?.next ?? i + 1;
      continue;
    }
    if (/[A-Za-z_]/u.test(c)) {
      const nameStart = i;
      while (i < text.length && /[A-Za-z0-9_]/u.test(text[i] ?? "")) i += 1;
      const name = text.slice(nameStart, i);
      if (name !== "include" && name !== "dofile" && name !== "dofileopt") continue;
      let before = nameStart - 1;
      while (before >= 0 && /\s/u.test(text[before] ?? "")) before -= 1;
      if (text[before] === ":" || (text[before] === "." && text[before - 1] !== ".")) continue;
      const parsed = premakeCallSpecifiers(text, name, i);
      if (parsed === null) continue;
      for (const value of parsed.values) if (value !== "") specifiers.push({ call: name, value });
      i = parsed.next;
      continue;
    }
    i += 1;
  }
  return specifiers;
}

/** @throws {never} */
export function premakeIncludedPaths(files: ReadonlyArray<ScanInputFile>): ReadonlySet<string> {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const included = new Set<string>();
  const seen = new Set<string>();
  const queue = files.filter((file) => PREMAKE_SOURCE.test(file.path)).map((file) => file.path);
  while (queue.length > 0) {
    const path = queue.pop();
    if (path === undefined || seen.has(path)) continue;
    seen.add(path);
    const file = byPath.get(path);
    if (!file) continue;
    const text = decodeText(file.bytes);
    if (text === null) continue;
    for (const specifier of premakeIncludeSpecifiers(text)) {
      const resolved = resolveBuildInclude(path, specifier.value);
      if (resolved === null) continue;
      const candidates =
        specifier.call === "include"
          ? [resolved, `${resolved}/premake5.lua`, `${resolved}/premake4.lua`]
          : specifier.call === "dofileopt"
            ? [resolved, `${resolved}.lua`]
            : [resolved];
      for (const candidate of candidates) {
        if (!byPath.has(candidate)) continue;
        included.add(candidate);
        if (!seen.has(candidate)) queue.push(candidate);
      }
    }
  }
  return included;
}
