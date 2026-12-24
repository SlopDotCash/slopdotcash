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

function unquotedDiffPath(raw: string): string | undefined {
  if (!raw.startsWith('"')) return raw.startsWith("b/") || raw.startsWith("a/") ? raw.slice(2) : undefined
  const bytes: number[] = []
  const encoder = new TextEncoder()
  let i = 1
  while (i < raw.length - 1) {
    const char = String.fromCodePoint(raw.codePointAt(i) ?? 0)
    if (char !== "\\") {
      bytes.push(...encoder.encode(char))
      i += char.length
      continue
    }
    const next = raw[i + 1] ?? ""
    const escapes: Readonly<Record<string, number>> = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, "\\": 92, '"': 34 }
    if (next in escapes) {
      bytes.push(escapes[next] ?? 0)
      i += 2
      continue
    }
    const octal = raw.slice(i + 1, i + 4)
    if (!/^[0-7]{3}$/u.test(octal)) return undefined
    bytes.push(Number.parseInt(octal, 8))
    i += 4
  }
  const decoded = new TextDecoder().decode(new Uint8Array(bytes))
  return decoded.startsWith("b/") || decoded.startsWith("a/") ? decoded.slice(2) : undefined
}

export function patchesByPath(diff: string): ReadonlyMap<string, string> {
  const found = new Map<string, string>()
  for (const section of `\n${diff}`.split("\ndiff --git ").slice(1)) {
    const start = section.indexOf("\n@@ ")
    if (start < 0) continue
    const header = section.slice(0, start)
    const plus = /\n\+\+\+ ("(?:[^"\\]|\\.)*"|[^\t\n]*)/u.exec(header)?.[1]
    const minus = /\n--- ("(?:[^"\\]|\\.)*"|[^\t\n]*)/u.exec(header)?.[1]
    const named = (plus === undefined ? undefined : unquotedDiffPath(plus)) ?? (minus === undefined ? undefined : unquotedDiffPath(minus))
    if (named === undefined) continue
    const earlier = found.get(named)
    found.set(named, earlier === undefined ? section.slice(start + 1) : `${earlier}\n${section.slice(start + 1)}`)
  }
  return found
}
