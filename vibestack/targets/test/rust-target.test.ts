import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ResolvedOwnerConfig } from "../../config.ts";
import type { Model } from "../../gen.ts";
import { emitRustOwner } from "../../gen/rust.ts";
import { readSpecs, type Spec } from "../../parse.ts";
import type { Step } from "../../simulate.ts";
import { ensureClippyConfDir, replayRustBatch, rustTarget } from "../rust.ts";
import {
  compileSpecsWithQuint,
  createTempTracker,
  makeTestMemory,
  makeTestOwnerConfig,
  writeEmittedFiles,
} from "./_helpers.ts";

const temps = createTempTracker();
const makeTempDir = temps.makeTempDir;
const prevCargoTargetDir = process.env.CARGO_TARGET_DIR;
const sharedCargoTargetDir = prevCargoTargetDir || path.join(os.tmpdir(), "vibestack-rust-test-target");

beforeAll(() => {
  fs.mkdirSync(sharedCargoTargetDir, { recursive: true });
  process.env.CARGO_TARGET_DIR = sharedCargoTargetDir;
});

afterAll(() => {
  if (prevCargoTargetDir === undefined) delete process.env.CARGO_TARGET_DIR;
  else process.env.CARGO_TARGET_DIR = prevCargoTargetDir;
  temps.cleanup();
});

function makeRustOwnerConfig(overrides: Partial<ResolvedOwnerConfig> = {}): ResolvedOwnerConfig {
  return makeTestOwnerConfig("rust", "cargo", "cargo", { runtime: "effect", ...overrides });
}

const makeMemory = makeTestMemory;

const initialOrderState = () => ({
  status: { tag: "Draft" },
  tags: [],
  meta: Object.create(null),
  total: "0",
  limit: "1000",
  history: [],
});

async function compileSpecs(specs: Spec[]): Promise<Map<string, Model>> {
  return (await compileSpecsWithQuint(specs, makeTempDir("vs-rust-qnt-"))).models;
}

function writeEmittedCrate(ownerDir: string, files: readonly { path: string; content: string }[]): string {
  const genDir = path.join(ownerDir, "gen");
  writeEmittedFiles(genDir, files);
  return genDir;
}

function runCargoCmd(args: string[], cwd: string): string {
  try {
    return execFileSync("cargo", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (err: any) {
    const out = `${err?.stdout ?? ""}\n${err?.stderr ?? ""}`;
    if (!args.includes("--offline") && /download|network|connect|query/i.test(out)) {
      return execFileSync("cargo", [args[0], "--offline", ...args.slice(1)], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    }
    throw new Error(`cargo ${args.join(" ")} failed:\n${out}`, { cause: err });
  }
}

const ORDER_SPEC_MD = `# Order Machine

## Types

### Order types

\`\`\`quint
import num.* from "./num"

type Role = Customer | Admin

type Status = Draft | Paid({ amount: U64, note: str }) | Cancelled

type Effect = Notify({ target: str }) | Charge({ amount: U64 })

type Geo = { lat: int, lng: int }

type State = {
  status: Status,
  tags: Set[str],
  meta: str -> int,
  total: I64,
  limit: U64,
  history: List[int]
}

type StepOut = { state: State, out: List[Effect] }
\`\`\`

## Helpers

### Validation and math

\`\`\`quint
pure def validGeo(g: Geo): bool = -90 <= g.lat and g.lat <= 90 and -180 <= g.lng and g.lng <= 180

pure def truncDiv(a: int, b: int): int = if (b == 0) 0 else a / b

pure def truncMod(a: int, b: int): int = if (b == 0) 0 else a % b

pure def isAdmin(r: Role): bool = r == Admin
\`\`\`

## Transitions

### Initial state

\`\`\`quint
pure val initial: State = {
  status: Draft,
  tags: Set(),
  meta: Map(),
  total: 0,
  limit: 1000,
  history: List()
}
\`\`\`

### Pay an order

\`\`\`quint
pure def canPay(s: State, amount: U64, by: Role): bool =
  s.status == Draft and amount > 0 and amount <= s.limit and (by == Customer or by == Admin)

pure def pay(s: State, amount: U64, note: str, key: str, tag: str, by: Role): StepOut = {
  state: {
    ...s,
    status: Paid({ amount: amount, note: note }),
    tags: s.tags.union(Set(tag)),
    meta: s.meta.put(key, 42),
    total: s.total + amount,
    history: s.history.append(1)
  },
  out: List(Charge({ amount: amount }), Notify({ target: note }))
}
\`\`\`

### Cancel an order

\`\`\`quint
pure def canCancel(s: State, by: Role): bool =
  by == Admin and s.status != Cancelled

pure def cancel(s: State, by: Role): State = {
  ...s,
  status: Cancelled
}
\`\`\`

## Invariants

### Always non-negative total

\`\`\`quint
pure def alwaysNonNegative(s: State): bool = s.total >= 0
\`\`\`
`;

const SECRET_OPAQUE_SPEC_MD = `# Secret and Opaque Vault

## Types

### Vault types

\`\`\`quint
type SecretCard = str

type Vault = {
  card: SecretCard,
  score: int,
  last4: str
}
\`\`\`

## Opaque

### External risk scorer

\`\`\`quint
const riskScore: (int) => int
\`\`\`

## Transitions

### Initial vault

\`\`\`quint
pure val initial: Vault = {
  card: "",
  score: 0,
  last4: ""
}
\`\`\`

### Store card

\`\`\`quint
pure def declassifyLast4(c: SecretCard): str = c

pure def canStore(v: Vault, amount: int): bool = amount >= 0

pure def store(v: Vault, card: SecretCard, amount: int): Vault = {
  card: card,
  score: riskScore(amount),
  last4: declassifyLast4(card)
}
\`\`\`

## Invariants

### Always non-negative score

\`\`\`quint
pure def alwaysScoreNonNeg(v: Vault): bool = v.score >= 0
\`\`\`
`;

async function emitOrderFixture(prefix: string, namespace: string) {
  const root = makeTempDir(prefix);
  const specs = readSpecs(root, { "spec/order.md": ORDER_SPEC_MD });
  const orderSpec = specs.find((s) => s.name === "order")!;
  const models = await compileSpecs(specs);
  const owner = makeRustOwnerConfig();
  const emitted = emitRustOwner({ root, ownerDir: root, namespace, owner, specs, models, needed: ["num", "order"] });
  return { root, specs, orderSpec, models, owner, emitted };
}

describe("Mode-1 Rust native emitter & TargetBackend", () => {
  it("emits a #![no_std] #![forbid(unsafe_code)] crate passing cargo check, clippy, replay + wire roundtrip, and security/numeric tests", async () => {
    const { root, orderSpec, models, owner, emitted } = await emitOrderFixture("vs-rust-order-", "acme-orders");

    const paths = emitted.files.map((f) => f.path);
    expect(paths).toContain("Cargo.toml");
    expect(paths).toContain("src/lib.rs");
    expect(paths).toContain("src/_machine.rs");
    expect(paths).toContain("src/order.rs");
    expect(paths).toContain("tests/replay.rs");

    const cargoToml = emitted.files.find((f) => f.path === "Cargo.toml")!.content;
    expect(cargoToml).not.toContain("ruint");
    const libRs = emitted.files.find((f) => f.path === "src/lib.rs")!.content;
    expect(libRs).toContain("#![no_std]");
    expect(libRs).toContain("#![forbid(unsafe_code)]");

    const genDir = writeEmittedCrate(root, emitted.files);
    const manifest = path.join(genDir, "Cargo.toml");

    // 1. Verify pure #![no_std] build without default json feature
    runCargoCmd(["check", "--manifest-path", manifest, "--no-default-features"], root);

    // 2. Verify full typecheck & clippy (-D unwrap_used -D expect_used -D panic) via rustTarget.typecheck
    const tc = await rustTarget.typecheck({ root, ownerDir: root, dirPrefix: "", owner, memory: makeMemory(root) });
    expect(tc?.ok, tc?.detail).toBe(true);

    // 3. Verify replay + JSON wire roundtrip including adversarial map keys (__proto__, constructor, $x)
    const payMeta = Object.create(null);
    payMeta["__proto__"] = 42;
    const payState = {
      status: { tag: "Paid", amount: "250", note: "receipt-1" },
      tags: ["vip"],
      meta: payMeta,
      total: "250",
      limit: "1000",
      history: [1],
    };
    const cancelState = {
      ...payState,
      status: { tag: "Cancelled" },
    };
    const traces: Step[][] = [[
      { state: initialOrderState() },
      {
        event: {
          type: "pay",
          amount: "250",
          note: "receipt-1",
          key: "__proto__",
          tag: "vip",
          by: "Customer",
          extraIgnoredField: "should-be-stripped",
        } as unknown as Step["event"],
        state: payState,
        out: [
          { tag: "Charge", amount: "250" },
          { tag: "Notify", target: "receipt-1" },
        ],
      },
      {
        event: { type: "cancel", by: "Admin" } as unknown as Step["event"],
        state: cancelState,
        out: [],
      },
    ]];

    const replayRes = await rustTarget.replay!({
      root,
      ownerDir: root,
      owner,
      spec: orderSpec,
      model: models.get("order")!,
      traces,
      wireRoundtrip: true,
      memory: makeMemory(root),
    });
    expect(replayRes.ok, replayRes.detail).toBe(true);

    // 4. Write an extra Rust integration test checking Valid*, multi-receipt Accepted,
    //    truncating div/mod, i64::MIN / -1 overflow safety, adversarial map keys, and negative wire rejection
    const extraTest = `
use acme_orders_gen::_machine::{
    checked_div_i64, checked_rem_i64, file_receipt, CoreError, Sender,
};
use acme_orders_gen::order::{
    accept, initial, parse_event_str, parse_state_str, trunc_div, trunc_mod,
    Event, Geo, Role, ValidGeo,
};
use std::collections::BTreeMap;

#[test]
fn semantics_and_capabilities() -> Result<(), String> {
    // Truncating division and remainder across all 4 sign quadrants
    assert_eq!(trunc_div(-7, 2), -3);
    assert_eq!(trunc_mod(-7, 2), -1);
    assert_eq!(trunc_div(7, -2), -3);
    assert_eq!(trunc_mod(7, -2), 1);
    assert_eq!(trunc_div(-7, -2), 3);
    assert_eq!(trunc_mod(-7, -2), -1);

    // i64::MIN / -1 and % -1 return Err(CoreError::Overflow) instead of panicking
    assert_eq!(checked_div_i64(i64::MIN, -1), Err(CoreError::Overflow));
    assert_eq!(checked_rem_i64(i64::MIN, -1), Err(CoreError::Overflow));
    assert_eq!(checked_div_i64(10, 0), Err(CoreError::DivisionByZero));

    // ValidGeo TryFrom enforcement
    assert!(ValidGeo::try_from(Geo { lat: 45, lng: -122 }).is_ok());
    assert!(ValidGeo::try_from(Geo { lat: 95, lng: 0 }).is_err());

    // Multi-receipt Accepted borrowing &Accepted for 2+ effects
    let s0 = initial();
    let ev = Event::Pay {
        amount: 50,
        note: String::from("ok"),
        key: String::from("constructor"),
        tag: String::from("t1"),
    };
    let sender = Sender::authenticated(Role::Customer);
    let (step_out, accepted) = accept(&s0, &ev, &sender).map_err(|e| format!("{:?}", e))?;
    assert_eq!(step_out.out.len(), 2);
    let r1 = file_receipt(&accepted, step_out.out[0].clone());
    let r2 = file_receipt(&accepted, step_out.out[1].clone());
    assert_eq!(r1.effect(), &step_out.out[0]);
    assert_eq!(r2.effect(), &step_out.out[1]);

    // Map with adversarial keys serializes cleanly with ZERO '$'-prefix
    let mut s_map = initial();
    let mut m = BTreeMap::new();
    m.insert(String::from("__proto__"), 1);
    m.insert(String::from("constructor"), 2);
    s_map.meta = m;
    let json = serde_json::to_string(&s_map).map_err(|e| e.to_string())?;
    assert!(json.contains("\\"__proto__\\":1"));
    assert!(json.contains("\\"constructor\\":2"));
    assert!(!json.contains("$__proto__"));
    let parsed_back = parse_state_str(&json).ok_or_else(|| String::from("roundtrip failed"))?;
    assert_eq!(parsed_back, s_map);

    // Negative wire validation checks:
    // 1) Unknown field in state rejected
    assert!(parse_state_str(r#"{"status":{"tag":"Draft"},"tags":[],"meta":{},"total":"0","limit":"10","history":[],"extra":1}"#).is_none());
    // 2) Unknown field in event ignored & stripped
    assert!(parse_event_str(r#"{"type":"cancel","unknownExtra":123}"#).is_some());
    // 3) SafeInt > 2^53 - 1 rejected
    assert!(parse_state_str(r#"{"status":{"tag":"Draft"},"tags":[],"meta":{},"total":"0","limit":"10","history":[9007199254740992]}"#).is_none());
    // 4) Non-canonical decimal strings rejected for I64/U64
    assert!(parse_state_str(r#"{"status":{"tag":"Draft"},"tags":[],"meta":{},"total":"01","limit":"10","history":[]}"#).is_none());
    assert!(parse_state_str(r#"{"status":{"tag":"Draft"},"tags":[],"meta":{},"total":"-0","limit":"10","history":[]}"#).is_none());
    assert!(parse_state_str(r#"{"status":{"tag":"Draft"},"tags":[],"meta":{},"total":"+1","limit":"10","history":[]}"#).is_none());
    // 5) JSON number instead of decimal string rejected for U64
    assert!(parse_state_str(r#"{"status":{"tag":"Draft"},"tags":[],"meta":{},"total":"0","limit":10,"history":[]}"#).is_none());
    // 6) Duplicate set element rejected
    assert!(parse_state_str(r#"{"status":{"tag":"Draft"},"tags":["a","a"],"meta":{},"total":"0","limit":"10","history":[]}"#).is_none());

    Ok(())
}
`;
    fs.writeFileSync(path.join(genDir, "tests", "semantics.rs"), extraTest, "utf8");
    runCargoCmd(["test", "--manifest-path", manifest, "--test", "semantics"], root);
  }, 60_000);

  it("enforces Secret redaction and Opaque trait replay end-to-end", async () => {
    const root = makeTempDir("vs-rust-vault-");
    const specs = readSpecs(root, { "spec/vault.md": SECRET_OPAQUE_SPEC_MD });
    const vaultSpec = specs.find((s) => s.name === "vault")!;
    const models = await compileSpecs(specs);
    const owner = makeRustOwnerConfig();
    const emitted = emitRustOwner({
      root,
      ownerDir: root,
      namespace: "vault",
      owner,
      specs,
      models,
      needed: ["vault"],
    });

    const vaultRs = emitted.files.find((f) => f.path === "src/vault.rs")!.content;
    expect(vaultRs).toContain("pub trait Opaque");
    expect(vaultRs).toContain("<Secret:SecretCard>");
    expect(vaultRs).not.toContain("impl core::fmt::Display for SecretCard");
    expect(vaultRs).not.toContain("serde::Serialize");

    const genDir = writeEmittedCrate(root, emitted.files);
    const tc = await rustTarget.typecheck({ root, ownerDir: root, dirPrefix: "", owner, memory: makeMemory(root) });
    expect(tc?.ok, tc?.detail).toBe(true);

    const traces: Step[][] = [[
      {
        state: { card: "", score: 0, last4: "" },
        tables: {
          riskScore: {
            rows: [[[100], 7]],
            otherwise: 1,
          },
        },
      },
      {
        event: { type: "store", card: "4242-secret", amount: 100 } as unknown as Step["event"],
        state: { card: "4242-secret", score: 7, last4: "4242-secret" },
      },
    ]];

    const replayRes = await rustTarget.replay!({
      root,
      ownerDir: root,
      owner,
      spec: vaultSpec,
      model: models.get("vault")!,
      traces,
      wireRoundtrip: true,
      memory: makeMemory(root),
    });
    expect(replayRes.ok, replayRes.detail).toBe(true);

    const secretTest = `
use vault_gen::vault::{parse_state_str, step, Event, Opaque};

struct FixedRisk;
impl Opaque for FixedRisk {
    fn risk_score(&self, p0: i64) -> i64 { if p0 > 50 { 9 } else { 1 } }
}

#[test]
fn secret_redacts_debug_and_uses_opaque() -> Result<(), String> {
    let s0 = parse_state_str(r#"{"card":"super-secret-pan","score":0,"last4":""}"#)
        .ok_or_else(|| String::from("parse_state failed"))?;
    let dbg = format!("{:?}", s0);
    assert!(dbg.contains("<Secret:SecretCard>"), "expected redacted debug, got {}", dbg);
    assert!(!dbg.contains("super-secret-pan"), "secret leaked into Debug output!");

    let ev = vault_gen::vault::parse_event_str(r#"{"type":"store","card":"9999","amount":80}"#)
        .ok_or_else(|| String::from("parse_event failed"))?;
    let s1 = step(&s0, &ev, &FixedRisk);
    assert_eq!(s1.score, 9);
    assert_eq!(s1.last4, "9999");
    let _ = Event::Store { card: s1.card.clone(), amount: 1 };
    Ok(())
}
`;
    fs.writeFileSync(path.join(genDir, "tests", "secret_check.rs"), secretTest, "utf8");
    runCargoCmd(["test", "--manifest-path", path.join(genDir, "Cargo.toml"), "--test", "secret_check"], root);
  }, 60_000);

  it("supports UniFFI attributes when faces.uniffi is enabled and implements TargetBackend helpers", async () => {
    const root = makeTempDir("vs-rust-uniffi-");
    const specs = readSpecs(root, { "spec/order.md": ORDER_SPEC_MD });
    const models = await compileSpecs(specs);
    const owner = makeRustOwnerConfig({
      faces: { effect: false, store: false, react: false, uniffi: true, hypothesis: false },
    });
    const emitted = emitRustOwner({
      root,
      ownerDir: root,
      namespace: "mobile-core",
      owner,
      specs,
      models,
      needed: ["num", "order"],
    });
    const orderRs = emitted.files.find((f) => f.path === "src/order.rs")!.content;
    const libRs = emitted.files.find((f) => f.path === "src/lib.rs")!.content;
    expect(orderRs).toContain(`#[cfg_attr(feature = "uniffi", derive(uniffi::Record))]`);
    expect(orderRs).toContain(`#[cfg_attr(feature = "uniffi", derive(uniffi::Enum))]`);
    expect(libRs).toContain(`uniffi::setup_scaffolding!();`);

    writeEmittedCrate(root, emitted.files);
    const fp = await rustTarget.fingerprint(root);
    expect(fp.id).toBe("rust");
    expect(fp.version).toContain("rustc");
    expect(rustTarget.isTestFile?.("tests/replay.rs")).toBe(true);
    expect(rustTarget.isTestFile?.("src/lib.rs")).toBe(false);

    const hash1 = rustTarget.inputFingerprint?.(root, "types", "normal");
    expect(hash1).toBeTruthy();
    const stamps = rustTarget.fastStamps?.(root, root) ?? [];
    expect(stamps.length).toBeGreaterThanOrEqual(4);

    const kaniRes = await rustTarget.verify?.({
      root,
      ownerDir: root,
      dirPrefix: "",
      owner: makeRustOwnerConfig({
        stages: { types: "cargo", tests: "cargo", explore: "skip", verify: "kani" },
      }),
      specs,
      models,
      memory: makeMemory(root),
    });
    expect(kaniRes).toBeDefined();
  });

  it("emits _conformance, _machine, _kinds, _emulate, properties, CoreError: Error, step_inv, and enforces policy lint + split clippy + replay cache", async () => {
    const root = makeTempDir("vs-rust-parity-");
    fs.mkdirSync(path.join(root, "emulators"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "emulators", "manifest.json"),
      JSON.stringify({
        version: 1,
        entries: [{ service: "leaderboard", kind: "http", provider: "vibestack-custom", baseUrlEnv: "LEADERBOARD_BASE_URL", files: [], status: "verified", contractHash: "abc" }],
      }),
      "utf8",
    );
    const specs = readSpecs(root, { "spec/order.md": ORDER_SPEC_MD });
    const orderSpec = specs.find((s) => s.name === "order")!;
    const models = await compileSpecs(specs);
    const orderModel = models.get("order")!;
    models.set("order", {
      ...orderModel,
      ir: {
        ...orderModel.ir,
        evaluatedInstances: [
          {
            name: "payRoute",
            kind: "endpoint",
            typeName: "Endpoint",
            value: { method: "Post", path: "/api/orders/:id/pay", does: "pay", as: "Customer" },
            doc: "Pay an order route",
          },
          {
            name: "readRoute",
            kind: "endpoint",
            typeName: "Endpoint",
            value: { method: "Get", path: "/api/orders/:id", does: "", as: "" },
          },
        ],
      },
    });
    const owner = makeRustOwnerConfig({
      faces: { effect: false, store: false, react: false, uniffi: false, hypothesis: false, proptest: true },
    });
    const emitted = emitRustOwner({
      root,
      ownerDir: root,
      namespace: "parity-orders",
      owner,
      specs,
      models,
      needed: ["num", "order"],
    });

    const paths = emitted.files.map((f) => f.path);
    expect(paths).toContain("src/_conformance.rs");
    expect(paths).toContain("src/_emulate.rs");
    expect(paths).toContain("src/order_machine.rs");
    expect(paths).toContain("src/order_kinds.rs");
    expect(paths).toContain("tests/properties.rs");

    const machineBase = emitted.files.find((f) => f.path === "src/_machine.rs")!.content;
    expect(machineBase).toContain("impl core::error::Error for CoreError {}");
    const orderRs = emitted.files.find((f) => f.path === "src/order.rs")!.content;
    expect(orderRs).toContain("pub fn step_inv(");
    const kindsRs = emitted.files.find((f) => f.path === "src/order_kinds.rs")!.content;
    expect(kindsRs).toContain("/api/orders/{id}/pay");
    expect(kindsRs).toContain("ALL_ENDPOINTS");
    const emuRs = emitted.files.find((f) => f.path === "src/_emulate.rs")!.content;
    expect(emuRs).toContain("VIBESTACK_EMULATE_LEADERBOARD_URL");

    const genDir = writeEmittedCrate(root, emitted.files);
    const mem = makeMemory(root);

    const testRes = await rustTarget.runTests!({
      root,
      ownerDir: root,
      dirPrefix: "",
      owner,
      specs,
      mode: "normal",
      fresh: true,
      memory: mem,
    });
    expect(testRes?.ok, testRes?.detail).toBe(true);

    const parityTest = `
use parity_orders_gen::_conformance::{run_jsonl_v2_io, ConformanceDriver, StepResult};
use parity_orders_gen::_emulate::{leaderboard_url, resolve_service_url};
use parity_orders_gen::_machine::{CoreError, TypedSender};
use parity_orders_gen::order::{self, role_markers, Event, Role};
use parity_orders_gen::order_kinds::{assert_all_endpoints_registered, PAY_ROUTE, READ_ROUTE};
use parity_orders_gen::order_machine::{Machine, MemoryStore};
use std::io::Cursor;

struct TestDriver {
    machine: Machine<MemoryStore>,
}

impl ConformanceDriver for TestDriver {
    fn init(&mut self, _keys: Option<&[String]>) -> serde_json::Value {
        self.machine = Machine::new();
        serde_json::to_value(self.machine.get().expect("get")).expect("to_value")
    }
    fn step(&mut self, _key: &str, event: serde_json::Value, by: Option<serde_json::Value>) -> StepResult {
        let role = by.as_ref().and_then(order::parse_sender).expect("sender");
        let sender = parity_orders_gen::_machine::Sender::authenticated(role);
        match self.machine.receive(&event, &sender) {
            Ok(out) => StepResult::applied(serde_json::to_value(&out.state).expect("st")),
            Err(_) => StepResult::refused(serde_json::to_value(self.machine.get().expect("g")).expect("v"), "rejected", "guard"),
        }
    }
}

#[test]
fn parity_runtime_and_conformance() {
    let err: &dyn core::error::Error = &CoreError::Rejected;
    assert!(err.to_string().contains("rejected"));

    let m = Machine::new();
    let customer = TypedSender::<Role, role_markers::Customer>::authenticated(Role::Customer);
    let out = m.send_pay(&customer, 100, String::from("n"), String::from("k"), String::from("t")).expect("pay");
    assert_eq!(out.state.total, 100);
    assert!(order::step_inv(&order::initial(), &out.state));

    assert_eq!(PAY_ROUTE.axum_path, "/api/orders/{id}/pay");
    assert_eq!(READ_ROUTE.axum_path, "/api/orders/{id}");
    assert!(assert_all_endpoints_registered(&["payRoute", "readRoute"]).is_ok());
    assert!(assert_all_endpoints_registered(&["payRoute"]).is_err());

    assert_eq!(leaderboard_url("http://default.local"), "http://default.local");
    assert_eq!(resolve_service_url("leaderboard", "http://fallback"), "http://fallback");

    let input = concat!(
        "{}\\n",
        "{\\"event\\":{\\"type\\":\\"pay\\",\\"amount\\":\\"50\\",\\"note\\":\\"a\\",\\"key\\":\\"k\\",\\"tag\\":\\"t\\"},\\"by\\":\\"Customer\\"}\\n",
        "{\\"raw\\":{\\"type\\":\\"nope\\"},\\"by\\":\\"Customer\\"}\\n",
        "{\\"op\\":\\"close\\"}\\n"
    );
    let mut driver = TestDriver { machine: Machine::new() };
    let mut out_buf = Vec::new();
    run_jsonl_v2_io(&mut driver, Cursor::new(input.as_bytes()), &mut out_buf).expect("run_jsonl_v2");
    let lines: Vec<serde_json::Value> = String::from_utf8(out_buf)
        .expect("utf8")
        .lines()
        .map(|l| serde_json::from_str(l).expect("json"))
        .collect();
    assert_eq!(lines.len(), 3);
    assert!(lines[0].get("state").is_some());
    assert_eq!(lines[1].get("outcome").and_then(|v| v.as_str()), Some("accepted"));
    assert_eq!(lines[2].get("outcome").and_then(|v| v.as_str()), Some("refused"));
    for line in &lines {
        for k in line.as_object().expect("obj").keys() {
            assert!(matches!(k.as_str(), "state" | "out" | "receipts" | "outcome"), "illegal key: {}", k);
        }
    }
    let _ = Event::Cancel;
}
`;
    fs.writeFileSync(path.join(genDir, "tests", "parity.rs"), parityTest, "utf8");
    runCargoCmd(["test", "--manifest-path", path.join(genDir, "Cargo.toml"), "--test", "parity"], root);

    const traces: Step[][] = [[{ state: initialOrderState() }]];
    const r1 = await rustTarget.replay!({ root, ownerDir: root, owner, spec: orderSpec, model: models.get("order")!, traces, wireRoundtrip: true, memory: mem });
    expect(r1.ok, r1.detail).toBe(true);
    const r2 = await rustTarget.replay!({ root, ownerDir: root, owner, spec: orderSpec, model: models.get("order")!, traces, wireRoundtrip: true, memory: mem });
    expect(r2.ok).toBe(true);
    expect(r2.summary).toContain("cached");

    fs.mkdirSync(path.join(root, "src"), { recursive: true });
    fs.writeFileSync(path.join(root, "src", "lib.rs"), "pub fn bad() { unsafe {} }\n", "utf8");
    const policyFail = await rustTarget.typecheck({ root, ownerDir: root, dirPrefix: "", owner, memory: makeMemory(root) });
    expect(policyFail?.ok).toBe(false);
    expect(policyFail?.detail).toContain("rust/unsafe");
  }, 90_000);

  it("enforces single-pass CLIPPY_CONF_DIR, cargo fmt --check, kind-scoped fingerprints, workspace-unified replay, and zero-clone codegen", async () => {
    const { root, orderSpec, models, owner, emitted } = await emitOrderFixture("vs-rust-opt-", "opt-orders");

    const orderRs = emitted.files.find((f) => f.path === "src/order.rs")!.content;
    expect(orderRs).toContain("fn step_unchecked(");
    expect(orderRs).toContain("crate::_machine::wire_de");
    expect(orderRs).not.toContain("input.clone()");
    const machineRs = emitted.files.find((f) => f.path === "src/order_machine.rs")!.content;
    expect(machineRs).toContain("self.events.receiver_count() > 0");
    const replayRs = emitted.files.find((f) => f.path === "tests/replay.rs")!.content;
    expect(replayRs).toContain("core::mem::replace(&mut current");
    expect(replayRs).not.toContain("let mut _before = current.clone();");

    writeEmittedCrate(root, emitted.files);
    fs.mkdirSync(path.join(root, "crates", "app", "src"), { recursive: true });
    fs.mkdirSync(path.join(root, "crates", "app", "tests"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "Cargo.toml"),
      '[workspace]\nmembers = ["gen", "crates/app"]\nresolver = "2"\n',
      "utf8",
    );
    fs.writeFileSync(
      path.join(root, "crates", "app", "Cargo.toml"),
      [
        "[package]",
        'name = "opt-app"',
        'version = "0.1.0"',
        'edition = "2021"',
        "",
        "[dependencies]",
        'opt_orders_gen = { path = "../../gen" }',
        "",
      ].join("\n"),
      "utf8",
    );
    fs.writeFileSync(
      path.join(root, "crates", "app", "src", "lib.rs"),
      "#![forbid(unsafe_code)]\n\npub fn zero_total() -> i64 {\n    opt_orders_gen::order::initial().total\n}\n",
      "utf8",
    );
    fs.writeFileSync(
      path.join(root, "crates", "app", "tests", "smoke.rs"),
      "#[test]\nfn allows_unwrap_in_tests() {\n    let v = opt_app::zero_total().checked_add(0).unwrap();\n    assert_eq!(v, 0);\n}\n",
      "utf8",
    );

    const confDir = ensureClippyConfDir(root, root);
    expect(confDir).toBeDefined();
    const clippyToml = fs.readFileSync(path.join(confDir!, "clippy.toml"), "utf8");
    expect(clippyToml).toContain("allow-unwrap-in-tests = true");
    expect(clippyToml).toContain("allow-expect-in-tests = true");
    expect(clippyToml).toContain("allow-panic-in-tests = true");
    expect(clippyToml).toContain("allow-dbg-in-tests = true");

    const tcPass = await rustTarget.typecheck({ root, ownerDir: root, dirPrefix: "", owner, memory: makeMemory(root) });
    expect(tcPass?.ok, tcPass?.detail).toBe(true);

    // Single-pass clippy still denies unwrap_used in src/ while allowing it in tests/
    fs.writeFileSync(
      path.join(root, "crates", "app", "src", "lib.rs"),
      "#![forbid(unsafe_code)]\n\npub fn zero_total() -> i64 {\n    let t = opt_orders_gen::order::initial().total;\n    t.checked_add(0).unwrap()\n}\n",
      "utf8",
    );
    const tcUnwrapFail = await rustTarget.typecheck({ root, ownerDir: root, dirPrefix: "", owner, memory: makeMemory(root) });
    expect(tcUnwrapFail?.ok).toBe(false);
    expect(tcUnwrapFail?.detail).toContain("unwrap_used");

    // cargo fmt --check catches unformatted user code and can be skipped via stages.lint = "skip"
    fs.writeFileSync(
      path.join(root, "crates", "app", "src", "lib.rs"),
      "#![forbid(unsafe_code)]\npub fn zero_total()->i64{opt_orders_gen::order::initial().total}\n",
      "utf8",
    );
    const tcFmtFail = await rustTarget.typecheck({ root, ownerDir: root, dirPrefix: "", owner, memory: makeMemory(root) });
    expect(tcFmtFail?.ok).toBe(false);
    expect(tcFmtFail?.summary).toContain("cargo fmt");

    const skipLintOwner = makeRustOwnerConfig({
      stages: { ...owner.stages, lint: "skip" } as ResolvedOwnerConfig["stages"],
    });
    const tcSkipFmt = await rustTarget.typecheck({ root, ownerDir: root, dirPrefix: "", owner: skipLintOwner, memory: makeMemory(root) });
    expect(tcSkipFmt?.ok, tcSkipFmt?.detail).toBe(true);

    // Restore formatted code and verify kind-scoped fingerprints
    fs.writeFileSync(
      path.join(root, "crates", "app", "src", "lib.rs"),
      "#![forbid(unsafe_code)]\n\npub fn zero_total() -> i64 {\n    opt_orders_gen::order::initial().total\n}\n",
      "utf8",
    );
    const driverFp1 = rustTarget.inputFingerprint!(root, "driver", "normal");
    const testsFp1 = rustTarget.inputFingerprint!(root, "tests", "normal");
    fs.appendFileSync(path.join(root, "crates", "app", "tests", "smoke.rs"), "// test edit\n");
    const driverFp2 = rustTarget.inputFingerprint!(root, "driver", "normal");
    const testsFp2 = rustTarget.inputFingerprint!(root, "tests", "normal");
    expect(driverFp2).toBe(driverFp1);
    expect(testsFp2).not.toBe(testsFp1);

    // Workspace-unified batched replay
    const traces: Step[][] = [[{ state: initialOrderState() }]];
    const batchOut = await replayRustBatch([
      { root, ownerDir: root, owner, spec: orderSpec, model: models.get("order")!, traces, wireRoundtrip: true, memory: makeMemory(root) },
    ]);
    expect(batchOut).toHaveLength(1);
    expect(batchOut[0]?.ok, batchOut[0]?.detail).toBe(true);
  }, 90_000);

  it("emits standalone [workspace] in gen/Cargo.toml when parent workspace omits gen, runs gen/tests/properties.rs, enforces --locked on frozen, and supports optional cargo audit/deny", async () => {
    const root = makeTempDir("vs-rust-ws-sec-");
    fs.mkdirSync(path.join(root, "crates", "app", "src"), { recursive: true });
    fs.writeFileSync(
      path.join(root, "Cargo.toml"),
      '[workspace]\nmembers = ["crates/app"]\nresolver = "2"\n',
      "utf8",
    );
    fs.writeFileSync(
      path.join(root, "crates", "app", "Cargo.toml"),
      '[package]\nname = "ws-app"\nversion = "0.1.0"\nedition = "2024"\n',
      "utf8",
    );
    fs.writeFileSync(
      path.join(root, "crates", "app", "src", "lib.rs"),
      "#![forbid(unsafe_code)]\n\npub fn answer() -> i32 {\n    42\n}\n",
      "utf8",
    );

    const specs = readSpecs(root, { "spec/order.md": ORDER_SPEC_MD });
    const models = await compileSpecs(specs);
    const owner = makeRustOwnerConfig({
      faces: { effect: false, store: false, react: false, uniffi: false, hypothesis: false, proptest: true },
    });

    const emittedStandalone = emitRustOwner({
      root,
      ownerDir: root,
      namespace: "ws-standalone",
      owner,
      specs,
      models,
      needed: ["num", "order"],
    });
    const standaloneCargo = emittedStandalone.files.find((f) => f.path === "Cargo.toml")!.content;
    expect(standaloneCargo).toContain("[workspace]");

    writeEmittedCrate(root, emittedStandalone.files);

    // Parent workspace omits gen -> gen/Cargo.toml has [workspace] and runTests runs BOTH workspace tests and gen/tests/properties.rs
    const testOk = await rustTarget.runTests!({
      root,
      ownerDir: root,
      dirPrefix: "",
      owner,
      specs,
      mode: "normal",
      fresh: true,
      memory: makeMemory(root),
    });
    expect(testOk?.ok, testOk?.detail).toBe(true);

    // When parent workspace DOES include gen, emitRustOwner omits [workspace] from gen/Cargo.toml
    const withGenRoot = makeTempDir("vs-rust-ws-with-gen-");
    fs.writeFileSync(path.join(withGenRoot, "Cargo.toml"), '[workspace]\nmembers = ["gen", "crates/app"]\n', "utf8");
    const emittedMember = emitRustOwner({
      root: withGenRoot,
      ownerDir: withGenRoot,
      namespace: "ws-member",
      owner,
      specs,
      models,
      needed: ["num", "order"],
    });
    expect(emittedMember.files.find((f) => f.path === "Cargo.toml")!.content).not.toContain("[workspace]");

    // frozen: true passes --locked when Cargo.lock exists and catches Cargo.lock drift
    const lockPath = path.join(root, "Cargo.lock");
    expect(fs.existsSync(lockPath)).toBe(true);
    const savedLock = fs.readFileSync(lockPath, "utf8");
    const tcFrozenOk = await rustTarget.typecheck({
      root,
      ownerDir: root,
      dirPrefix: "",
      owner,
      memory: makeMemory(root),
      frozen: true,
    } as Parameters<typeof rustTarget.typecheck>[0]);
    expect(tcFrozenOk?.ok, tcFrozenOk?.detail).toBe(true);

    fs.writeFileSync(lockPath, 'version = 4\n', "utf8");
    const tcFrozenDrift = await rustTarget.typecheck({
      root,
      ownerDir: root,
      dirPrefix: "",
      owner,
      memory: makeMemory(root),
      frozen: true,
    } as Parameters<typeof rustTarget.typecheck>[0]);
    expect(tcFrozenDrift?.ok).toBe(false);
    fs.writeFileSync(lockPath, savedLock, "utf8");

    // Optional cargo-audit and cargo-deny behavior via mocked PATH binaries
    const mockBinDir = makeTempDir("vs-rust-audit-bin-");
    const origPath = process.env.PATH ?? "";
    const fakeAudit = path.join(mockBinDir, "cargo-audit");
    const fakeDeny = path.join(mockBinDir, "cargo-deny");
    try {
      process.env.PATH = `${mockBinDir}${path.delimiter}${origPath}`;

      // 1. Real reported advisory fails typecheck
      fs.writeFileSync(
        fakeAudit,
        '#!/bin/sh\nif [ "$2" = "--version" ]; then echo "cargo-audit 0.22.0-mock"; exit 0; fi\necho "Crate: demo\\nID: RUSTSEC-2026-0001\\nerror: 1 vulnerability found!" >&2\nexit 1\n',
        { mode: 0o755 },
      );
      const tcAuditFail = await rustTarget.typecheck({
        root,
        ownerDir: root,
        dirPrefix: "",
        owner,
        memory: makeMemory(root),
      });
      expect(tcAuditFail?.ok).toBe(false);
      expect(tcAuditFail?.summary).toContain("cargo audit");
      expect(tcAuditFail?.detail).toContain("RUSTSEC-2026-0001");

      // 2. stages.audit = "skip" skips audit
      const skipAuditOwner = makeRustOwnerConfig({
        faces: owner.faces,
        stages: { ...owner.stages, audit: "skip" } as ResolvedOwnerConfig["stages"],
      });
      const tcAuditSkip = await rustTarget.typecheck({
        root,
        ownerDir: root,
        dirPrefix: "",
        owner: skipAuditOwner,
        memory: makeMemory(root),
      });
      expect(tcAuditSkip?.ok, tcAuditSkip?.detail).toBe(true);

      // 3. Offline advisory-db error gracefully skips
      fs.writeFileSync(
        fakeAudit,
        '#!/bin/sh\nif [ "$2" = "--version" ]; then echo "cargo-audit 0.22.1-mock"; exit 0; fi\necho "error: couldn\'t fetch advisory database: network unreachable" >&2\nexit 1\n',
        { mode: 0o755 },
      );
      const tcAuditOffline = await rustTarget.typecheck({
        root,
        ownerDir: root,
        dirPrefix: "",
        owner,
        memory: makeMemory(root),
      });
      expect(tcAuditOffline?.ok, tcAuditOffline?.detail).toBe(true);

      // 4. cargo-deny with deny.toml reports advisory failure
      fs.writeFileSync(path.join(root, "deny.toml"), "[advisories]\n", "utf8");
      fs.writeFileSync(
        fakeDeny,
        '#!/bin/sh\nif [ "$2" = "--version" ]; then echo "cargo-deny 0.16.0-mock"; exit 0; fi\necho "error[vulnerability]: RUSTSEC-2026-0002\\nadvisories FAILED" >&2\nexit 1\n',
        { mode: 0o755 },
      );
      const tcDenyFail = await rustTarget.typecheck({
        root,
        ownerDir: root,
        dirPrefix: "",
        owner,
        memory: makeMemory(root),
      });
      expect(tcDenyFail?.ok).toBe(false);
      expect(tcDenyFail?.summary).toContain("cargo deny");
      expect(tcDenyFail?.detail).toContain("RUSTSEC-2026-0002");
    } finally {
      process.env.PATH = origPath;
    }
  }, 90_000);

  it("finds the user's clippy config the way clippy does and merges allow keys at the top level", () => {
    const merged = (root: string, ownerDir: string): string | undefined => {
      const confDir = ensureClippyConfDir(root, ownerDir);
      return confDir === undefined ? undefined : fs.readFileSync(path.join(confDir, "clippy.toml"), "utf8");
    };
    const scenario = (files: Record<string, string>, ownerRel = ""): string | undefined => {
      const root = makeTempDir("vs-rust-clippy-");
      for (const [rel, content] of Object.entries(files)) {
        const file = path.join(root, rel);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content, "utf8");
      }
      return merged(root, path.join(root, ownerRel));
    };

    const fromRoot = scenario(
      { "clippy.toml": 'msrv = "1.80"\ndisallowed-methods = [{ path = "std::process::exit" }]\n' },
      "crates/app",
    );
    expect(fromRoot).toContain('msrv = "1.80"');
    expect(fromRoot).toContain("std::process::exit");
    expect(fromRoot).toContain("allow-unwrap-in-tests = true");

    const dotfile = scenario({ ".clippy.toml": 'msrv = "1.80"\n', "clippy.toml": 'msrv = "1.70"\n' });
    expect(dotfile).toContain('msrv = "1.80"');
    expect(dotfile).not.toContain('msrv = "1.70"');

    const quoted = scenario({ "clippy.toml": '"allow-unwrap-in-tests" = true\n' });
    expect(quoted?.split("allow-unwrap-in-tests").length).toBe(2);
    expect(quoted).toContain("allow-expect-in-tests = true");

    expect(scenario({ "clippy.toml": "'allow-expect-in-tests' = false\n" })).toBeUndefined();
    expect(scenario({ "clippy.toml": "allow-panic-in-tests = false\n" })).toBeUndefined();

    const trailingTable = scenario({
      "clippy.toml": 'msrv = "1.80"\n\n[[disallowed-methods]]\npath = "std::process::exit"\n',
    });
    expect(trailingTable?.indexOf("allow-unwrap-in-tests = true"))
      .toBeLessThan(trailingTable?.indexOf("[[disallowed-methods]]") ?? -1);
    expect(trailingTable).toContain('path = "std::process::exit"');

    const commented = scenario({ "clippy.toml": "# allow-unwrap-in-tests = false\n" });
    expect(commented).toContain("allow-unwrap-in-tests = true");

    const multilineArray = scenario({
      "clippy.toml": 'disallowed-names = [\n  ["foo"]\n]\nallow-unwrap-in-tests = true\n\n[[disallowed-methods]]\npath = "std::process::exit"\n',
    });
    expect(multilineArray?.split("allow-unwrap-in-tests").length).toBe(2);
    expect(multilineArray?.indexOf("allow-expect-in-tests = true"))
      .toBeLessThan(multilineArray?.indexOf("[[disallowed-methods]]") ?? -1);
    expect(multilineArray?.indexOf("allow-expect-in-tests = true"))
      .toBeGreaterThan(multilineArray?.indexOf('["foo"]') ?? -1);

    const multilineString = scenario({
      "clippy.toml": 'note = """\n[disallowed]\nallow-unwrap-in-tests = false\n"""\nallow-expect-in-tests = true\n\n[[disallowed-methods]]\npath = "std::process::exit"\n',
    });
    expect(multilineString).toContain("allow-unwrap-in-tests = true");
    expect(multilineString?.split("allow-expect-in-tests").length).toBe(2);
    expect(multilineString?.indexOf("allow-unwrap-in-tests = true"))
      .toBeLessThan(multilineString?.indexOf("[[disallowed-methods]]") ?? -1);

    const root = makeTempDir("vs-rust-clippy-");
    fs.mkdirSync(path.join(root, "crates/app/clippy.toml"), { recursive: true });
    fs.writeFileSync(path.join(root, "clippy.toml"), 'msrv = "1.80"\n', "utf8");
    expect(merged(root, path.join(root, "crates/app"))).toContain('msrv = "1.80"');

    const parent = makeTempDir("vs-rust-clippy-parent-");
    const nestedRoot = path.join(parent, "project");
    fs.mkdirSync(path.join(nestedRoot, "crates/app"), { recursive: true });
    fs.writeFileSync(
      path.join(parent, "clippy.toml"),
      'msrv = "1.80"\nallow-panic-in-tests = false\n',
      "utf8",
    );
    expect(merged(nestedRoot, path.join(nestedRoot, "crates/app"))).toBeUndefined();
    fs.writeFileSync(path.join(parent, "clippy.toml"), 'msrv = "1.80"\n', "utf8");
    const fromParent = merged(nestedRoot, path.join(nestedRoot, "crates/app"));
    expect(fromParent).toContain('msrv = "1.80"');
    expect(fromParent).toContain("allow-panic-in-tests = true");
  });
});
