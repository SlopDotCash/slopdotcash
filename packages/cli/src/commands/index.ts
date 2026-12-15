import { defineCommand, type RegisteredCommand } from "../runner.ts";
import { deployCommand } from "./deploy.ts";
import { deviceCommand } from "./device.ts";
import { prGateCommand } from "./prGate.ts";
import { publishSkillCommand } from "./publishSkill.ts";
import { reviewFundCommand } from "./reviewFund.ts";
import { seasonTableCommand } from "./seasonTable.ts";
import { statusCommand } from "./status.ts";
import { testFingerprintCommand } from "./testFingerprint.ts";
import { treasuryReportCommand } from "./treasuryReport.ts";
import { usdInvoiceCommand } from "./usdInvoice.ts";
import { verifyLiveCommand } from "./verifyLive.ts";

const emulateCommand = defineCommand({
  name: "emulate",
  summary: "Audit services, manage API emulators, verify parity or check local website twins",
  usage: "pnpm cli emulate <audit|status|capture|verify|start|stop|ps> [options] [--json] | pnpm cli emulate twins [site ...] [--run <name>] [--browse] [--tasks] [--json]",
  flags: {
    run: {
      kind: "string",
      description: "Synthetic run for website and API links",
    },
    browse: {
      kind: "boolean",
      description: "Exercise selected website twins in an isolated Puppeteer run",
    },
    tasks: {
      kind: "boolean",
      description: "Show browser practice prompts and progress for this run",
    },
    manifest: {
      kind: "string",
      description: "Path to emulator manifest (defaults to emulators/manifest.json)",
    },
    "strict-verified": {
      kind: "boolean",
      description: "Fail status if any emulator is unverified or stale",
    },
    service: {
      kind: "string",
      description: "Service name for capture, verify, start, stop or ps",
    },
    url: {
      kind: "string",
      description: "Live API URL for capture",
    },
    method: {
      kind: "string",
      description: "HTTP method for capture or verify",
    },
    header: {
      kind: "string",
      multiple: true,
      description: "HTTP header in Key: Value format for capture or verify",
    },
    body: {
      kind: "string",
      description: "JSON or text request body for capture or verify",
    },
    out: {
      kind: "string",
      description: "Output file path for redacted capture",
    },
    capture: {
      kind: "string",
      description: "Path to redacted real-API capture file for verify",
    },
    "emulator-url": {
      kind: "string",
      description: "Local emulator URL for verify",
    },
    path: {
      kind: "string",
      description: "Request path override on the emulator for verify",
    },
    "allow-extra-keys": {
      kind: "boolean",
      description: "Allow extra keys in emulator responses during verify",
    },
    "ignore-key": {
      kind: "string",
      multiple: true,
      description: "Response key to ignore during shape diffing",
    },
    timeout: {
      kind: "string",
      description: "Readiness or shutdown timeout in milliseconds for start or stop",
    },
  },
  run: async (args, ctx) => (await import("./emulate.ts")).runEmulate(args, ctx),
});

const qaCommand = defineCommand({
  name: "qa",
  summary: "Plan, run, record, or inspect cached story-driven QA over spec/**/*.md stories",
  usage: "pnpm cli qa <plan|run|record|status|clean> [options] [--json]",
  flags: {
    changed: {
      kind: "boolean",
      description: "Scope QA to stories affected by uncommitted or branch changes",
    },
    base: {
      kind: "string",
      description: "Base git ref for computing changed files",
    },
    story: {
      kind: "string",
      description: "Filter or select a story by id, slug, or title query",
    },
    all: {
      kind: "boolean",
      description: "Select every story regardless of changed files",
    },
    "no-cache": {
      kind: "boolean",
      description: "Run selected story tests without reusing cached QA receipts",
    },
    summary: {
      kind: "boolean",
      description: "Omit the full per-story list from qa plan, run, or status output",
    },
    status: {
      kind: "string",
      description: "Receipt status (pass or fail) for qa record",
    },
    evidence: {
      kind: "string",
      description: "Evidence bundle path for qa record",
    },
    note: {
      kind: "string",
      description: "Short note for qa record",
    },
    branch: {
      kind: "string",
      description: "Branch name override for QA receipts",
    },
  },
  run: async (args, ctx) => (await import("./qa.ts")).runQa(args, ctx),
});

export const commands: readonly RegisteredCommand[] = [
  statusCommand,
  deployCommand,
  deviceCommand,
  verifyLiveCommand,
  publishSkillCommand,
  testFingerprintCommand,
  prGateCommand,
  reviewFundCommand,
  treasuryReportCommand,
  usdInvoiceCommand,
  seasonTableCommand,
  emulateCommand,
  qaCommand,
];
