import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { ResolvedOwnerConfig } from "../../config.ts";
import type { Model } from "../../gen.ts";
import { parseSpec, type Spec } from "../../parse.ts";
import type { Step } from "../../simulate.ts";
import { buildPythonEnv, pythonTarget, replayPythonBatch } from "../python.ts";
import type { EmitContext } from "../types.ts";
import {
  compileSpecsWithQuint,
  createTempTracker,
  makeTestMemory,
  makeTestOwnerConfig,
  writeEmittedFiles as writeFilesToGen,
} from "./_helpers.ts";

const STD_NUM_PATH = path.join(import.meta.dirname, "../../std/num.md");
const temps = createTempTracker();
const makeTempDir = temps.makeTempDir;

afterAll(() => temps.cleanup());

const makeMemory = makeTestMemory;

function defaultPythonOwner(dir = ""): ResolvedOwnerConfig {
  return makeTestOwnerConfig("python", "pyright", "pytest", {
    dir,
    faces: { effect: false, store: false, react: false, uniffi: false, hypothesis: true },
  });
}

async function compileSpecs(specs: Spec[]): Promise<Map<string, Model>> {
  return (await compileSpecsWithQuint(specs, makeTempDir("vs-py-qnt-"))).models;
}

function writeEmittedFiles(ownerDir: string, ctx: EmitContext): void {
  const res = pythonTarget.emitOwner(ctx);
  if (res instanceof Promise) throw new Error("expected synchronous emitOwner");
  writeFilesToGen(path.join(ownerDir, "gen"), res.files);
}

function runCommandAsync(
  cmd: string,
  args: readonly string[],
  options: { cwd: string; env?: NodeJS.ProcessEnv },
): Promise<{ status: number; stdout: string; stderr: string; missing?: boolean }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { ...options, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const missing = (err as NodeJS.ErrnoException).code === "ENOENT";
        const status = typeof err.code === "number" ? err.code : 1;
        resolve({ status, stdout: stdout ?? "", stderr: stderr ?? err.message, missing });
        return;
      }
      resolve({ status: 0, stdout: stdout ?? "", stderr: stderr ?? "" });
    });
  });
}

async function runPython(cwd: string, script: string): Promise<string> {
  const r = await runCommandAsync("python3", ["-c", script], {
    cwd,
    env: { ...process.env, PYTHONPATH: cwd, PYTHONDONTWRITEBYTECODE: "1" },
  });
  if (r.status !== 0) {
    throw new Error(`python3 failed (exit ${r.status}):\nSTDOUT:\n${r.stdout}\nSTDERR:\n${r.stderr}`);
  }
  return r.stdout;
}

async function runRuff(cwd: string, target = "gen"): Promise<void> {
  const r = await runCommandAsync("ruff", ["check", target], { cwd });
  if (r.status !== 0) {
    throw new Error(`ruff check failed (exit ${r.status}):\n${r.stdout}\n${r.stderr}`);
  }
}

describe("Mode-1 Python native emitter and TargetBackend", () => {
  it.concurrent("emits rich spec with numerics, maps, sets, lists, tagged sums, sender, output and passes ruff + replay + wire checks", async () => {
    const numSpec = parseSpec("", "spec/num.md", fs.readFileSync(STD_NUM_PATH, "utf8"));
    const ledgerMd = [
      "# Ledger",
      "",
      "## Rules",
      "",
      "### Types and state",
      "",
      "```quint",
      'import num.* from "./num"',
      "",
      "type Role = Customer | Admin",
      "type Action = Deposit({ note: str }) | Reset",
      "type Effect = Notify({ target: str }) | Audit",
      "type Ledger = {",
      "  balance: int,",
      "  wei: U256,",
      "  tags: Set[str],",
      "  history: List[int],",
      "  meta: str -> str,",
      "  last: Action,",
      "}",
      "type StepOut = { state: Ledger, out: List[Effect] }",
      "",
      'pure val initial: Ledger = { balance: 0, wei: 0, tags: Set("init"), history: List(0), meta: Map(), last: Reset }',
      "pure val MAX_U256_COPY: U256 = MAX_U256",
      "",
      "pure def divTrunc(a: int, b: int): int = a / b",
      "pure def modTrunc(a: int, b: int): int = a % b",
      "pure def validPositive(n: int): bool = n > 0",
      "pure def alwaysNonNeg(s: Ledger): bool = s.balance >= 0",
      "pure def canCredit(s: Ledger, amount: int, by: Role): bool = amount > 0 and by == Admin",
      "pure def credit(s: Ledger, amount: int, weiDelta: U256, tag: str, key: str, value: str, by: Role): StepOut = {",
      "  val nextBal = s.balance + amount",
      "  {",
      "    state: {",
      "      ...s,",
      "      balance: nextBal,",
      "      wei: s.wei + weiDelta,",
      "      tags: s.tags.union(Set(tag)),",
      "      history: s.history.append(nextBal),",
      "      meta: s.meta.put(key, value),",
      "      last: Deposit({ note: tag }),",
      "    },",
      "    out: List(Notify({ target: key })),",
      "  }",
      "}",
      "pure def describeAction(a: Action): str = match a {",
      '  | Deposit(d) => d.note',
      '  | Reset => "reset"',
      "}",
      "```",
      "",
    ].join("\n");
    const ledgerSpec = parseSpec("", "spec/ledger.md", ledgerMd);
    const specs = [numSpec, ledgerSpec];
    const models = await compileSpecs(specs);
    const ownerDir = makeTempDir("vs-py-ledger-");
    const owner = defaultPythonOwner();
    const ctx: EmitContext = {
      root: ownerDir,
      ownerDir,
      namespace: "ledger-py",
      owner,
      specs,
      models,
      needed: ["num", "ledger"],
    };
    writeEmittedFiles(ownerDir, ctx);

    expect(fs.existsSync(path.join(ownerDir, "gen", "__init__.py"))).toBe(true);
    expect(fs.existsSync(path.join(ownerDir, "gen", "_machine.py"))).toBe(true);
    expect(fs.existsSync(path.join(ownerDir, "gen", "num.py"))).toBe(true);
    expect(fs.existsSync(path.join(ownerDir, "gen", "ledger.py"))).toBe(true);
    expect(fs.existsSync(path.join(ownerDir, "gen", "ledger_strategies.py"))).toBe(true);
    expect(fs.existsSync(path.join(ownerDir, "gen", "_vibestack.semgrep.yml"))).toBe(true);
    expect(fs.existsSync(path.join(ownerDir, "gen", "test_replay.py"))).toBe(true);

    await runRuff(ownerDir, "gen");

    const script = [
      "import json",
      "import pytest",
      "from gen import _machine, ledger",
      "",
      "# Exact truncating division & modulo across all sign quadrants",
      "assert _machine._qdiv(-7, 2) == -3",
      "assert _machine._qmod(-7, 2) == -1",
      "assert _machine._qdiv(7, -2) == -3",
      "assert _machine._qmod(7, -2) == 1",
      "assert _machine._qdiv(-7, -2) == 3",
      "assert _machine._qmod(-7, -2) == -1",
      "assert _machine._qdiv(0, -1) == 0",
      "assert _machine._qmod(0, -1) == 0",
      "assert ledger.divTrunc(-7, 2) == -3",
      "assert ledger.modTrunc(-7, 2) == -1",
      "with pytest.raises(ZeroDivisionError):",
      "    _machine._qdiv(1, 0)",
      "with pytest.raises(ZeroDivisionError):",
      "    _machine._qmod(1, 0)",
      "",
      "# Reject bool for int (type(True) is int is False!)",
      "with pytest.raises(ValueError):",
      "    _machine._check_safe_int(True)",
      "with pytest.raises(ValueError):",
      "    _machine._check_safe_int(False)",
      "assert ledger.parse_event({'type': 'credit', 'amount': True, 'weiDelta': '1', 'tag': 'a', 'key': 'k', 'value': 'v'}) is None",
      "",
      "# SafeInt > 2^53 - 1 rejected",
      "assert ledger.parse_event({'type': 'credit', 'amount': 9007199254740992, 'weiDelta': '1', 'tag': 'a', 'key': 'k', 'value': 'v'}) is None",
      "assert ledger.parse_event({'type': 'credit', 'amount': -9007199254740992, 'weiDelta': '1', 'tag': 'a', 'key': 'k', 'value': 'v'}) is None",
      "",
      "# U256 decimal-string wire validation",
      "max_u256 = str((1 << 256) - 1)",
      "ev_ok = ledger.parse_event({'type': 'credit', 'amount': 5, 'weiDelta': max_u256, 'tag': 't', 'key': '__proto__', 'value': 'safe', 'extraIgnored': 999})",
      "assert ev_ok is not None",
      "assert ev_ok.weiDelta == (1 << 256) - 1",
      "assert 'extraIgnored' not in ledger.encode_event(ev_ok)",
      "# Reject non-string U256, leading zero, negative, overflow",
      "assert ledger.parse_event({'type': 'credit', 'amount': 5, 'weiDelta': 123, 'tag': 't', 'key': 'k', 'value': 'v'}) is None",
      "assert ledger.parse_event({'type': 'credit', 'amount': 5, 'weiDelta': '01', 'tag': 't', 'key': 'k', 'value': 'v'}) is None",
      "assert ledger.parse_event({'type': 'credit', 'amount': 5, 'weiDelta': '-1', 'tag': 't', 'key': 'k', 'value': 'v'}) is None",
      "assert ledger.parse_event({'type': 'credit', 'amount': 5, 'weiDelta': str(1 << 256), 'tag': 't', 'key': 'k', 'value': 'v'}) is None",
      "",
      "# Execute transition & verify $-free FrozenMap keys (__proto__, constructor)",
      "assert ledger.enabled(ledger.initial, ev_ok, 'Admin') is True",
      "assert ledger.enabled(ledger.initial, ev_ok, 'Customer') is False",
      "stepped = ledger.step(ledger.initial, ev_ok, 'Admin')",
      "ev2 = ledger.parse_event({'type': 'credit', 'amount': 2, 'weiDelta': '0', 'tag': 't2', 'key': 'constructor', 'value': 'ok'})",
      "assert ev2 is not None",
      "stepped2 = ledger.step(stepped.state, ev2, 'Admin')",
      "assert stepped2.state.meta['__proto__'] == 'safe'",
      "assert stepped2.state.meta['constructor'] == 'ok'",
      "wire = ledger.encode_state(stepped2.state)",
      "assert wire['meta'] == {'__proto__': 'safe', 'constructor': 'ok'}",
      "assert not any(k.startswith('$') for k in wire['meta'])",
      "assert wire['wei'] == max_u256",
      "rt = ledger.parse_state(json.loads(json.dumps(wire)))",
      "assert rt == stepped2.state",
      "",
      "# parse_state forbids unknown fields and duplicate set elements",
      "bad_extra = dict(wire, rogue=1)",
      "assert ledger.parse_state(bad_extra) is None",
      "bad_dup = dict(wire, tags=['init', 'init'])",
      "assert ledger.parse_state(bad_dup) is None",
      "bad_bool_bal = dict(wire, balance=True)",
      "assert ledger.parse_state(bad_bool_bal) is None",
      "",
      "# Checked value and matchVariant",
      "assert ledger.try_valid_ValidPositive(5) is not None",
      "assert ledger.try_valid_ValidPositive(0) is None",
      "assert ledger.describeAction(ledger.Action_Deposit(note='hi')) == 'hi'",
      "assert ledger.describeAction(ledger.Action_Reset()) == 'reset'",
      "",
      "# FrozenMap immutability & hashability",
      "assert hash(stepped2.state.meta) == hash(rt.meta)",
      "with pytest.raises(AttributeError):",
      "    stepped2.state.meta.foo = 1  # type: ignore[attr-defined]",
      "print('ALL_OK')",
    ].join("\n");
    expect((await runPython(ownerDir, script)).trim()).toBe("ALL_OK");

    const traces: Step[][] = [[
      {
        state: {
          balance: 0,
          wei: "0",
          tags: ["init"],
          history: [0],
          meta: {},
          last: { tag: "Reset" },
        },
      },
      {
        event: {
          type: "credit",
          amount: 10,
          weiDelta: "1000000000000000000",
          tag: "paid",
          key: "__proto__",
          value: "v1",
          by: "Admin",
        } as Step["event"],
        state: {
          balance: 10,
          wei: "1000000000000000000",
          tags: ["init", "paid"],
          history: [0, 10],
          meta: { ["__proto__"]: "v1" },
          last: { tag: "Deposit", note: "paid" },
        },
        out: [{ tag: "Notify", target: "__proto__" }],
      },
    ]];

    const memory = makeMemory(ownerDir);
    const replayOutcome = await pythonTarget.replay!({
      root: ownerDir,
      ownerDir,
      owner,
      spec: ledgerSpec,
      model: models.get("ledger")!,
      traces,
      wireRoundtrip: true,
      memory,
    });
    expect(replayOutcome.ok, replayOutcome.detail).toBe(true);
    expect(replayOutcome.summary).toContain("1 traces");
  });

  it.concurrent("enforces Secret confidentiality (TypeError on str/format/JSON, redacted repr) and valid Semgrep rules", async () => {
    const secretMd = [
      "# Vault",
      "",
      "## Rules",
      "",
      "### Secret handling",
      "",
      "```quint",
      "type SecretCard = str",
      "type Vault = { card: SecretCard, count: int }",
      'pure val initial: Vault = { card: "", count: 0 }',
      "pure def alwaysNonNeg(v: Vault): bool = v.count >= 0",
      "pure def store(v: Vault, card: SecretCard): Vault = { card: card, count: v.count + 1 }",
      "pure def declassifyToGateway(c: SecretCard): str = c",
      "```",
      "",
    ].join("\n");
    const vaultSpec = parseSpec("", "spec/vault.md", secretMd);
    const models = await compileSpecs([vaultSpec]);
    const ownerDir = makeTempDir("vs-py-vault-");
    const owner = defaultPythonOwner();
    writeEmittedFiles(ownerDir, {
      root: ownerDir,
      ownerDir,
      namespace: "vault-py",
      owner,
      specs: [vaultSpec],
      models,
      needed: ["vault"],
    });

    await runRuff(ownerDir, "gen");

    const script = [
      "import json",
      "import pytest",
      "import yaml",
      "from pathlib import Path",
      "from gen import _machine, vault",
      "",
      "ev = vault.parse_event({'type': 'store', 'card': '4111-1111'})",
      "assert ev is not None",
      "nxt = vault.step(vault.initial, ev)",
      "card = nxt.card",
      "assert repr(card) == '<Secret:SecretCard>'",
      "assert '4111-1111' not in repr(card)",
      "with pytest.raises(TypeError):",
      "    str(card)",
      "with pytest.raises(TypeError):",
      "    f'{card}'",
      "with pytest.raises(TypeError):",
      "    json.dumps(card)",
      "with pytest.raises(TypeError):",
      "    _machine.to_wire(card)",
      "with pytest.raises(TypeError):",
      "    vault.encode_state(nxt)",
      "assert vault.declassifyToGateway(card) == '4111-1111'",
      "",
      "# Validate Semgrep YAML structure and all 5 required rules",
      "rules_doc = yaml.safe_load(Path('gen/_vibestack.semgrep.yml').read_text(encoding='utf-8'))",
      "rule_ids = [r['id'] for r in rules_doc['rules']]",
      "assert rule_ids == [",
      "    'vibestack-no-capability-forgery',",
      "    'vibestack-sender-auth-only',",
      "    'vibestack-no-capability-cast',",
      "    'vibestack-no-setattr-bypass',",
      "    'vibestack-egress-sink-only',",
      "]",
      "for r in rules_doc['rules']:",
      "    assert r['languages'] == ['python']",
      "    assert r['severity'] == 'ERROR'",
      "    assert 'gen/**' in r['paths']['exclude']",
      "    assert 'pattern' in r or 'pattern-either' in r",
      "print('SECRET_OK')",
    ].join("\n");
    expect((await runPython(ownerDir, script)).trim()).toBe("SECRET_OK");

    const semgrepVer = await runCommandAsync("semgrep", ["--version"], { cwd: ownerDir });
    if (!semgrepVer.missing && semgrepVer.status === 0) {
      const semgrepCheck = await runCommandAsync("semgrep", ["--validate", "--config", "gen/_vibestack.semgrep.yml"], {
        cwd: ownerDir,
      });
      expect(semgrepCheck.status, `${semgrepCheck.stdout}\n${semgrepCheck.stderr}`).toBe(0);
    }

    const traces: Step[][] = [[
      { state: { card: "", count: 0 } },
      { event: { type: "store", card: "4111-1111" } as Step["event"], state: { card: "4111-1111", count: 1 } },
    ]];
    const memory = makeMemory(ownerDir);
    const replayRes = await pythonTarget.replay!({
      root: ownerDir,
      ownerDir,
      owner,
      spec: vaultSpec,
      model: models.get("vault")!,
      traces,
      wireRoundtrip: true,
      memory,
    });
    expect(replayRes.ok, replayRes.detail).toBe(true);
  });

  it.concurrent("supports opaque functions via Protocol, typecheck/tests/fingerprint/stamps, and isTestFile", async () => {
    const opaqueMd = [
      "# Pricer",
      "",
      "## Rules",
      "",
      "### Pricing",
      "",
      "```quint",
      "const quote: (int) => int",
      "type Pricer = { last: int }",
      "pure val initial: Pricer = { last: 0 }",
      "pure def alwaysNonNeg(p: Pricer): bool = p.last >= 0",
      "pure def price(p: Pricer, x: int): Pricer = { last: quote(x) }",
      "```",
      "",
    ].join("\n");
    const pricerSpec = parseSpec("", "spec/pricer.md", opaqueMd);
    const models = await compileSpecs([pricerSpec]);
    const ownerDir = makeTempDir("vs-py-pricer-");
    const owner = defaultPythonOwner();
    writeEmittedFiles(ownerDir, {
      root: ownerDir,
      ownerDir,
      namespace: "pricer-py",
      owner,
      specs: [pricerSpec],
      models,
      needed: ["pricer"],
    });

    fs.mkdirSync(path.join(ownerDir, "tests"), { recursive: true });
    fs.writeFileSync(
      path.join(ownerDir, "tests", "test_pricer.py"),
      [
        "from gen import pricer",
        "",
        "",
        "class StubOpaque:",
        "    def quote(self, p0: int) -> int:",
        "        return p0 * 10",
        "",
        "",
        "def test_price() -> None:",
        "    op = StubOpaque()",
        "    nxt = pricer.step(pricer.initial, pricer.Event_price(x=3), op)",
        "    assert nxt.last == 30",
        "",
      ].join("\n"),
      "utf8",
    );

    const memory = makeMemory(ownerDir);
    const traces: Step[][] = [[
      {
        state: { last: 0 },
        tables: { quote: { rows: [[[3], 30]], otherwise: 0 } },
      },
      {
        event: { type: "price", x: 3 } as Step["event"],
        state: { last: 30 },
      },
    ]];
    const replayRes = await pythonTarget.replay!({
      root: ownerDir,
      ownerDir,
      owner,
      spec: pricerSpec,
      model: models.get("pricer")!,
      traces,
      wireRoundtrip: true,
      memory,
    });
    expect(replayRes.ok, replayRes.detail).toBe(true);

    const tcFailNoPyright = await pythonTarget.typecheck({
      root: ownerDir,
      ownerDir,
      dirPrefix: "",
      owner,
      memory: makeMemory(ownerDir),
    });
    expect(tcFailNoPyright?.ok).toBe(false);
    expect(tcFailNoPyright?.detail).toContain("pyright");

    const venvBin = path.join(ownerDir, ".venv", "bin");
    fs.mkdirSync(venvBin, { recursive: true });
    const fakePyright = path.join(venvBin, "pyright");
    fs.writeFileSync(fakePyright, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    const tcRes = await pythonTarget.typecheck({
      root: ownerDir,
      ownerDir,
      dirPrefix: "",
      owner,
      memory,
    });
    expect(tcRes?.ok, tcRes?.detail).toBe(true);

    const testRes = await pythonTarget.runTests!({
      root: ownerDir,
      ownerDir,
      dirPrefix: "",
      owner,
      specs: [pricerSpec],
      mode: "normal",
      fresh: false,
      memory,
    });
    expect(testRes?.ok, testRes?.detail).toBe(true);

    const fp = await pythonTarget.fingerprint(ownerDir);
    expect(fp.id).toBe("python");
    expect(fp.version).toContain("Python");

    const clock = { maxCtimeMs: 0 };
    const stamps = pythonTarget.fastStamps!(ownerDir, ownerDir, clock);
    expect(stamps.length).toBeGreaterThan(0);
    expect(clock.maxCtimeMs).toBeGreaterThan(0);

    const inputHash = pythonTarget.inputFingerprint!(ownerDir, "tests", "normal");
    expect(typeof inputHash).toBe("string");
    expect(inputHash!.length).toBeGreaterThan(8);

    expect(pythonTarget.isTestFile!("tests/test_pricer.py")).toBe(true);
    expect(pythonTarget.isTestFile!("tests/unit/test_nested.py")).toBe(true);
    expect(pythonTarget.isTestFile!("test/pricer_test.py")).toBe(true);
    expect(pythonTarget.isTestFile!("src/pricer.py")).toBe(false);
  });

  it.concurrent("fixes the 3 Python bugs and emits _conformance, _machine, _kinds, _emulate, test_properties, and enforces unconditional policy lint", async () => {
    const specMd = [
      "# Jobs",
      "",
      "## Rules",
      "",
      "### Types and transitions",
      "",
      "```quint",
      "type Role = Admin | User",
      "type Tag = Urgent | Normal",
      "type Item = { id: str, count: int }",
      "type SecretToken = str",
      "type JobState = { tags: Set[Tag], items: List[Item], total: int, token: str }",
      "pure val initial: JobState = { tags: Set(Urgent, Normal), items: List({ id: \"a\", count: 1 }), total: 0, token: \"\" }",
      "pure val maxTotal: int = 9007199254740991",
      "pure def alwaysTotalNonNeg(s: JobState): bool = s.total >= 0",
      "pure def stepTotalMonotonic(before: JobState, after: JobState): bool = after.total >= before.total",
      "pure def canAdd(s: JobState, id: str, count: int, by: Role): bool = by == Admin and count > 0 and count <= maxTotal - s.total",
      "pure def add(s: JobState, id: str, count: int, by: Role): JobState = { ...s, items: s.items.append({ id: id, count: count }), total: s.total + count }",
      "```",
      "",
    ].join("\n");
    const spec = parseSpec("", "spec/jobs.md", specMd);
    const models = await compileSpecs([spec]);
    const jobsModel = models.get("jobs")!;
    models.set("jobs", {
      ...jobsModel,
      ir: {
        ...jobsModel.ir,
        evaluatedInstances: [
          {
            name: "addRoute",
            kind: "endpoint",
            typeName: "Endpoint",
            value: { method: "Post", path: "/api/jobs/:id/add", does: "add", as: "Admin" },
          },
          {
            name: "stateRoute",
            kind: "endpoint",
            typeName: "Endpoint",
            value: { method: "Get", path: "/api/jobs/:id", does: "", as: "" },
          },
        ],
      },
    });
    const ownerDir = makeTempDir("vs-py-parity-");
    fs.mkdirSync(path.join(ownerDir, "emulators"), { recursive: true });
    fs.writeFileSync(
      path.join(ownerDir, "emulators", "manifest.json"),
      JSON.stringify({
        version: 1,
        entries: [{ service: "telemetry", kind: "http", provider: "vibestack-custom", baseUrlEnv: "TELEMETRY_URL", files: [], status: "verified", contractHash: "def" }],
      }),
      "utf8",
    );
    const owner = defaultPythonOwner();
    writeEmittedFiles(ownerDir, {
      root: ownerDir,
      ownerDir,
      namespace: "jobs-py",
      owner,
      specs: [spec],
      models,
      needed: ["jobs"],
    });

    expect(fs.existsSync(path.join(ownerDir, "gen", "_conformance.py"))).toBe(true);
    expect(fs.existsSync(path.join(ownerDir, "gen", "jobs_conformance.py"))).toBe(true);
    expect(fs.existsSync(path.join(ownerDir, "gen", "jobs_machine.py"))).toBe(true);
    expect(fs.existsSync(path.join(ownerDir, "gen", "jobs_kinds.py"))).toBe(true);
    expect(fs.existsSync(path.join(ownerDir, "gen", "_emulate.py"))).toBe(true);
    expect(fs.existsSync(path.join(ownerDir, "gen", "test_properties.py"))).toBe(true);

    await runRuff(ownerDir, "gen");

    const script = [
      "import asyncio, io, json, os, tempfile",
      "from dataclasses import replace",
      "from pathlib import Path",
      "import pytest",
      "from gen import jobs, jobs_machine, jobs_kinds, _conformance, _emulate",
      "from gen._machine import Secret, authenticated, to_wire",
      "",
      "# Bug 1: frozenset of frozen dataclasses sorts deterministically without TypeError",
      "enc = jobs.encode_state(jobs.initial)",
      "assert len(enc['tags']) == 2",
      "assert json.dumps(to_wire(jobs.initial))",
      "assert json.dumps(to_wire(frozenset([jobs.Item(id='b', count=2), jobs.Item(id='a', count=1)])))",
      "assert jobs.parse_state(enc) == jobs.initial",
      "",
      "at_limit = jobs.add(jobs.initial, 'boundary', jobs.maxTotal, 'Admin')",
      "assert jobs.parse_state(jobs.encode_state(at_limit)) == at_limit",
      "over_limit = jobs.Event_add(id='overflow', count=1)",
      "assert not jobs.enabled(at_limit, over_limit, 'Admin')",
      "assert jobs.step(at_limit, over_limit, 'Admin') == at_limit",
      "with pytest.raises(OverflowError):",
      "    jobs.add(at_limit, 'overflow', 1, 'Admin')",
      "with pytest.raises(OverflowError):",
      "    jobs.encode_state(replace(at_limit, total=jobs.maxTotal + 1))",
      "",
      "# Bug 2: STATE_ADAPTER validates inv() AND accepts already-constructed State instances",
      "assert jobs.STATE_ADAPTER is not None",
      "assert jobs.STATE_ADAPTER.validate_python(jobs.initial) == jobs.initial",
      "try:",
      "    jobs.STATE_ADAPTER.validate_python({**enc, 'total': -5})",
      "    raise AssertionError('STATE_ADAPTER accepted inv-violating state')",
      "except Exception:",
      "    pass",
      "",
      "# Bug 3: Secret.__get_pydantic_core_schema__ uses is_instance_schema (rejects raw str)",
      "from pydantic import TypeAdapter, ValidationError",
      "sec_adapter = TypeAdapter(Secret[str])",
      "try:",
      "    sec_adapter.validate_python('raw-plaintext')",
      "    raise AssertionError('Secret accepted raw str')",
      "except ValidationError:",
      "    pass",
      "sec_obj = Secret('top-secret', 'SecretToken')",
      "assert sec_adapter.validate_python(sec_obj) == sec_obj",
      "",
      "# Machine + JsonFileStore + ADMITS enforcement + AsyncMachine events()",
      "with tempfile.TemporaryDirectory() as td:",
      "    store = jobs_machine.JsonFileStore(Path(td) / 'state.json')",
      "    m = jobs_machine.Machine(store=store)",
      "    bad_res = m.send(jobs.Event_add(id='c', count=3), authenticated('User'))",
      "    assert isinstance(bad_res, jobs_machine.Err) and isinstance(bad_res.error, jobs_machine.NotAdmitted)",
      "    ok_res = m.send(jobs.Event_add(id='c', count=3), authenticated('Admin'))",
      "    assert isinstance(ok_res, jobs_machine.Ok) and ok_res.value.state.total == 3",
      "    reopened = jobs_machine.Machine.open(store)",
      "    assert isinstance(reopened, jobs_machine.Ok) and reopened.value.get().total == 3",
      "",
      "async def test_async():",
      "    am = jobs_machine.AsyncMachine()",
      "    seen = []",
      "    async def consume():",
      "        async for st in am.events():",
      "            seen.append(st.total)",
      "            break",
      "    task = asyncio.create_task(consume())",
      "    await asyncio.sleep(0)",
      "    res = await am.send(jobs.Event_add(id='d', count=4), authenticated('Admin'))",
      "    assert isinstance(res, jobs_machine.Ok)",
      "    await task",
      "    assert seen == [4]",
      "asyncio.run(test_async())",
      "",
      "# JSONL v2 ConformanceDriver",
      "class SyncDriver:",
      "    def reset(self, keys=None):",
      "        self.m = jobs_machine.Machine()",
      "        return jobs.encode_state(self.m.get())",
      "    def dispatch(self, key, event, by=None):",
      "        res = self.m.receive(event, authenticated(by))",
      "        return 'accepted' if isinstance(res, jobs_machine.Ok) else 'refused'",
      "    def observe(self, key):",
      "        return jobs.encode_state(self.m.get())",
      "inp = io.StringIO('{}\\n' + json.dumps({'event': {'type': 'add', 'id': 'x', 'count': 5}, 'by': 'Admin'}) + '\\n' + json.dumps({'raw': {'type': 'bad'}, 'by': 'Admin'}) + '\\n' + json.dumps({'op': 'close'}) + '\\n')",
      "out = io.StringIO()",
      "_conformance.run_driver(SyncDriver(), stdin=inp, stdout=out)",
      "lines = [json.loads(l) for l in out.getvalue().splitlines() if l.strip()]",
      "assert len(lines) == 3",
      "assert lines[1]['outcome'] == 'accepted' and lines[1]['state']['total'] == 5",
      "assert lines[2]['outcome'] == 'refused' and lines[2]['state']['total'] == 5",
      "for line in lines:",
      "    assert set(line.keys()) <= {'state', 'out', 'receipts', 'outcome'}",
      "",
      "# Kinds & emulate helpers",
      "assert len(jobs_kinds.ENDPOINTS) == 2",
      "assert jobs_kinds.ADD_ROUTE.fastapi_path == '/api/jobs/{id}/add'",
      "os.environ['VIBESTACK_EMULATE_TELEMETRY_URL'] = 'http://127.0.0.1:9999'",
      "assert _emulate.telemetry_url('http://real.example') == 'http://127.0.0.1:9999'",
      "del os.environ['VIBESTACK_EMULATE_TELEMETRY_URL']",
      "assert _emulate.telemetry_url('http://real.example') == 'http://real.example'",
      "print('PYTHON_PARITY_OK')",
    ].join("\n");
    expect((await runPython(ownerDir, script)).trim()).toBe("PYTHON_PARITY_OK");

    const mem = makeMemory(ownerDir);
    const propTests = await pythonTarget.runTests!({
      root: ownerDir,
      ownerDir,
      dirPrefix: "",
      owner,
      specs: [spec],
      mode: "normal",
      fresh: true,
      memory: mem,
    });
    expect(propTests?.ok, propTests?.detail).toBe(true);

    const traces: Step[][] = [[{ state: { tags: ["Normal", "Urgent"], items: [{ id: "a", count: 1 }], total: 0, token: "" } }]];
    const r1 = await pythonTarget.replay!({ root: ownerDir, ownerDir, owner, spec, model: models.get("jobs")!, traces, wireRoundtrip: true, memory: mem });
    expect(r1.ok, r1.detail).toBe(true);
    const r2 = await pythonTarget.replay!({ root: ownerDir, ownerDir, owner, spec, model: models.get("jobs")!, traces, wireRoundtrip: true, memory: mem });
    expect(r2.ok).toBe(true);
    expect(r2.summary).toContain("cached");

    fs.mkdirSync(path.join(ownerDir, "src"), { recursive: true });
    fs.writeFileSync(path.join(ownerDir, "src", "bad.py"), "def danger(x: str) -> object:\n    return eval(x)\n", "utf8");
    const policyFail = await pythonTarget.typecheck({ root: ownerDir, ownerDir, dirPrefix: "", owner, memory: makeMemory(ownerDir) });
    expect(policyFail?.ok).toBe(false);
    expect(policyFail?.detail).toContain("python/safety");
  });

  it("uses PYTHONPYCACHEPREFIX, PEP 562 lazy imports, batched direct-python replay, ty/basedpyright, pyrightconfig.json, and kind-scoped fingerprints", async () => {
    const counterMd = [
      "# Counter",
      "",
      "## Rules",
      "",
      "### Count",
      "",
      "```quint",
      "type State = { n: int }",
      "pure val initial: State = { n: 0 }",
      "pure def alwaysNonNeg(s: State): bool = s.n >= 0",
      "pure def inc(s: State): State = { n: s.n + 1 }",
      "```",
      "",
    ].join("\n");
    const flagMd = [
      "# Flag",
      "",
      "## Rules",
      "",
      "### Toggle",
      "",
      "```quint",
      "type State = { on: bool }",
      "pure val initial: State = { on: false }",
      "pure def alwaysTrue(s: State): bool = true",
      "pure def toggle(s: State): State = { on: not(s.on) }",
      "```",
      "",
    ].join("\n");
    const counterSpec = parseSpec("", "spec/counter.md", counterMd);
    const flagSpec = parseSpec("", "spec/flag.md", flagMd);
    const specs = [counterSpec, flagSpec];
    const models = await compileSpecs(specs);
    const ownerDir = makeTempDir("vs-py-opt-");
    const owner = defaultPythonOwner();
    writeEmittedFiles(ownerDir, {
      root: ownerDir,
      ownerDir,
      namespace: "opt-py",
      owner,
      specs,
      models,
      needed: ["counter", "flag"],
    });

    // 1. PYTHONPYCACHEPREFIX replaces PYTHONDONTWRITEBYTECODE
    const env = buildPythonEnv(ownerDir);
    expect(env.PYTHONDONTWRITEBYTECODE).toBeUndefined();
    expect(env.PYTHONPYCACHEPREFIX).toBe(path.join(ownerDir, ".spec-cache", "pycache"));

    // 2. PEP 562 lazy gen/__init__.py + lazy STATE_ADAPTER + deterministic Hypothesis + zero type:ignore in _conformance.py
    const initPy = fs.readFileSync(path.join(ownerDir, "gen", "__init__.py"), "utf8");
    expect(initPy).toContain("def __getattr__(name: str)");
    expect(initPy).toContain("if TYPE_CHECKING:");
    const counterPy = fs.readFileSync(path.join(ownerDir, "gen", "counter.py"), "utf8");
    expect(counterPy).toContain("def __getattr__(name: str)");
    expect(counterPy).toContain("def _build_adapters()");
    const propsPy = fs.readFileSync(path.join(ownerDir, "gen", "test_properties.py"), "utf8");
    expect(propsPy).toContain("derandomize=True");
    expect(propsPy).toContain("database=None");
    const confPy = fs.readFileSync(path.join(ownerDir, "gen", "_conformance.py"), "utf8");
    expect(confPy).not.toContain("# type: ignore");

    const lazyCheck = await runPython(
      ownerDir,
      [
        "import sys",
        "import gen._machine",
        "assert 'gen.counter' not in sys.modules",
        "assert 'gen.flag' not in sys.modules",
        "from gen import counter",
        "assert 'gen.counter' in sys.modules",
        "assert 'gen.flag' not in sys.modules",
        "assert counter.initial.n == 0",
        "print('LAZY_OK')",
      ].join("\n"),
    );
    expect(lazyCheck.trim()).toBe("LAZY_OK");

    // 3. Batched direct-python3 replay across 2 specs in a single invocation
    const mem = makeMemory(ownerDir);
    const batchResults = await replayPythonBatch([
      {
        root: ownerDir,
        ownerDir,
        owner,
        spec: counterSpec,
        model: models.get("counter")!,
        traces: [[{ state: { n: 0 } }, { event: { type: "inc" } as Step["event"], state: { n: 1 } }]],
        wireRoundtrip: true,
        memory: mem,
      },
      {
        root: ownerDir,
        ownerDir,
        owner,
        spec: flagSpec,
        model: models.get("flag")!,
        traces: [[{ state: { on: false } }, { event: { type: "toggle" } as Step["event"], state: { on: true } }]],
        wireRoundtrip: true,
        memory: mem,
      },
    ]);
    expect(batchResults).toHaveLength(2);
    expect(batchResults[0]?.ok, batchResults[0]?.detail).toBe(true);
    expect(batchResults[1]?.ok, batchResults[1]?.detail).toBe(true);

    // 4. kind-scoped fingerprints: test edits don't invalidate driver; driver edits don't invalidate tests
    fs.mkdirSync(path.join(ownerDir, "src"), { recursive: true });
    fs.mkdirSync(path.join(ownerDir, "tests", "drivers"), { recursive: true });
    fs.writeFileSync(path.join(ownerDir, "src", "app.py"), "def ok() -> int:\n    return 1\n", "utf8");
    fs.writeFileSync(path.join(ownerDir, "tests", "test_app.py"), "def test_ok() -> None:\n    assert True\n", "utf8");
    fs.writeFileSync(path.join(ownerDir, "tests", "drivers", "counter.py"), "DRIVER = 1\n", "utf8");

    const drvFp1 = pythonTarget.inputFingerprint!(ownerDir, "driver", "normal");
    const tstFp1 = pythonTarget.inputFingerprint!(ownerDir, "tests", "normal");
    fs.writeFileSync(path.join(ownerDir, "tests", "test_app.py"), "def test_ok() -> None:\n    assert 1 == 1\n", "utf8");
    expect(pythonTarget.inputFingerprint!(ownerDir, "driver", "normal")).toBe(drvFp1);
    expect(pythonTarget.inputFingerprint!(ownerDir, "tests", "normal")).not.toBe(tstFp1);

    const tstFp2 = pythonTarget.inputFingerprint!(ownerDir, "tests", "normal");
    fs.writeFileSync(path.join(ownerDir, "tests", "drivers", "counter.py"), "DRIVER = 2\n", "utf8");
    expect(pythonTarget.inputFingerprint!(ownerDir, "tests", "normal")).toBe(tstFp2);
    expect(pythonTarget.inputFingerprint!(ownerDir, "driver", "normal")).not.toBe(drvFp1);

    // 5. pyrightconfig.json respected (no CLI dir args passed), plus ty and basedpyright modes
    const venvBin = path.join(ownerDir, ".venv", "bin");
    fs.mkdirSync(venvBin, { recursive: true });
    const pyrightArgsLog = path.join(ownerDir, "pyright-args.txt");
    fs.writeFileSync(
      path.join(venvBin, "pyright"),
      `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "pyright 1.1.400"; exit 0; fi\nprintf '%s' "$*" > "${pyrightArgsLog}"\nexit 0\n`,
      { mode: 0o755 },
    );
    fs.writeFileSync(path.join(ownerDir, "pyrightconfig.json"), JSON.stringify({ include: ["src", "tests"], ignore: ["gen"] }), "utf8");
    const tcPyright = await pythonTarget.typecheck({ root: ownerDir, ownerDir, dirPrefix: "", owner, memory: makeMemory(ownerDir) });
    expect(tcPyright?.ok, tcPyright?.detail).toBe(true);
    expect(fs.readFileSync(pyrightArgsLog, "utf8")).toBe("");

    const tyArgsLog = path.join(ownerDir, "ty-args.txt");
    fs.writeFileSync(
      path.join(venvBin, "ty"),
      `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "ty 1.0.0"; exit 0; fi\nprintf '%s' "$*" > "${tyArgsLog}"\nexit 0\n`,
      { mode: 0o755 },
    );
    const tyOwner: ResolvedOwnerConfig = {
      ...owner,
      stages: { ...owner.stages, types: "ty" as ResolvedOwnerConfig["stages"]["types"] },
    };
    const tcTy = await pythonTarget.typecheck({ root: ownerDir, ownerDir, dirPrefix: "", owner: tyOwner, memory: makeMemory(ownerDir) });
    expect(tcTy?.ok, tcTy?.detail).toBe(true);
    expect(tcTy?.summary).toContain("ty");
    expect(fs.readFileSync(tyArgsLog, "utf8")).toContain("check --python .venv");

    const bpArgsLog = path.join(ownerDir, "bp-args.txt");
    fs.writeFileSync(
      path.join(venvBin, "basedpyright"),
      `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "basedpyright 1.28.0"; exit 0; fi\nprintf '%s' "$*" > "${bpArgsLog}"\nexit 0\n`,
      { mode: 0o755 },
    );
    const bpOwner: ResolvedOwnerConfig = {
      ...owner,
      stages: { ...owner.stages, types: "basedpyright" as ResolvedOwnerConfig["stages"]["types"] },
    };
    const tcBp = await pythonTarget.typecheck({ root: ownerDir, ownerDir, dirPrefix: "", owner: bpOwner, memory: makeMemory(ownerDir) });
    expect(tcBp?.ok, tcBp?.detail).toBe(true);
    expect(tcBp?.summary).toContain("basedpyright");
    expect(fs.readFileSync(bpArgsLog, "utf8")).toBe("");
  });

  it("enforces uv lock --check on frozen and runs optional pip-audit with skip and offline handling", async () => {
    const ownerDir = makeTempDir("vs-py-sec-audit-");
    fs.mkdirSync(path.join(ownerDir, "src"), { recursive: true });
    fs.writeFileSync(path.join(ownerDir, "src", "app.py"), "def ok() -> int:\n    return 1\n", "utf8");
    fs.writeFileSync(
      path.join(ownerDir, "pyproject.toml"),
      '[project]\nname = "audit-demo"\nversion = "0.1.0"\nrequires-python = ">=3.12"\ndependencies = []\n',
      "utf8",
    );

    const venvBin = path.join(ownerDir, ".venv", "bin");
    fs.mkdirSync(venvBin, { recursive: true });
    fs.writeFileSync(
      path.join(venvBin, "pyright"),
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "pyright 1.1.400"; exit 0; fi\nexit 0\n',
      { mode: 0o755 },
    );
    fs.writeFileSync(
      path.join(venvBin, "ruff"),
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "ruff 0.11.0"; exit 0; fi\nexit 0\n',
      { mode: 0o755 },
    );

    const owner = defaultPythonOwner();
    const lockPath = path.join(ownerDir, "uv.lock");
    const mockUvBinDir = makeTempDir("vs-py-uv-bin-");
    const origPath = process.env.PATH ?? "";
    const uvArgsLog = path.join(ownerDir, "uv-args.txt");
    const fakeUv = path.join(mockUvBinDir, "uv");
    const fakePipAudit = path.join(venvBin, "pip-audit");

    try {
      process.env.PATH = `${mockUvBinDir}${path.delimiter}${origPath}`;
      fs.writeFileSync(lockPath, "version = 1\n", "utf8");

      // 1. frozen: true runs `uv lock --check` and succeeds when lockfile matches
      fs.writeFileSync(
        fakeUv,
        `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "uv 0.7.0-mock"; exit 0; fi\nprintf '%s' "$*" > "${uvArgsLog}"\nexit 0\n`,
        { mode: 0o755 },
      );
      const tcFrozenOk = await pythonTarget.typecheck({
        root: ownerDir,
        ownerDir,
        dirPrefix: "",
        owner,
        memory: makeMemory(ownerDir),
        frozen: true,
      } as Parameters<typeof pythonTarget.typecheck>[0]);
      expect(tcFrozenOk?.ok, tcFrozenOk?.detail).toBe(true);
      expect(tcFrozenOk?.summary).toContain("uv-lock");
      expect(fs.readFileSync(uvArgsLog, "utf8")).toBe("lock --check");

      // 2. frozen: true fails when `uv lock --check` reports drift
      fs.writeFileSync(
        fakeUv,
        '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "uv 0.7.1-mock"; exit 0; fi\necho "The lockfile at `uv.lock` needs to be updated" >&2\nexit 1\n',
        { mode: 0o755 },
      );
      const tcFrozenDrift = await pythonTarget.typecheck({
        root: ownerDir,
        ownerDir,
        dirPrefix: "",
        owner,
        memory: makeMemory(ownerDir),
        frozen: true,
      } as Parameters<typeof pythonTarget.typecheck>[0]);
      expect(tcFrozenDrift?.ok).toBe(false);
      expect(tcFrozenDrift?.detail).toContain("[uv-lock]");

      // 3. pip-audit reporting vulnerability fails typecheck
      fs.writeFileSync(
        fakePipAudit,
        '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "pip-audit 2.9.0-mock"; exit 0; fi\necho "Found 1 known vulnerability in 1 package: CVE-2026-1234" >&2\nexit 1\n',
        { mode: 0o755 },
      );
      const tcAuditFail = await pythonTarget.typecheck({
        root: ownerDir,
        ownerDir,
        dirPrefix: "",
        owner,
        memory: makeMemory(ownerDir),
      });
      expect(tcAuditFail?.ok).toBe(false);
      expect(tcAuditFail?.detail).toContain("[pip-audit]");
      expect(tcAuditFail?.detail).toContain("CVE-2026-1234");

      // 4. stages.audit = "skip" skips pip-audit
      const skipAuditOwner: ResolvedOwnerConfig = {
        ...owner,
        stages: { ...owner.stages, audit: "skip" } as ResolvedOwnerConfig["stages"],
      };
      const tcAuditSkip = await pythonTarget.typecheck({
        root: ownerDir,
        ownerDir,
        dirPrefix: "",
        owner: skipAuditOwner,
        memory: makeMemory(ownerDir),
      });
      expect(tcAuditSkip?.ok, tcAuditSkip?.detail).toBe(true);

      // 5. pip-audit offline error gracefully skips
      fs.writeFileSync(
        fakePipAudit,
        '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "pip-audit 2.9.1-mock"; exit 0; fi\necho "ConnectionError: Failed to establish a new connection" >&2\nexit 1\n',
        { mode: 0o755 },
      );
      const tcAuditOffline = await pythonTarget.typecheck({
        root: ownerDir,
        ownerDir,
        dirPrefix: "",
        owner,
        memory: makeMemory(ownerDir),
      });
      expect(tcAuditOffline?.ok, tcAuditOffline?.detail).toBe(true);

      // 6. pip-audit clean pass includes pip-audit in summary
      fs.writeFileSync(
        fakePipAudit,
        '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "pip-audit 2.9.2-mock"; exit 0; fi\necho "No known vulnerabilities found"\nexit 0\n',
        { mode: 0o755 },
      );
      const tcAuditOk = await pythonTarget.typecheck({
        root: ownerDir,
        ownerDir,
        dirPrefix: "",
        owner,
        memory: makeMemory(ownerDir),
      });
      expect(tcAuditOk?.ok, tcAuditOk?.detail).toBe(true);
      expect(tcAuditOk?.summary).toContain("pip-audit");
    } finally {
      process.env.PATH = origPath;
    }
  });

  it("reads xdist from the venv's own Python version, not a stale lib directory", async () => {
    const scenarios: ReadonlyArray<{
      readonly cfg: string;
      readonly stale: string;
      readonly staleXdist: boolean;
      readonly current: string;
      readonly currentXdist: boolean;
      readonly parallel: boolean;
      readonly interpreter?: string;
    }> = [
      { cfg: "home = /usr/bin\nversion = 3.12.4\n", stale: "python3.11", staleXdist: true, current: "python3.12", currentXdist: false, parallel: false },
      { cfg: "home = /usr/bin\nversion_info = 3.12.4.final.0\n", stale: "python3.11", staleXdist: false, current: "python3.12", currentXdist: true, parallel: true },
      { cfg: "home = /usr/bin\nversion = 3.13.1\n", stale: "python3.12", staleXdist: true, current: "python3.13t", currentXdist: false, parallel: false },
      // Same-version upgrade to a free-threaded build: the cfg version line
      // cannot tell the trees apart, the interpreter name can.
      { cfg: "home = /usr/bin\nexecutable = /usr/bin/python3.13t\nversion = 3.13.1\n", stale: "python3.13", staleXdist: true, current: "python3.13t", currentXdist: false, parallel: false, interpreter: "python3.13t" },
      { cfg: "home = /usr/bin\nexecutable = /usr/bin/python3.13\nversion = 3.13.1\n", stale: "python3.13t", staleXdist: true, current: "python3.13", currentXdist: false, parallel: false, interpreter: "python3.13" },
    ];
    for (const scenario of scenarios) {
      const ownerDir = makeTempDir("vs-py-venv-lib-");
      fs.mkdirSync(path.join(ownerDir, "tests"), { recursive: true });
      fs.writeFileSync(path.join(ownerDir, "tests", "test_a.py"), "def test_a():\n    assert True\n", "utf8");
      fs.writeFileSync(path.join(ownerDir, "tests", "test_b.py"), "def test_b():\n    assert True\n", "utf8");
      const venvBin = path.join(ownerDir, ".venv", "bin");
      fs.mkdirSync(venvBin, { recursive: true });
      const argsLog = path.join(ownerDir, "pytest-args.txt");
      fs.writeFileSync(
        path.join(venvBin, "pytest"),
        `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "pytest 8.0.0"; exit 0; fi\nprintf '%s' "$*" > "${argsLog}"\nexit 0\n`,
        { mode: 0o755 },
      );
      if (scenario.interpreter) {
        fs.writeFileSync(path.join(venvBin, scenario.interpreter), "", { mode: 0o755 });
        fs.symlinkSync(scenario.interpreter, path.join(venvBin, "python3"));
      }
      fs.writeFileSync(path.join(ownerDir, ".venv", "pyvenv.cfg"), scenario.cfg, "utf8");
      for (const [name, xdist] of [[scenario.stale, scenario.staleXdist], [scenario.current, scenario.currentXdist]] as const) {
        const sp = path.join(ownerDir, ".venv", "lib", name, "site-packages");
        fs.mkdirSync(sp, { recursive: true });
        if (xdist) fs.mkdirSync(path.join(sp, "xdist"));
      }
      const res = await pythonTarget.runTests!({
        root: ownerDir,
        ownerDir,
        dirPrefix: "",
        owner: defaultPythonOwner(),
        specs: [],
        mode: "normal",
        fresh: true,
        memory: makeMemory(ownerDir),
      });
      expect(res?.ok, res?.detail).toBe(true);
      const args = fs.readFileSync(argsLog, "utf8").split(" ");
      expect(args.includes("-n")).toBe(scenario.parallel);
    }
  });
});
