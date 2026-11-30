// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect } from "vitest";
import { templateScripts } from "./fixture.ts";

type Event = Record<string, unknown> & { readonly kind: string; readonly text?: string; readonly args?: Record<string, string> };

interface Cleaner {
  cleanEvents(events: ReadonlyArray<Event>, context: Record<string, unknown>): { readonly events: ReadonlyArray<Event>; readonly counts: Record<string, number> };
}

export async function theSessionCleanerRedactsKeypairArraysAndBotTokens(): Promise<void> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
  const bytes = (length: number, step: number) => JSON.stringify(Array.from({ length }, (_, i) => (step * i) % 256));
  const keypair = bytes(64, 7);
  const seed = bytes(32, 11);
  const neitherSeedNorKeypair = bytes(40, 11);
  const aboveByteRange = JSON.stringify(Array.from({ length: 64 }, (_, i) => 300 + i));
  const oneAboveByte = JSON.stringify([...Array.from({ length: 63 }, (_, i) => (7 * i) % 256), 256]);
  const botToken = `1234567890:${"A".repeat(35)}`;
  const eightDigitBotToken = `12345678:${"A".repeat(35)}`;
  const publicKey = `3F${"K".repeat(42)}`;
  const digest = "a".repeat(64);
  const context = { repoRoot: templateScripts, homeDir: templateScripts, knownSecrets: [], env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
  const { events, counts } = cleaner.cleanEvents([
    { kind: "assistant", text: `payer ${keypair}` },
    { kind: "tool_call", tool: "shell", args: { command: `echo '${keypair}' > payer.json` } },
    { kind: "tool_result", tool: "shell", text: `{"jsonrpc":"2.0","result":${keypair},"id":1}` },
    { kind: "assistant", text: `seed ${seed}` },
    { kind: "assistant", text: `bot ${botToken} ${eightDigitBotToken}` },
    { kind: "tool_result", tool: "shell", text: `${publicKey} ${digest} [1, 2, 3] ${neitherSeedNorKeypair}` },
    { kind: "tool_result", tool: "shell", text: `lines ${aboveByteRange} ${oneAboveByte}` },
  ], context);
  const serialized = JSON.stringify(events);
  for (const secret of [keypair, seed, botToken, eightDigitBotToken]) expect(serialized).not.toContain(secret);
  for (const kept of [publicKey, digest, "[1, 2, 3]", neitherSeedNorKeypair, aboveByteRange, oneAboveByte]) expect(serialized).toContain(kept);
  expect(counts).toEqual({ CREDENTIAL: 6 });
}

export async function theSessionCleanerRedactsProviderCredentials(): Promise<void> {
  const { cleanEvents } = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
  const shopify = `shpat_${"a1b2c3d4".repeat(4)}`;
  const shopifyShared = `shpss_${"0123456789abcdef".repeat(2)}`;
  const square = `sq0atp-${"q7".repeat(21)}x`;
  const replicate = `r8_${"Ab3".repeat(12)}x`;
  const perplexity = `pplx-${"z9".repeat(28)}`;
  const xai = `xai-${"Qw4".repeat(21)}X`;
  const nvidia = `nvapi-${"Ln6-".repeat(16)}`;
  const googleAccess = `ya29.${"a9-".repeat(40)}`;
  const mailchimp = `us17-${"c0ffee".repeat(5)}ab-us17`;
  const notion = `ntn_${"N5t".repeat(16)}Xy`;
  const linear = `lin_api_${"L8v".repeat(13)}Q`;
  const docker = `dckr_pat_${"D4c-".repeat(8)}`;
  const vault = `hvs.Ce7${"m2K".repeat(8)}`;
  const grafana = `glc_eyJ${"G1".repeat(6)}.${"J2".repeat(6)}.${"K3".repeat(6)}`;
  const airtable = `pat${"A1b2".repeat(3)}Zq.${"y7X".repeat(10)}Wv`;
  const sentry = `sntryu_${"S9e".repeat(21)}Q`;
  const wif = `5H${"K".repeat(49)}`;
  const compressedWif = `L${"K".repeat(51)}`;
  const credentials = [shopify, shopifyShared, square, replicate, perplexity, xai, nvidia, googleAccess, mailchimp, notion, linear, docker, vault, grafana, airtable, sentry, wif, compressedWif];
  const unprefixedHex = "e".repeat(32);
  const shortShopify = "shpat_deadbeef";
  const shortReplicate = "r8_short";
  const shortWif = `5H${"K".repeat(47)}`;
  const shortAirtable = `pat${"A1b2".repeat(3)}Zq.${"y7X".repeat(10)}W`;
  const mailchimpWithoutServer = `us17-${"c0ffee".repeat(5)}ab`;
  const shortGrafana = `glc_eyJ${"G1".repeat(6)}.${"J2".repeat(6)}.K3`;
  const kept = [unprefixedHex, shortShopify, shortReplicate, shortWif, shortAirtable, mailchimpWithoutServer, shortGrafana];
  const context = { repoRoot: templateScripts, homeDir: templateScripts, knownSecrets: [], env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
  const { events, counts } = cleanEvents([
    { kind: "assistant", text: `SHOPIFY_ACCESS=${shopify} shopify shared ${shopifyShared}` },
    { kind: "tool_call", tool: "shell", args: { command: `export SQUARE_APPLICATION=${square} REPLICATE=${replicate} PERPLEXITY=${perplexity}` } },
    { kind: "tool_result", tool: "shell", text: `xai ${xai} nvidia ${nvidia} google ${googleAccess} mailchimp ${mailchimp}` },
    { kind: "tool_result", tool: "shell", text: `notion ${notion} linear ${linear} docker ${docker} vault ${vault} grafana ${grafana}` },
    { kind: "assistant", text: `airtable ${airtable} sentry ${sentry} wif ${wif} ${compressedWif}` },
    { kind: "tool_result", tool: "shell", text: `kept ${kept.join(" ")}` },
  ], context);
  const serialized = JSON.stringify(events);
  for (const credential of credentials) expect(serialized).not.toContain(credential);
  for (const value of kept) expect(serialized).toContain(value);
  expect(counts).toEqual({ CREDENTIAL: 18 });
}
