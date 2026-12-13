// spec/designSystem/index.md, "Story: Name every color by what it does"
import { expect, test } from "vitest"
import { designSystem } from "../eslint.ts"
import type { Tokens } from "../tokens.ts"

const tokens = {
  color: { light: { primary: "oklch(0.5 0.1 200)" } },
  rounded: {},
  shadow: {},
  dropShadow: {},
  font: { sans: "sans-serif" },
  text: {},
  weight: {},
  leading: {},
  tracking: {},
  z: {},
} as unknown as Tokens

test('a color word inside url(...) is a reference, not a literal color (spec/designSystem/index.md, "Story: Name every color by what it does")', () => {
  const [, config] = designSystem({ tailwind: {}, tokens, entryPoint: "" })
  const rule = config.plugins["design-system"].rules["no-literal-colors"]
  const reports: object[] = []
  const visitors = rule.create({ sourceCode: { getAllComments: () => [] }, report: (problem) => reports.push(problem) })
  const background = (value: string) => visitors.Literal({ type: "Literal", value, parent: { type: "Property", key: { name: "background" } } })
  background("url(red.png)")
  background("url(/img/white.jpg)")
  expect(reports).toEqual([])
  background("red")
  background("linear-gradient(red, blue)")
  background("url(\"data:image/svg+xml,<svg fill='red'></svg>\")")
  background("url(data:image/svg+xml,<svg fill='%23f00'></svg>)")
  expect(reports).toHaveLength(4)
})
