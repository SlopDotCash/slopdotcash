// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect } from "vitest";
import { templateScripts } from "./fixture.ts";

type Event = Record<string, unknown> & { readonly kind: string; readonly text?: string; readonly args?: Record<string, string> };

interface Cleaner {
  cleanEvents(events: ReadonlyArray<Event>, context: Record<string, unknown>): { readonly events: ReadonlyArray<Event>; readonly counts: Record<string, number> };
}

const run = (seed: string, length: number): string => seed.repeat(Math.ceil(length / seed.length)).slice(0, length);
const hex = (length: number): string => run("0123456789abcdef", length);

export async function theSessionCleanerRedactsVendorApiTokens(): Promise<void> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
  const tokens = {
    stripeSecret: `sk_live_${run("51H8mQxLkdiXYZ9aBcDeFgHiJk", 24)}`,
    stripePublishable: `pk_test_${run("51H8mQxLkdiXYZ9aBcDeFgHiJk", 24)}`,
    stripeRestricted: `rk_live_${run("51H8mQxLkdiXYZ9aBcDeFgHiJk", 24)}`,
    stripeWebhookSecret: `whsec_${run("1JkLmNoPqRsTuVwXyZ", 32)}`,
    gitlab: `glpat-${run("AbCdEfGhIjKlMnOpQrSt", 20)}`,
    sendgrid: `SG.${run("abcdefghijklmnopqrstuv", 22)}.${run("wxYZ0123456789abcdefghijklmnopq", 43)}`,
    npm: `npm_${run("AbCdEfGhIjKlMnOpQrStUvWxYz12", 36)}`,
    huggingface: `hf_${run("AbCdEfGhIjKlMnOpQrStUvWxYz", 34)}`,
    groq: `gsk_${run("AbCdEfGhIjKlMnOpQrStUvWxYz12", 52)}`,
    digitalocean: `dop_v1_${hex(64)}`,
    pulumi: `pul-${hex(64)}`,
    discordBot: `${Buffer.from("123456789012345678").toString("base64")}.X8abcd.${run("EfGhIjKlMnOpQrStUvWxYz", 27)}`,
  };
  const lookalikes = [
    "sk_live_",
    "sk_live_test_mode",
    "pk_test_checkout_example",
    "whsec_",
    "glpat-",
    "SG.text.file",
    "npm_install",
    "npm_config_registry",
    "hf_preview",
    "gsk_short",
    "dop_v1_abc",
    "pul-request",
    `${Buffer.from("123456789012345678").toString("base64")}.png`,
  ];
  const context = { repoRoot: templateScripts, homeDir: templateScripts, knownSecrets: [], env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
  const { events, counts } = cleaner.cleanEvents([
    { kind: "assistant", text: `billing keys: ${tokens.stripeSecret} ${tokens.stripePublishable} ${tokens.stripeRestricted} ${tokens.stripeWebhookSecret}` },
    { kind: "tool_call", tool: "shell", args: { command: `printf '%s\\n' "${tokens.gitlab}" "${tokens.sendgrid}" | sort` } },
    { kind: "tool_result", tool: "shell", text: `registry ${tokens.npm}\ninference ${tokens.huggingface} ${tokens.groq}` },
    { kind: "tool_result", tool: "shell", text: `cloud ${tokens.digitalocean} ${tokens.pulumi}\nbot ${tokens.discordBot}` },
    { kind: "tool_result", tool: "shell", text: `kept ${lookalikes.join(" ")}` },
  ], context);
  const serialized = JSON.stringify(events);
  for (const token of Object.values(tokens)) expect(serialized).not.toContain(token);
  for (const kept of lookalikes) expect(serialized).toContain(kept);
  expect(serialized.match(/\[REDACTED:CREDENTIAL\]/g)).toHaveLength(Object.keys(tokens).length);
  expect(counts).toEqual({ CREDENTIAL: Object.keys(tokens).length });
}
