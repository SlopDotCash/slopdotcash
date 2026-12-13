import { expect, test } from "vitest"
import { applyChanges, parseTokens } from "../tokens.ts"

const light = {
  background: "oklch(1 0 0)", foreground: "oklch(0 0 0)", card: "oklch(1 0 0)", "card-foreground": "oklch(0 0 0)",
  popover: "oklch(1 0 0)", "popover-foreground": "oklch(0 0 0)", primary: "oklch(0.3 0 0)", "primary-foreground": "oklch(1 0 0)",
  secondary: "oklch(0.9 0 0)", "secondary-foreground": "oklch(0 0 0)", muted: "oklch(0.9 0 0)", "muted-foreground": "oklch(0.3 0 0)",
  accent: "oklch(0.9 0 0)", "accent-foreground": "oklch(0 0 0)", destructive: "oklch(0.3 0 0)", "destructive-foreground": "oklch(1 0 0)",
  border: "oklch(0.8 0 0)", input: "oklch(0.3 0 0)", ring: "oklch(0.3 0 0)", ok: "oklch(0.3 0 0)", warn: "oklch(0.3 0 0)", info: "oklch(0.3 0 0)",
}
const dark = Object.fromEntries(Object.entries(light).map(([name, value]) => [name,
  value === "oklch(1 0 0)" ? "oklch(0 0 0)" : value === "oklch(0 0 0)" ? "oklch(1 0 0)"
  : value === "oklch(0.9 0 0)" ? "oklch(0.2 0 0)" : value === "oklch(0.3 0 0)" ? "oklch(0.8 0 0)" : value]))
const tokens = parseTokens({ color: { light, dark }, radius: "0.5rem", font: { sans: "Inter", mono: "JetBrains Mono" } })

test("a batch changing one token twice is refused, and a single change still applies", () => {
  expect(() => applyChanges(tokens, [
    { path: "radius", value: "1rem", reason: "rounder" },
    { path: "radius", value: "2rem", reason: "rounder still" },
  ])).toThrow("duplicate token change: radius")
  const { tokens: next, diff } = applyChanges(tokens, [{ path: "radius", value: "1rem", reason: "rounder" }])
  expect(next.radius).toBe("1rem")
  expect(diff).toBe("# rounder\n- radius: 0.5rem\n+ radius: 1rem")
})
