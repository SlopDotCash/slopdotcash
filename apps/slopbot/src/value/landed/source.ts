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

const quotedEscapes: Readonly<Record<string, number>> = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, "\\": 92 }

function unquotedPath(header: string, marker: string, prefix: string): string | undefined {
  const quoted = new RegExp(`\\n${marker} ("(?:[^"\\\\]|\\\\.)*")`, "u").exec(header)?.[1]
  if (quoted === undefined) return new RegExp(`\\n${marker} ${prefix}\/([^\\t\\n]*)`, "u").exec(header)?.[1]
  const bytes: number[] = []
  const inner = Array.from(quoted.slice(1, -1))
  for (let index = 0; index < inner.length; index += 1) {
    const character = inner[index] ?? ""
    if (character !== "\\") {
      for (const byte of new TextEncoder().encode(character)) bytes.push(byte)
      continue
    }
    const escaped = inner.slice(index + 1).join("")
    const octal = /^[0-7]{3}/u.exec(escaped)?.[0]
    if (octal !== undefined) {
      bytes.push(Number.parseInt(octal, 8))
      index += 3
      continue
    }
    const code = quotedEscapes[escaped[0] ?? ""]
    if (code === undefined) return undefined
    bytes.push(code)
    index += 1
  }
  const path = new TextDecoder().decode(new Uint8Array(bytes))
  return path.startsWith(`${prefix}/`) ? path.slice(prefix.length + 1) : undefined
}

export function patchesByPath(diff: string): ReadonlyMap<string, string> {
  const found = new Map<string, string>()
  for (const section of `\n${diff}`.split("\ndiff --git ").slice(1)) {
    const start = section.indexOf("\n@@ ")
    if (start < 0) continue
    const header = section.slice(0, start)
    const named = unquotedPath(header, "\\+\\+\\+", "b") ?? unquotedPath(header, "---", "a")
    if (named === undefined) continue
    const earlier = found.get(named)
    found.set(named, earlier === undefined ? section.slice(start + 1) : `${earlier}\n${section.slice(start + 1)}`)
  }
  return found
}
