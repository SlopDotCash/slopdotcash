// spec/slopbot/landedSize.md, "Generated, vendored, data and binary files are listed and never read"
import { type FileKind, countsAsSource } from "../../../gen/slopbot__landedSize.effect.vibe"

const generatedPath = /(^|\/)(node_modules|vendor|vendored|third_party|dist|out|gen|generated|__generated__|__snapshots__|\.next|target|coverage|\.yarn|Pods)\//iu
const lockFile = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|cargo\.lock|poetry\.lock|uv\.lock|pipfile\.lock|gemfile\.lock|composer\.lock|go\.sum|flake\.lock|podfile\.lock)$/iu
const generatedName = /(\.min\.(js|css)|\.map|\.snap|\.pb\.go|_pb2?\.(py|js|ts)|\.generated\.\w+|\.g\.dart|\.lock)$/iu
const dataName = /\.(json|jsonl|ndjson|csv|tsv|xml|svg|geojson|sql|txt|log|yaml|yml|hex|dat|parquet|patch|diff|html)$/iu

const reasons: Readonly<Record<FileKind, string>> = { SourceFile: "", LockFile: "lock file", GeneratedFile: "generated or vendored", DataFile: "large data file", BinaryFile: "binary" }

function kindOf(path: string, lines: number | undefined): FileKind {
  if (lines === undefined) return "BinaryFile"
  if (lockFile.test(path)) return "LockFile"
  if (generatedPath.test(path) || generatedName.test(path)) return "GeneratedFile"
  return dataName.test(path) ? "DataFile" : "SourceFile"
}

export function unreadReason(path: string, lines: number | undefined): string | undefined {
  const kind = kindOf(path, lines)
  return countsAsSource(kind, lines ?? 0) ? undefined : reasons[kind]
}

export interface Sized { readonly text: string }

export function packed<T extends Sized>(items: ReadonlyArray<T>, characters: number): ReadonlyArray<ReadonlyArray<T>> {
  const parts: T[][] = []
  let current: T[] = []
  let used = 0
  for (const item of items) {
    if (current.length > 0 && used + item.text.length > characters) {
      parts.push(current)
      current = []
      used = 0
    }
    current.push(item)
    used += item.text.length
  }
  return current.length > 0 ? [...parts, current] : parts
}

const cQuotedEscapes: Readonly<Record<string, number>> = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, '"': 34, "\\": 92 }

function decodeCQuotedPath(text: string): string | undefined {
  const bytes: number[] = []
  const encoder = new TextEncoder()
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index] ?? ""
    if (character !== "\\") {
      const whole = String.fromCodePoint(text.codePointAt(index) ?? 0)
      bytes.push(...encoder.encode(whole))
      index += whole.length - 1
      continue
    }
    const escaped = text[index + 1] ?? ""
    if (escaped >= "0" && escaped <= "7") {
      const octal = text.slice(index + 1, index + 4)
      if (!/^[0-7]{3}$/u.test(octal)) return undefined
      const value = Number.parseInt(octal, 8)
      if (value > 0o377) return undefined
      bytes.push(value)
      index += 3
      continue
    }
    const byte = cQuotedEscapes[escaped]
    if (byte === undefined) return undefined
    bytes.push(byte)
    index += 1
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes))
  } catch {
    return undefined
  }
}

function namedPath(header: string, marker: "+++" | "---"): string | undefined {
  const plain = (marker === "+++" ? /\n\+\+\+ b\/([^\t\n]*)/u : /\n--- a\/([^\t\n]*)/u).exec(header)?.[1]
  if (plain !== undefined) return plain
  const quoted = (marker === "+++" ? /\n\+\+\+ "b\/((?:\\.|[^"\\])*)"/u : /\n--- "a\/((?:\\.|[^"\\])*)"/u).exec(header)?.[1]
  return quoted === undefined ? undefined : decodeCQuotedPath(quoted)
}

export function patchesByPath(diff: string): ReadonlyMap<string, string> {
  const found = new Map<string, string>()
  for (const section of `\n${diff}`.split("\ndiff --git ").slice(1)) {
    const start = section.indexOf("\n@@ ")
    if (start < 0) continue
    const header = section.slice(0, start)
    const named = namedPath(header, "+++") ?? namedPath(header, "---")
    if (named === undefined) continue
    const earlier = found.get(named)
    found.set(named, earlier === undefined ? section.slice(start + 1) : `${earlier}\n${section.slice(start + 1)}`)
  }
  return found
}
