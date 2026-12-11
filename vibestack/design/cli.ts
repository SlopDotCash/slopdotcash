#!/usr/bin/env node
import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { writeWhole } from "../run.ts"
import { buildTokenProject, checkTokenProject, loadTokens } from "./project.ts"
import { applyChanges } from "./tokens.ts"

const USAGE = "usage: cli.ts build | check [--nightly] | apply <changes.json> [--write]"

class CliUsageError extends Error {}

type ParsedCommand =
  | { command: "build" }
  | { command: "check" }
  | { command: "apply"; file: string; write: boolean }

function parseCommand(argv: string[]): ParsedCommand {
  const [command, ...rest] = argv
  if (command === "build" || command === "check") {
    let positionals: string[]
    try {
      ;({ positionals } = parseArgs({
        args: rest,
        options: command === "check" ? { nightly: { type: "boolean" } } : {},
        strict: true,
        allowPositionals: true,
      }))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new CliUsageError(`${message}\n${USAGE}`)
    }
    if (positionals.length > 0) {
      throw new CliUsageError(`unexpected argument: ${positionals[0]}\n${USAGE}`)
    }
    return { command }
  }
  if (command !== "apply") {
    throw new CliUsageError(USAGE)
  }
  let values: { write?: boolean }
  let positionals: string[]
  try {
    ;({ values, positionals } = parseArgs({
      args: rest,
      options: { write: { type: "boolean" } },
      strict: true,
      allowPositionals: true,
    }))
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new CliUsageError(`${message}\n${USAGE}`)
  }
  if (positionals.length === 0) {
    throw new CliUsageError(`missing changes file\n${USAGE}`)
  }
  if (positionals.length > 1) {
    throw new CliUsageError(`unexpected argument: ${positionals[1]}\n${USAGE}`)
  }
  const file = positionals[0]!
  if (file.trim().length === 0) {
    throw new CliUsageError(`changes file path cannot be blank\n${USAGE}`)
  }
  if (file.includes("\0")) {
    throw new CliUsageError(`invalid changes file path\n${USAGE}`)
  }
  return { command: "apply", file, write: values.write === true }
}

function readChangesFile(file: string): string {
  const flags = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0)
  let fd: number | undefined
  try {
    fd = openSync(file, flags)
    if (!fstatSync(fd).isFile()) {
      throw new CliUsageError(`changes file must be a regular file: ${file}`)
    }
    return readFileSync(fd, "utf8")
  } catch (error) {
    if (error instanceof CliUsageError) throw error
    const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code) : ""
    if (code === "ENOENT") {
      throw new CliUsageError(`changes file not found: ${file}`)
    }
    if (code === "ENOTDIR") {
      throw new CliUsageError(`invalid changes file path: ${file}`)
    }
    if (code === "EISDIR" || code === "ENXIO" || code === "ENODEV") {
      throw new CliUsageError(`changes file must be a regular file: ${file}`)
    }
    throw new CliUsageError(`cannot read changes file: ${file}`)
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

const directory = process.cwd()
try {
  const parsed = parseCommand(process.argv.slice(2))
  if (parsed.command === "build") {
    buildTokenProject(directory)
  } else if (parsed.command === "check") {
    const issues = checkTokenProject(directory)
    if (issues.length) throw new Error(issues.join("\n"))
  } else {
    const changes: unknown = JSON.parse(readChangesFile(parsed.file))
    const { tokens, diff } = applyChanges(loadTokens(directory), changes)
    console.log(diff)
    if (parsed.write) {
      writeWhole(join(directory, "tokens.json"), `${JSON.stringify(tokens, null, 2)}\n`)
      buildTokenProject(directory, tokens)
    } else console.log("Not written. Pass --write to apply.")
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = error instanceof CliUsageError ? 2 : 1
}
