import { expect, test } from "vitest"
import { colorNames, parseTokens } from "../tokens.ts"

const colors = Object.fromEntries(colorNames.map((name) => [name, "oklch(0.5 0.1 200)"]))
const base = { color: { light: colors, dark: colors }, radius: "0.5rem", font: { sans: "Inter", mono: "Mono" } }

test("a rounded token named for a derived radius is refused, a named radius beside them is not", () => {
  for (const name of ["sm", "md", "lg", "xl"])
    expect(() => parseTokens({ ...base, rounded: { [name]: "1rem" } }), name)
      .toThrow(`rounded.${name}: Tailwind's rounded- already takes ${name}`)
  expect(parseTokens({ ...base, rounded: { pill: "999px", xs: "2px" } }).rounded).toEqual({ pill: "999px", xs: "2px" })
})
