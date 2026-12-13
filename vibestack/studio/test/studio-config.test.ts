// spec/index.md, "Story: Preview the app"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { readStudioConfig } from "../src/preview.ts"

test('an empty studio block falls through to the package.json studio overrides (spec/index.md, "Story: Preview the app")', () => {
  const root = mkdtempSync(join(tmpdir(), "studio-config-"))
  try {
    writeFileSync(join(root, "vibestack.json"), JSON.stringify({ studio: {} }))
    writeFileSync(join(root, "package.json"), JSON.stringify({ vibestack: { studio: { dev: "pnpm dev", components: false } } }))
    expect(readStudioConfig(root)).toEqual({ dev: "pnpm dev", components: false })
    writeFileSync(join(root, "vibestack.json"), JSON.stringify({ studio: { build: "pnpm build" } }))
    expect(readStudioConfig(root)).toEqual({ build: "pnpm build" })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
