import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, test } from "vitest"
import { parseTokens } from "../tokens.ts"

const here = (file: string) => resolve(import.meta.dirname, file)
const dir = [here("../../../packages/design-system"), here("../../../../../template/packages/design-system"), here("../../../../../packages/design-system")].find((candidate) => existsSync(resolve(candidate, "tokens.json"))) ?? here("../../../packages/design-system")
const tokens = parseTokens(JSON.parse(readFileSync(resolve(dir, "tokens.json"), "utf8")))

test("an oklch lightness written as 1.0 parses, and above 1 still refuses", () => {
  const named = parseTokens({ ...tokens, color: { ...tokens.color, light: { ...tokens.color.light, brand: "oklch(1.0 0 0)" } } })
  expect(named.color.light.brand).toBe("oklch(1.0 0 0)")
  expect(() => parseTokens({ ...tokens, color: { ...tokens.color, light: { ...tokens.color.light, brand: "oklch(1.1 0 0)" } } })).toThrow(/expected oklch/)
})
