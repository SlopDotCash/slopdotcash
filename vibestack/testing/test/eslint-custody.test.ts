import { describe, expect, it } from "vitest";

// The root config is plain JavaScript without declarations, so it is loaded
// through a variable specifier and read structurally.
async function custodyRule() {
  const specifier = "../../../eslint.config.js";
  const loaded = (await import(specifier)) as { default: readonly Record<string, unknown>[] };
  const entries = loaded.default;
  const pluginEntry = entries.find((entry) => {
    const plugins = entry.plugins as Record<string, { rules?: Record<string, unknown> }> | undefined;
    return plugins?.code?.rules?.custody !== undefined;
  });
  const plugins = pluginEntry?.plugins as Record<string, { rules: Record<string, unknown> }> | undefined;
  const wiring = entries.flatMap((entry) => {
    const rules = entry.rules as Record<string, unknown> | undefined;
    return rules && "code/custody" in rules ? [JSON.stringify(rules["code/custody"])] : [];
  });
  return { rule: plugins?.code?.rules?.custody, wiring };
}

async function custodyMessages(code: string, options?: unknown) {
  const [{ Linter }, { rule }] = await Promise.all([import("eslint"), custodyRule()]);
  if (rule === undefined) return [];
  const linter = new Linter();
  return linter.verify(code, {
    languageOptions: { ecmaVersion: 2024, sourceType: "module" },
    plugins: { code: { rules: { custody: rule } } },
    rules: { "code/custody": options === undefined ? "error" : ["error", options] },
  } as never);
}

const bypasses = [
  'import { ed25519 as curve } from "@noble/curves/ed25519.js"; curve.sign(message, key);',
  'import * as curves from "@noble/curves/ed25519.js"; curves.ed25519.sign(message, key);',
  'import { ed25519 } from "@noble/curves/ed25519.js"; const curve = ed25519; curve.getPublicKey(key);',
  'import { ed25519 as curve } from "@noble/curves/ed25519.js"; const { sign } = curve; sign(message, key);',
  'const account = await import("viem/accounts");',
  'const signer = await import("./signer/evm.js");',
  "const account = await import(`viem/accounts`);",
  'const signer = require("./signer/evm.js");',
  'const { ed25519: curve } = await import("@noble/curves/ed25519.js"); curve.sign(message, key);',
  'const curves = await import("@noble/curves/ed25519.js"); curves.ed25519.keygen();',
  'import { ed25519 } from "@noble/curves/ed25519.js"; const { sign } = ed25519; sign(message, key);',
  'const curve = (await import("@noble/curves/ed25519.js")).ed25519; curve.sign(message, key);',
  'import * as curves from "@noble/curves/ed25519.js"; const curve = curves.ed25519; curve.sign(message, key);',
  'const { sign } = (await import("@noble/curves/ed25519.js")).ed25519; sign(message, key);',
  'const account = await import("viem/" + "accounts");',
  'import { ed25519 as curve } from "@noble/curves/ed25519.js"; curve[`sign`](message, key);',
  'import { ed25519 as curve } from "@noble/curves/ed25519.js"; curve["si" + "gn"](message, key);',
  'const { ed25519: curve } = await import("@noble/curves/" + "ed25519.js"); curve.sign(message, key);',
  'import { ed25519 as curve } from "@noble/curves/ed25519.js"; const { [`sign`]: sign } = curve; sign(message, key);',
];

const allowed = [
  'import { ed25519 as curve } from "@noble/curves/ed25519.js"; curve.verify(signature, message, key);',
  'import { ed25519 } from "@noble/curves/ed25519.js"; ed25519.verify(signature, message, key);',
  'import { ed25519 } from "@noble/curves/ed25519.js"; ed25519.sign(message, key);',
  'const other = await import("./other.js");',
  'const viem = await import("viem");',
  'import { account } from "viem/accounts";',
  'import { ed25519 as curve } from "@noble/curves/ed25519.js"; curve[`verify`](signature, message, key);',
  "const loaded = await import(name);",
];

describe("signer custody lint", () => {
  it("wires the custody rule with its signer and test exceptions", async () => {
    const { rule, wiring } = await custodyRule();
    expect(rule).toBeDefined();
    expect(wiring).toContain('"error"');
    expect(wiring).toContain('"off"');
    expect(wiring.some((value) => value.includes("rootPoster"))).toBe(true);
  });

  it.each(bypasses)("refuses a custody bypass: %s", async (code) => {
    const messages = await custodyMessages(code);
    expect(messages.map((message) => message.ruleId)).toContain("code/custody");
  });

  it.each(allowed)("leaves a guarded or unrelated form to its own rule: %s", async (code) => {
    expect(await custodyMessages(code)).toEqual([]);
  });

  it("lets a key's own files sign and load viem/accounts, but not the root poster", async () => {
    const options = { imports: ["(?:^|/)rootPoster"], signing: false };
    expect(await custodyMessages(bypasses[0]!, options)).toEqual([]);
    expect(await custodyMessages(bypasses[4]!, options)).toEqual([]);
    const poster = await custodyMessages('const poster = await import("./rootPoster.js");', options);
    expect(poster.map((message) => message.ruleId)).toContain("code/custody");
  });
});
