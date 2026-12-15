import { expect, test } from "vitest"
import { colorNames, parseTokens } from "../tokens.ts"

const colors = Object.fromEntries(colorNames.map((name) => [name, "oklch(0.5 0.1 10)"]))

test("a token key holding a dot is not a nested token path", () => {
  const nested = { color: { light: colors, dark: colors }, radius: "1rem", font: { sans: "a", mono: "b" } }
  expect(parseTokens(nested).radius).toBe("1rem")
  const flat = { "color.light": colors, "color.dark": colors, radius: "1rem", font: { sans: "a", mono: "b" } }
  expect(() => parseTokens(flat)).toThrow(/token key must not contain a dot/)
})
