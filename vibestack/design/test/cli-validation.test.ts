import { spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { expect, onTestFinished, test } from "vitest"

const here = (file: string) => resolve(import.meta.dirname, file)
const cliPath = here("../cli.ts")
const specPath = here("../../spec.ts")
const designDir = [
  here("../../../packages/design-system"),
  here("../../../../../template/packages/design-system"),
  here("../../../../../packages/design-system"),
].find((candidate) => existsSync(join(candidate, "tokens.json"))) ?? here("../../../packages/design-system")

const validChange = JSON.stringify([
  { path: "color.light.primary", value: "oklch(0.45 0.2 277)", reason: "deeper accent" },
])

function makeProject() {
  const dir = mkdtempSync(join(tmpdir(), "vibestack-design-cli-"))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  cpSync(join(designDir, "tokens.json"), join(dir, "tokens.json"))
  cpSync(join(designDir, "design.md"), join(dir, "design.md"))
  writeFileSync(join(dir, "changes.json"), validChange)
  return dir
}

function runCli(args: string[], cwd: string) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: "utf8",
    timeout: 15_000,
  })
}

test("rejects unknown options and single-dash flags across build, check, and apply without side effects", () => {
  const dir = makeProject()
  const beforeTokens = readFileSync(join(dir, "tokens.json"), "utf8")

  for (const args of [
    ["build", "--unknown"],
    ["build", "--write"],
    ["build", "-h"],
    ["check", "--unknown"],
    ["check", "--write"],
    ["check", "-x"],
    ["apply", "changes.json", "--writ"],
    ["apply", "--write=false", "changes.json"],
    ["apply", "-h"],
    ["apply", "-w"],
    ["apply", "--write", "-w"],
  ]) {
    const res = runCli(args, dir)
    expect(res.status, args.join(" ")).toBe(2)
    expect(res.stdout, args.join(" ")).toBe("")
    expect(res.stderr, args.join(" ")).not.toContain("ENOENT")
    expect(res.stderr, args.join(" ")).toMatch(/usage: cli\.ts/)
  }

  expect(existsSync(join(dir, "generated"))).toBe(false)
  expect(readFileSync(join(dir, "tokens.json"), "utf8")).toBe(beforeTokens)
})

test("rejects unexpected positionals and missing or blank changes file paths without side effects", () => {
  const dir = makeProject()
  const beforeTokens = readFileSync(join(dir, "tokens.json"), "utf8")
  writeFileSync(join(dir, "other.json"), validChange)
  writeFileSync(join(dir, "-dash.json"), validChange)

  for (const args of [
    [],
    ["unknown"],
    ["build", "extra"],
    ["build", "--", "extra"],
    ["check", "extra"],
    ["apply"],
    ["apply", "--write"],
    ["apply", ""],
    ["apply", "   "],
    ["apply", "changes.json", "other.json"],
    ["apply", "changes.json", "other.json", "--write"],
    ["apply", "--", "-dash.json", "--write"],
  ]) {
    const res = runCli(args, dir)
    expect(res.status, args.join(" ")).toBe(2)
    expect(res.stdout, args.join(" ")).toBe("")
    expect(res.stderr, args.join(" ")).toMatch(/usage: cli\.ts/)
  }

  expect(existsSync(join(dir, "generated"))).toBe(false)
  expect(readFileSync(join(dir, "tokens.json"), "utf8")).toBe(beforeTokens)
})

test("rejects directory, missing, and non-regular changes files with exit 2 without leaking host paths", () => {
  const dir = makeProject()

  const dirRes = runCli(["apply", "."], dir)
  expect(dirRes.status).toBe(2)
  expect(dirRes.stderr).toMatch(/regular file/i)
  expect(dirRes.stderr).not.toContain("EISDIR")
  expect(dirRes.stderr).not.toContain(dir)

  const missingRes = runCli(["apply", "missing.json"], dir)
  expect(missingRes.status).toBe(2)
  expect(missingRes.stderr).toMatch(/not found/i)
  expect(missingRes.stderr).not.toContain(dir)

  if (process.platform !== "win32") {
    const fifoName = "changes.fifo"
    const mk = spawnSync("mkfifo", [join(dir, fifoName)], { encoding: "utf8" })
    expect(mk.status).toBe(0)
    const fifoRes = runCli(["apply", fifoName], dir)
    expect(fifoRes.signal).toBeNull()
    expect(fifoRes.status).toBe(2)
    expect(fifoRes.stderr).toMatch(/regular file/i)
    expect(fifoRes.stderr).not.toContain(dir)
  }
})

test("preserves valid build, check, apply, trailing-space paths, and -- leading-dash filenames, and keeps exit 1 for runtime errors", () => {
  const dir = makeProject()
  const beforeTokens = readFileSync(join(dir, "tokens.json"), "utf8")

  expect(runCli(["build"], dir).status).toBe(0)
  expect(existsSync(join(dir, "generated/tokens.css"))).toBe(true)
  expect(existsSync(join(dir, "generated/theme.css"))).toBe(true)
  expect(runCli(["check"], dir).status).toBe(0)

  const dryRes = runCli(["apply", "changes.json"], dir)
  expect(dryRes.status).toBe(0)
  expect(dryRes.stdout).toContain("Not written. Pass --write to apply.")
  expect(readFileSync(join(dir, "tokens.json"), "utf8")).toBe(beforeTokens)

  writeFileSync(join(dir, "spaced changes.json "), validChange)
  const spacedRes = runCli(["apply", "spaced changes.json "], dir)
  expect(spacedRes.status).toBe(0)
  expect(spacedRes.stdout).toContain("oklch(0.45 0.2 277)")

  const writeBefore = runCli(["apply", "--write", "changes.json"], dir)
  expect(writeBefore.status).toBe(0)
  expect(readFileSync(join(dir, "tokens.json"), "utf8")).toContain("oklch(0.45 0.2 277)")
  expect(readFileSync(join(dir, "generated/tokens.css"), "utf8")).toContain("oklch(0.45 0.2 277)")

  const dashChange = JSON.stringify([
    { path: "color.light.primary", value: "oklch(0.42 0.2 277)", reason: "dash file" },
  ])
  writeFileSync(join(dir, "-dash-changes.json"), dashChange)
  const dashRes = runCli(["apply", "--write", "--", "-dash-changes.json"], dir)
  expect(dashRes.status).toBe(0)
  expect(readFileSync(join(dir, "tokens.json"), "utf8")).toContain("oklch(0.42 0.2 277)")

  writeFileSync(join(dir, "--double-dash.json"), validChange)
  const doubleDashRes = runCli(["apply", "--write", "--", "--double-dash.json"], dir)
  expect(doubleDashRes.status).toBe(0)
  expect(readFileSync(join(dir, "tokens.json"), "utf8")).toContain("oklch(0.45 0.2 277)")

  const writeAfter = runCli(["apply", "changes.json", "--write"], dir)
  expect(writeAfter.status).toBe(0)
  expect(readFileSync(join(dir, "tokens.json"), "utf8")).toContain("oklch(0.45 0.2 277)")

  writeFileSync(join(dir, "bad.json"), "{not-json")
  const badJsonRes = runCli(["apply", "bad.json"], dir)
  expect(badJsonRes.status).toBe(1)

  writeFileSync(join(dir, "bad-path.json"), JSON.stringify([{ path: "color.light.nope", value: "oklch(0.45 0.2 277)", reason: "bad" }]))
  const badPathRes = runCli(["apply", "bad-path.json"], dir)
  expect(badPathRes.status).toBe(1)

  writeFileSync(join(dir, "design.md"), "# stale\n")
  const staleCheckRes = runCli(["check"], dir)
  expect(staleCheckRes.status).toBe(1)
})

test("accepts the --nightly flag that pnpm all check -- --nightly forwards to check", () => {
  const dir = makeProject()
  expect(runCli(["build"], dir).status).toBe(0)

  const nightlyRes = runCli(["check", "--nightly"], dir)
  expect(nightlyRes.status).toBe(0)
  expect(nightlyRes.stderr).toBe("")

  expect(runCli(["build", "--nightly"], dir).status).toBe(2)

  writeFileSync(join(dir, "design.md"), "# stale\n")
  expect(runCli(["check", "--nightly"], dir).status).toBe(1)
})

test("rejects trailing-slash and non-canonical changes paths without modifying tokens.json", () => {
  const dir = makeProject()
  const beforeTokens = readFileSync(join(dir, "tokens.json"), "utf8")
  mkdirSync(join(dir, "subdir"))

  for (const args of [
    ["apply", "changes.json/", "--write"],
    ["apply", "--write", "changes.json/"],
    ["apply", "changes.json//", "--write"],
    ["apply", "changes.json/.", "--write"],
    ["apply", "changes.json/..", "--write"],
    ["apply", "missing/../changes.json", "--write"],
    ["apply", "subdir/", "--write"],
  ]) {
    const res = runCli(args, dir)
    expect(res.status, args.join(" ")).toBe(2)
    expect(res.stdout, args.join(" ")).toBe("")
    expect(res.stderr, args.join(" ")).not.toContain("ENOTDIR")
    expect(res.stderr, args.join(" ")).not.toContain("ENOENT")
    expect(res.stderr, args.join(" ")).not.toContain(dir)
  }

  const specRes = spawnSync(process.execPath, [specPath, "tokens", "apply", "changes.json/", "--write"], {
    cwd: dir,
    encoding: "utf8",
    timeout: 15_000,
  })
  expect(specRes.status).toBe(2)
  expect(specRes.stdout).toBe("")
  expect(specRes.stderr).not.toContain("ENOTDIR")
  expect(specRes.stderr).not.toContain(dir)

  if (process.platform !== "win32") {
    symlinkSync("changes.json", join(dir, "link.json"))
    symlinkSync("subdir", join(dir, "dirlink"))
    symlinkSync("does-not-exist.json", join(dir, "broken.json"))

    const linkRes = runCli(["apply", "link.json"], dir)
    expect(linkRes.status).toBe(0)
    expect(linkRes.stdout).toContain("oklch(0.45 0.2 277)")

    for (const badLink of ["link.json/", "dirlink", "dirlink/", "broken.json"]) {
      const res = runCli(["apply", badLink, "--write"], dir)
      expect(res.status, badLink).toBe(2)
      expect(res.stdout, badLink).toBe("")
      expect(res.stderr, badLink).not.toContain(dir)
    }
  }

  expect(existsSync(join(dir, "generated"))).toBe(false)
  expect(readFileSync(join(dir, "tokens.json"), "utf8")).toBe(beforeTokens)
})
