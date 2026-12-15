import { expect, test } from "vitest"
import { syncDoc } from "../generate.ts"
import type { Tokens } from "../tokens.ts"

const tokens = {
  color: { light: { primary: "oklch(0.5 0.1 20)" }, dark: {} },
  motion: { duration: {}, ease: {} },
} as unknown as Tokens

test("syncDoc finds the token table when the end marker is mentioned in prose before it", () => {
  const doc = [
    "The table sits between the markers; the closing one is <!-- tokens:end -->.",
    "<!-- tokens:start -->",
    "stale",
    "<!-- tokens:end -->",
    "tail",
    "",
  ].join("\n")
  const synced = syncDoc(doc, tokens)
  expect(synced).toContain("The table sits between the markers")
  expect(synced).toContain("`primary`")
  expect(synced).not.toContain("stale")
  expect(synced.endsWith("<!-- tokens:end -->\ntail\n")).toBe(true)
  expect(() => syncDoc("<!-- tokens:start --> only", tokens)).toThrow("design.md needs")
})

test("syncDoc leaves prose mentioning both markers untouched", () => {
  const doc = [
    "Markers: <!-- tokens:start --> and <!-- tokens:end --> explained.",
    "<!-- tokens:start -->",
    "stale",
    "<!-- tokens:end -->",
    "tail",
    "",
  ].join("\n")
  const synced = syncDoc(doc, tokens)
  expect(synced.startsWith("Markers: <!-- tokens:start --> and <!-- tokens:end --> explained.\n")).toBe(true)
  expect(synced).toContain("`primary`")
  expect(synced).not.toContain("stale")
  expect(synced.endsWith("<!-- tokens:end -->\ntail\n")).toBe(true)
})
