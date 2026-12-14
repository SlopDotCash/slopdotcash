import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { Memory } from "../../cache.ts";
import { compareSpecs } from "../../compare.ts";
import type { Model } from "../../gen.ts";
import { emitDafnyModule, escapeDafny } from "../../gen/dafny.ts";
import { mutateSpec } from "../../mutate.ts";
import { located, readSpecs } from "../../parse.ts";
import { LIB_FILE, prove, referencedImports } from "../../prove.ts";
import { generated, proofUnits, typecheckAll } from "../../units.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../../..");
const LIB_TEXT = fs.readFileSync(LIB_FILE, "utf8");
const SUITE_CACHE = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-dafny-suite-"));

afterAll(() => {
  fs.rmSync(SUITE_CACHE, { recursive: true, force: true });
});

async function buildProjectModels(projectDir: string): Promise<{ memory: Memory; models: Map<string, Model> }> {
  const specs = readSpecs(projectDir);
  const runRoot = fs.mkdtempSync(path.join(SUITE_CACHE, "run-"));
  const staged = new Map<string, string>();
  const memory: Memory = { root: runRoot, fresh: false, used: new Set() };
  const irs = typecheckAll(memory, specs, runRoot, staged);
  const models = new Map<string, Model>();
  for (const s of specs) {
    const ir = await irs.get(s.name)!;
    generated(runRoot, s, ir, models, staged);
  }
  return { memory, models };
}

async function proveProjectSpecs(projectDir: string, unitNames: readonly string[]) {
  const { memory, models } = await buildProjectModels(projectDir);
  const units = proofUnits(projectDir, [...models.values()], []);
  const entries = await Promise.all(unitNames.map(async (unitName) => {
    const u = units.find((x) => x.unit === unitName);
    expect(u, `unit ${unitName} should exist`).toBeDefined();
    expect(u!.backend).toBe("direct-dafny");
    const pf = located(projectDir, u!.proofFile);
    const proofText = fs.existsSync(pf) ? fs.readFileSync(pf, "utf8") : undefined;
    const used = referencedImports(proofText, u!.imports.lemmas);
    const res = await prove(memory, u!, {
      proof: proofText === undefined ? undefined : { file: u!.proofFile, text: proofText },
      lib: LIB_TEXT,
      axioms: used.map(({ fn }) => ({ fn })),
    });
    expect(typeof res === "object" && "errors" in res).toBe(true);
    return [
      unitName,
      typeof res === "object" && "errors" in res
        ? { total: res.total, unproved: res.unproved, errors: res.errors, backend: u!.backend, dfy: res.dfy }
        : undefined,
    ] as const;
  }));
  const results = new Map<string, { total: number; unproved: string[]; errors: string[]; backend?: string; dfy: string }>();
  for (const [unitName, value] of entries) {
    if (value) results.set(unitName, value);
  }
  return results;
}

describe("direct Quint IR -> Dafny 4.11 proof spine", () => {
  it("escapes Dafny keywords and leading underscores identically to LemmaScript", () => {
    expect(escapeDafny("by")).toBe("by_");
    expect(escapeDafny("seq")).toBe("seq_");
    expect(escapeDafny("map")).toBe("map_");
    expect(escapeDafny("refines")).toBe("refines_");
    expect(escapeDafny("_tmp")).toBe("i_tmp");
    expect(escapeDafny("order")).toBe("order");
  });

  it.concurrent("verifies existing repo .proof.dfy specs (std/net, template echo & app) with zero edits and zero lsc calls", async () => {
    const templateDir = path.join(REPO_ROOT, "template");
    const res = await proveProjectSpecs(templateDir, ["net.ts", "app__echo.ts", "app__tally.ts", "app.ts"]);
    for (const [name, proof] of res) {
      expect(proof.errors, `${name} errors`).toEqual([]);
      expect(proof.unproved, `${name} unproved`).toEqual([]);
      expect(proof.total, `${name} total obligations`).toBeGreaterThan(0);
    }
  }, 180_000);

  it.concurrent("verifies examples/fullstack server.proof.dfy (imports, seq_ escaping, ProofLib.Filter) directly", async () => {
    const fullstackDir = path.join(REPO_ROOT, "examples", "fullstack");
    const res = await proveProjectSpecs(fullstackDir, ["server.ts"]);
    const server = res.get("server.ts")!;
    expect(server.errors).toEqual([]);
    expect(server.unproved).toEqual([]);
    expect(server.total).toBeGreaterThan(0);
    expect(server.dfy).toContain("seq_: int");
  }, 180_000);

  it.concurrent("proves std/num.md U256/I256 constants and monotonicity laws natively as Dafny int", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-num-proof-"));
    try {
      const specDir = path.join(scratch, "spec");
      fs.mkdirSync(specDir, { recursive: true });
      fs.writeFileSync(path.join(specDir, "vault.md"), [
        "# Vault",
        "",
        "## Balance",
        "",
        "### Deposit within U256",
        "",
        "```quint",
        'import num.* from "./num"',
        "type Vault = { balance: U256 }",
        "pure val initial: Vault = { balance: 0 }",
        "pure def canDeposit(v: Vault, amount: U256): bool = isU256(amount) and v.balance + amount <= MAX_U256",
        "pure def deposit(v: Vault, amount: U256): Vault = { balance: v.balance + amount }",
        "pure def alwaysValidU256(v: Vault): bool = isU256(v.balance)",
        "```",
        "",
      ].join("\n"));

      const { memory, models } = await buildProjectModels(scratch);
      const units = proofUnits(scratch, [...models.values()], []);
      await Promise.all(["num.ts", "vault.ts"].map(async (name) => {
        const u = units.find((x) => x.unit === name)!;
        expect(u.backend).toBe("direct-dafny");
        const res = await prove(memory, u, { lib: LIB_TEXT, axioms: [] });
        expect(typeof res === "object" && "errors" in res).toBe(true);
        if (typeof res === "object" && "errors" in res) {
          expect(res.errors, `${name} errors`).toEqual([]);
          expect(res.unproved, `${name} unproved`).toEqual([]);
          expect(res.total).toBeGreaterThan(0);
        }
      }));
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  }, 180_000);

  it.concurrent("rejects assume and {:axiom} in .proof.dfy and keeps src/ //@ units on lemmascript backend", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-reject-axiom-"));
    try {
      const specDir = path.join(scratch, "spec");
      fs.mkdirSync(specDir, { recursive: true });
      fs.writeFileSync(path.join(specDir, "counter.md"), [
        "# Counter",
        "",
        "## Counting",
        "",
        "### Never negative",
        "",
        "```quint",
        "type Counter = { n: int }",
        "pure val initial: Counter = { n: 0 }",
        "pure def inc(c: Counter): Counter = { n: c.n + 1 }",
        "pure def alwaysNonNeg(c: Counter): bool = c.n >= 0",
        "```",
        "",
      ].join("\n"));

      const { memory, models } = await buildProjectModels(scratch);
      const srcUnits = proofUnits(scratch, [...models.values()], [{
        file: "src/helper.ts",
        code: "//@ pure\nexport function add1(x: number): number { return x + 1; }\n",
        ts: true,
      }]);
      expect(srcUnits.find((u) => u.unit === "counter.ts")?.backend).toBe("direct-dafny");
      expect(srcUnits.find((u) => u.unit === "src-helper.ts")?.backend).toBe("lemmascript");

      const counterUnit = srcUnits.find((u) => u.unit === "counter.ts")!;
      await Promise.all([
        "lemma inc_ensures(c: Counter)\n  ensures (inv(c) ==> alwaysNonNeg(inc(c)))\n{\n  assume false;\n}\n",
        "lemma {:axiom} Cheat()\n  ensures false\n{\n}\n",
      ].map(async (badProof) => {
        const subMemory: Memory = { root: fs.mkdtempSync(path.join(memory.root, "bad-")), fresh: false, used: new Set() };
        const res = await prove(subMemory, counterUnit, {
          proof: { file: "spec/counter.proof.dfy", text: badProof },
          lib: LIB_TEXT,
          axioms: [],
        });
        expect(typeof res === "object" && "errors" in res).toBe(true);
        if (typeof res === "object" && "errors" in res) {
          expect(res.errors.length).toBeGreaterThan(0);
        }
      }));
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  }, 180_000);

  it.concurrent("proves a 2-step concrete refinement using refinesAction<Alias> in Dafny", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-refines-action-"));
    try {
      const specDir = path.join(scratch, "spec");
      fs.mkdirSync(specDir, { recursive: true });
      fs.writeFileSync(path.join(specDir, "lamp.md"), [
        "# Lamp",
        "",
        "## States",
        "",
        "### Toggle lamp",
        "",
        "```quint",
        "type Lamp = { on: bool, flips: int }",
        "pure val initial: Lamp = { on: false, flips: 0 }",
        "pure def toggle(l: Lamp): Lamp = { on: not(l.on), flips: l.flips + 1 }",
        "pure def alwaysNonNeg(l: Lamp): bool = l.flips >= 0",
        "```",
        "",
      ].join("\n"));
      fs.writeFileSync(path.join(specDir, "switch.md"), [
        "# Two-Step Switch",
        "",
        "## Refinement",
        "",
        "### Arm (stutter) then fire (maps to L::toggle)",
        "",
        "```quint",
        'import lamp as L from "./lamp"',
        "type Switch = { armed: bool, lit: bool, presses: int }",
        "pure val initial: Switch = { armed: false, lit: false, presses: 0 }",
        "pure def canArm(s: Switch): bool = not(s.armed)",
        "pure def arm(s: Switch): Switch = { ...s, armed: true }",
        "pure def canFire(s: Switch): bool = s.armed",
        "pure def fire(s: Switch): Switch = { armed: false, lit: not(s.lit), presses: s.presses + 1 }",
        "pure def alwaysNonNeg(s: Switch): bool = s.presses >= 0",
        "pure def refinesL(s: Switch): L::Lamp = { on: s.lit, flips: s.presses }",
        'pure def refinesActionL(via: str): str = if (via == "fire") "toggle" else ""',
        "```",
        "",
      ].join("\n"));

      const { memory, models } = await buildProjectModels(scratch);
      const switchModel = models.get("switch")!;
      expect(switchModel.refines?.actionFn).toBe("refinesActionL");
      expect(switchModel.refines?.actionMap?.get("arm")).toBe("");
      expect(switchModel.refines?.actionMap?.get("fire")).toBe("toggle");
      expect(switchModel.harness).toContain("D_lamp::toggle");

      const units = proofUnits(scratch, [...models.values()], []);
      const switchUnit = units.find((u) => u.unit === "switch.ts")!;
      expect(switchUnit.dfy).toContain("lamp_toggle(refinesL(s))");
      const res = await prove(memory, switchUnit, { lib: LIB_TEXT, axioms: [] });
      expect(typeof res === "object" && "errors" in res).toBe(true);
      if (typeof res === "object" && "errors" in res) {
        expect(res.errors).toEqual([]);
        expect(res.unproved).toEqual([]);
        expect(res.total).toBeGreaterThan(0);
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  }, 180_000);

  it.concurrent("compareSpecs proves equivalence for equivalent specs and catches divergence for differing specs", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-compare-test-"));
    try {
      const v1 = path.join(scratch, "v1.md");
      const v2Eq = path.join(scratch, "v2-eq.md");
      const v2Div = path.join(scratch, "v2-div.md");
      fs.writeFileSync(v1, [
        "# Counter V1",
        "",
        "## Ops",
        "",
        "### Increment and decrement",
        "",
        "```quint",
        "type Counter = { n: int }",
        "pure val initial: Counter = { n: 0 }",
        "pure def inc(c: Counter): Counter = { n: c.n + 1 + 1 }",
        "pure def canDec(c: Counter): bool = c.n > 0",
        "pure def dec(c: Counter): Counter = { n: c.n - 1 }",
        "pure def alwaysNonNeg(c: Counter): bool = c.n >= 0",
        "```",
        "",
      ].join("\n"));
      fs.writeFileSync(v2Eq, [
        "# Counter V2 (Equivalent)",
        "",
        "## Ops",
        "",
        "### Increment and decrement",
        "",
        "```quint",
        "type Counter = { n: int }",
        "pure val initial: Counter = { n: 0 }",
        "pure def inc(c: Counter): Counter = { n: c.n + 2 }",
        "pure def canDec(c: Counter): bool = c.n >= 1",
        "pure def dec(c: Counter): Counter = { n: c.n - 1 }",
        "pure def alwaysNonNeg(c: Counter): bool = c.n >= 0",
        "```",
        "",
      ].join("\n"));
      fs.writeFileSync(v2Div, [
        "# Counter V2 (Divergent guard)",
        "",
        "## Ops",
        "",
        "### Increment and decrement",
        "",
        "```quint",
        "type Counter = { n: int }",
        "pure val initial: Counter = { n: 0 }",
        "pure def inc(c: Counter): Counter = { n: c.n + 2 }",
        "pure def canDec(c: Counter): bool = c.n >= 0",
        "pure def dec(c: Counter): Counter = { n: c.n - 1 }",
        "pure def alwaysNonNeg(c: Counter): bool = c.n >= 0",
        "```",
        "",
      ].join("\n"));

      const [eqRes, divRes] = await Promise.all([
        compareSpecs(v1, v2Eq, { samples: 200, steps: 10 }),
        compareSpecs(v1, v2Div, { samples: 200, steps: 10 }),
      ]);
      expect(eqRes.equivalent).toBe(true);
      expect(eqRes.simulation?.ok).toBe(true);
      expect(eqRes.proof?.ok).toBe(true);

      expect(divRes.equivalent).toBe(false);
      expect(divRes.simulation?.ok).toBe(false);
      expect(divRes.proof?.ok).toBe(false);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  }, 180_000);

  it.concurrent("expands collection type aliases in lemma headers and disambiguates colliding Event parameter destructors", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-dafny-alias-event-"));
    try {
      const specDir = path.join(scratch, "spec");
      fs.mkdirSync(specDir, { recursive: true });
      fs.writeFileSync(path.join(specDir, "ledger.md"), [
        "# Ledger",
        "",
        "## Actions",
        "",
        "### Record actions with aliased list types and shared transition parameter names",
        "",
        "```quint",
        "type Amount = List[int]",
        "type SiteAct = SiteOpen | SiteClose",
        "type RepoAct = RepoRead | RepoWrite",
        "type State = { values: Amount, steps: int }",
        "pure val initial: State = { values: List(), steps: 0 }",
        "pure def doSite(s: State, act: SiteAct, values: Amount): State = { values: values, steps: s.steps + 1 }",
        "pure def doRepo(s: State, act: RepoAct): State = { ...s, steps: s.steps + 1 }",
        "pure def alwaysNonNeg(s: State): bool = s.steps >= 0",
        "pure def lawAliasLength(values: Amount): bool = values.length() >= 0",
        "```",
        "",
      ].join("\n"));
      fs.writeFileSync(path.join(specDir, "ledger.proof.dfy"), [
        "lemma lawAliasLength_ensures(values: seq<int>)",
        "  ensures (lawAliasLength(values) == true)",
        "{",
        "}",
        "",
      ].join("\n"));

      const { memory, models } = await buildProjectModels(scratch);
      const units = proofUnits(scratch, [...models.values()], []);
      const u = units.find((x) => x.unit === "ledger.ts")!;
      expect(u.backend).toBe("direct-dafny");
      expect(u.dfy).toContain("lemma lawAliasLength_ensures(values: seq<int>)");
      expect(u.dfy).toContain("act_doSite: SiteAct");
      expect(u.dfy).toContain("act_doRepo: RepoAct");
      const proofText = fs.readFileSync(path.join(specDir, "ledger.proof.dfy"), "utf8");
      const res = await prove(memory, u, {
        proof: { file: u.proofFile, text: proofText },
        lib: LIB_TEXT,
        axioms: [],
      });
      expect(typeof res === "object" && "errors" in res).toBe(true);
      if (typeof res === "object" && "errors" in res) {
        expect(res.errors).toEqual([]);
        expect(res.unproved).toEqual([]);
        expect(res.total).toBeGreaterThan(0);
      }
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  }, 180_000);

  it.concurrent("mutateSpec distinguishes load-bearing (killed) vs redundant (survived) conjuncts", async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-mutate-test-"));
    try {
      const specFile = path.join(scratch, "wallet.md");
      fs.writeFileSync(specFile, [
        "# Wallet",
        "",
        "## Operations",
        "",
        "### Withdraw with one redundant conjunct",
        "",
        "```quint",
        "type Wallet = { balance: int }",
        "pure val initial: Wallet = { balance: 10 }",
        "pure val amountValues = Set(-2, 0, 3, 5, 12)",
        "pure def canWithdraw(w: Wallet, amount: int): bool = amount > 0 and w.balance >= amount and w.balance >= 0",
        "pure def withdraw(w: Wallet, amount: int): Wallet = { balance: w.balance - amount }",
        "pure def alwaysNonNeg(w: Wallet): bool = w.balance >= 0 and w.balance >= -10",
        "```",
        "",
      ].join("\n"));

      const res = await mutateSpec(specFile, { samples: 500, steps: 10 });
      const guardMutants = res.mutants.filter((m) => m.kind === "guard" && m.def === "canWithdraw");
      expect(guardMutants.length).toBe(3);
      const loadBearing = guardMutants.find((m) => m.expr.includes("w.balance >= amount"));
      expect(loadBearing?.status).toBe("killed");
      const redundantGuard = guardMutants.find((m) => m.expr.includes("w.balance >= 0"));
      expect(redundantGuard?.status).toBe("survived");

      const invMutants = res.mutants.filter((m) => m.kind === "invariant" && m.def === "alwaysNonNeg");
      expect(invMutants.length).toBe(2);
      expect(invMutants.find((m) => m.expr.includes("w.balance >= 0"))?.status).toBe("killed");
      expect(invMutants.find((m) => m.expr.includes("w.balance >= -10"))?.status).toBe("survived");
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  }, 180_000);
});

describe("direct Dafny match arms", () => {
  it("stops at a wildcard arm that is not last instead of emitting `undefined` as its test", () => {
    const INT = { kind: "int" };
    const COLOUR = { kind: "const", name: "Colour" };
    const decl = { name: "Colour", base: "Colour", module: "spec", type: { kind: "sum", fields: [{ fieldName: "Red" }, { fieldName: "Blue" }] } };
    let nextId = 1;
    const inferred = new Map<number, unknown>();
    const node = (e: any, t: unknown) => { e.id = nextId++; inferred.set(e.id, t); return e; };
    const name = (n: string, t: unknown = INT) => node({ kind: "name", name: n }, t);
    const int = (value: number) => node({ kind: "int", value }, INT);
    const arm = (tag: string, value: number) => [node({ kind: "str", value: tag }, { kind: "str" }), node({ kind: "lambda", params: [{ name: "_" }], expr: int(value) }, INT)];
    const emit = (body: unknown) => emitDafnyModule({
      name: "spec", source: "spec.qnt", localTypedefs: [decl], typedefs: [decl], vals: [], consts: [],
      funs: [{ name: "f", expr: { params: [node({ name: "c" }, COLOUR)], expr: body } }],
      roles: { transitions: [], stateType: undefined, always: [], steps: [], laws: [], sender: undefined, output: undefined, refines: undefined, opaques: [] },
      types: {
        fields: (t: any) => t?.fields ?? [],
        typedef: () => decl,
        resolve: (t: any) => t?.kind === "const" ? decl.type : t,
        payload: (f: any) => f?.payload,
        tagged: (t: any) => !!t?.fields?.some((f: any) => f.payload),
        setElem: (t: any) => t.elem, keyOf: (t: any) => t.arg,
        named: (t: any) => t?.kind === "const" ? decl : undefined,
        ownerOf: () => decl,
        holdsSet: () => false,
      },
      inferred: (id: number) => inferred.get(id), typeOf: (id: number) => inferred.get(id) ?? INT,
      sig: () => ({ params: [{ name: "c", type: COLOUR }], result: INT }),
      variants: new Set(["Red", "Blue"]), localNames: new Set(["f"]), cameFrom: new Map(), simulatorOnly: new Set(),
    } as any);
    const first = emit(node({ kind: "app", opcode: "matchVariant", args: [name("c", COLOUR), ...arm("_", 1), ...arm("Red", 2)] }, INT));
    expect(first).not.toContain("undefined");
    expect(first).toContain("function f(c: Colour): int\n{\n  1\n}");
    const middle = emit(node({ kind: "app", opcode: "matchVariant", args: [name("c", COLOUR), ...arm("Red", 2), ...arm("_", 1), ...arm("Blue", 3)] }, INT));
    expect(middle).not.toContain("undefined");
    expect(middle).toContain("(if c.Red? then 2 else 1)");
  });
});
