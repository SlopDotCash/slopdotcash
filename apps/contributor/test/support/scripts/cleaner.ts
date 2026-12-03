// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect } from "vitest";
import { templateScripts } from "./fixture.ts";

type Event = Record<string, unknown> & { readonly kind: string; readonly text?: string; readonly args?: Record<string, string> };

interface Cleaner {
  cleanEvents(events: ReadonlyArray<Event>, context: Record<string, unknown>): { readonly events: ReadonlyArray<Event>; readonly counts: Record<string, number> };
}

async function sessionCleaner(): Promise<{ cleaner: Cleaner; context: Record<string, unknown> }> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
  const context = { repoRoot: templateScripts, homeDir: templateScripts, knownSecrets: [], env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
  return { cleaner, context };
}

export async function theSessionCleanerRedactsKeypairArraysAndBotTokens(): Promise<void> {
  const { cleaner, context } = await sessionCleaner();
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
  const groqKey = `gsk_${"X".repeat(52)}`;
  const discordBotToken = `M${"X".repeat(23)}.${"Y".repeat(6)}.${"Z".repeat(35)}`;
  const slackAppToken = "xapp-1-A0123456-4567890123456-abcdef0123456789abcdef0123456789abcdef01";
  const gitlabPat = "glpat-xxxxxxxxxxxxxxxxxxxxxx_xxxxxxxx";
  const pypiToken = `pypi-AgEIcHlwaS5vcmc${"X".repeat(60)}`;
  const huggingfaceToken = `hf_${"X".repeat(34)}`;
  const npmToken = `npm_${"X".repeat(34)}`;
  const googleOAuthSecret = `GOCSPX-${"X".repeat(24)}`;
  const stripeRestrictedKey = `rk_live_${"X".repeat(28)}`;
  const stripeLiveKey = `sk_live_${"X".repeat(28)}`;
  const stripeTestKey = `sk_test_${"X".repeat(28)}`;
  const stripeWebhookSecret = `whsec_${"X".repeat(32)}`;
  const sendgridApiKey = `SG.abcdefghijKLMNOPQRSTUVWX.ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghij0123456789ABCDEF`;
  const solanaBase58Key = "z".repeat(88);
  const solanaBase58Key86 = "z".repeat(86);
  const ethereumHexKey = `0x${"a".repeat(64)}`;
  const digitalOceanToken = `dop_v1_${"0123456789abcdef".repeat(4)}`;
  const googleApiKeyDash = `AIza${"X".repeat(34)}-`;
  const discordBotTokenDash = `M${"X".repeat(23)}.${"Y".repeat(6)}.${"Z".repeat(25)}-`;
  const botTokenDash = `1234567890:${"A".repeat(34)}-`;
  const gitlabPatDash = `glpat-${"x".repeat(19)}-`;
  const huggingfaceTokenDash = `hf_${"X".repeat(29)}-`;
  const pypiTokenDash = `pypi-AgEIcHlwaS5vcmc${"X".repeat(24)}-`;
  const sendgridApiKeyDash = `SG.${"a".repeat(15)}-.${"b".repeat(15)}-`;
  const githubTokenItalic = `_ghp_${"X".repeat(36)}_`;
  const githubTokenSuffixed = `gho_${"X".repeat(36)}_backup.txt`;
  const githubFineGrainedPatItalic = `_github_pat_${"A".repeat(40)}_`;
  const publishableKey = `pk_live_${"X".repeat(28)}`;
  const txHash = `0x${"b".repeat(64)}`;
  const txHash2 = `0x${"9".repeat(64)}`;
  const blockHash = `0x${"c".repeat(64)}`;
  const domainSeparator = `0x${"d".repeat(64)}`;
  const signature = "A".repeat(88);
  const signature2 = "B".repeat(88);
  const signingKey = `0x${"e".repeat(64)}`;
  const payer = "C".repeat(88);
  const signer = "E".repeat(88);
  const signerTx = `0x${"f".repeat(64)}`;
  const commitStamp = `1733030400:${"a".repeat(40)}`;
  const zaiKey = "0123456789abcdef0123456789abcdef.AbCdEfGhIjKlMnOp";
  const suiPrivateKey = `suiprivkey1${"q".repeat(44)}`;
  const firebaseLegacyServerKey = `AAAA${"b".repeat(7)}:APA91b${"C".repeat(120)}`;
  const alchemyDefaultKey = "_gg7wSSi0KMBsdKnGVfHDueq6xMB9EkC";
  const alchemyHexKey = "a1b2c3d4".repeat(4);
  const azureAccountKey = `eByt${"d".repeat(40)}==`;
  const alchemyUrlWithoutKey = "https://eth-mainnet.g.alchemy.com/v2/";
  const alchemyShortSegment = "https://g.alchemy.com/v2/a1b2c3d4";
  const alchemyLongSegment = `https://g.alchemy.com/v2/${"0".repeat(64)}`;
  const { events, counts } = cleaner.cleanEvents([
    { kind: "assistant", text: `payer ${keypair}` },
    { kind: "tool_call", tool: "shell", args: { command: `echo '${keypair}' > payer.json` } },
    { kind: "tool_result", tool: "shell", text: `{"jsonrpc":"2.0","result":${keypair},"id":1}` },
    { kind: "assistant", text: `seed ${seed}` },
    { kind: "assistant", text: `bot ${botToken} ${eightDigitBotToken}` },
    { kind: "tool_result", tool: "shell", text: `${publicKey} ${digest} [1, 2, 3] ${neitherSeedNorKeypair}` },
    { kind: "tool_result", tool: "shell", text: `lines ${aboveByteRange} ${oneAboveByte}` },
    { kind: "tool_result", tool: "shell", text: `Incorrect API key provided: ${groqKey}` },
    { kind: "tool_result", tool: "shell", text: `npm token list\n${npmToken} ${publishableKey}` },
    { kind: "assistant", text: `config ${stripeLiveKey} ${stripeTestKey} ${discordBotToken} ${slackAppToken} ${gitlabPat} ${pypiToken} ${huggingfaceToken} ${googleOAuthSecret} ${stripeRestrictedKey} ${stripeWebhookSecret} ${sendgridApiKey} ${solanaBase58Key} ${solanaBase58Key86} ${ethereumHexKey} ${digitalOceanToken}` },
    { kind: "assistant", text: `config ${googleApiKeyDash} ${discordBotTokenDash} ${botTokenDash} ${gitlabPatDash} ${huggingfaceTokenDash} ${pypiTokenDash} ${sendgridApiKeyDash}` },
    { kind: "assistant", text: `config ${githubTokenItalic} ${githubTokenSuffixed} ${githubFineGrainedPatItalic}` },
    { kind: "tool_call", tool: "shell", args: { command: `cast send --private-key ${signingKey} --tx ${txHash}` } },
    { kind: "tool_result", tool: "shell", text: `{"blockHash":"${blockHash}","signature":"${signature}"}` },
    { kind: "tool_result", tool: "shell", text: `Signature: ${signature},  confirmed, finalized\nbytes32 public constant APP_DOMAIN = ${domainSeparator};` },
    { kind: "tool_result", tool: "shell", text: `{"transactions":["${txHash}","${txHash2}"],"signatures":["${signature}","${signature2}"]}` },
    { kind: "tool_result", tool: "shell", text: `tx ${txHash} ${txHash2} and ${blockHash}\nkeccak256("x") = ${domainSeparator}` },
    { kind: "tool_result", tool: "shell", text: `bytes32 private constant SIGNER_KEY = ${signingKey};\n{"transactions":["${txHash}"],"deployer":"${ethereumHexKey}"}\ntx ${blockHash} -> ${txHash2}` },
    { kind: "tool_result", tool: "shell", text: `tx ${txHash}\nsigner: ${payer} ${ethereumHexKey}` },
    { kind: "tool_result", tool: "shell", text: `{"transactions": [\n    "${txHash}",\n    "${txHash2}"\n  ],\n  "deployer": "${ethereumHexKey}"\n}` },
    { kind: "tool_result", tool: "shell", text: `{"blocks":[["${blockHash}"],["${domainSeparator}"]],"parentHash":"${txHash2}","stateRoot":"${txHash}","topics":["${blockHash}"]}` },
    { kind: "tool_result", tool: "shell", text: `root: ${txHash2} topic0 = ${blockHash} and ${txHash}` },
    { kind: "tool_result", tool: "shell", text: `tx ${txHash}\n${ethereumHexKey}` },
    { kind: "tool_result", tool: "shell", text: `tx ${txHash}${" ".repeat(201)}${ethereumHexKey}` },
    { kind: "tool_result", tool: "shell", text: `{"transactions": [\n  "${txHash}"\n]\n${ethereumHexKey}` },
    { kind: "assistant", text: `payer ${payer} signer: ${signer}` },
    { kind: "tool_result", tool: "shell", text: `signerTx: ${signerTx}` },
    { kind: "tool_result", tool: "shell", text: `git log --format=%ct:%H\n${commitStamp}` },
    { kind: "assistant", text: `config ${zaiKey} ${suiPrivateKey} ${firebaseLegacyServerKey}` },
    { kind: "tool_call", tool: "shell", args: { command: `AZURE_STORAGE_CONNECTION_STRING="DefaultEndpointsProtocol=https;AccountName=st;AccountKey=${azureAccountKey};EndpointSuffix=core.windows.net"` } },
    { kind: "tool_call", tool: "shell", args: { command: `az storage container list --account-key ${azureAccountKey}` } },
    { kind: "tool_result", tool: "shell", text: `rpc ${alchemyUrlWithoutKey} ${alchemyShortSegment} ${alchemyLongSegment} https://eth-mainnet.g.alchemy.com/v2/${alchemyDefaultKey} https://g.alchemy.com/v2/${alchemyHexKey}` },
    { kind: "tool_result", tool: "shell", text: `build 0123456789abcdef0123456789abcdef.ZYXWVUTSRQPONMLKQ` },
  ], context);
  const serialized = JSON.stringify(events);
  for (const secret of [keypair, seed, botToken, eightDigitBotToken, groqKey, npmToken, discordBotToken, slackAppToken, gitlabPat, pypiToken, huggingfaceToken, googleOAuthSecret, stripeRestrictedKey, stripeLiveKey, stripeTestKey, stripeWebhookSecret, sendgridApiKey, solanaBase58Key, solanaBase58Key86, ethereumHexKey, digitalOceanToken, googleApiKeyDash, discordBotTokenDash, botTokenDash, gitlabPatDash, huggingfaceTokenDash, pypiTokenDash, sendgridApiKeyDash, githubTokenItalic, githubTokenSuffixed, githubFineGrainedPatItalic, signingKey, payer, signer, signerTx, zaiKey, suiPrivateKey, firebaseLegacyServerKey, azureAccountKey, alchemyDefaultKey, alchemyHexKey]) {
    expect(serialized).not.toContain(secret);
  }
  for (const kept of [publicKey, digest, publishableKey, txHash, txHash2, blockHash, domainSeparator, signature, signature2, "[1, 2, 3]", neitherSeedNorKeypair, aboveByteRange, oneAboveByte, commitStamp, "AccountName=st", "EndpointSuffix=core.windows.net", alchemyUrlWithoutKey, alchemyShortSegment, alchemyLongSegment, "0123456789abcdef0123456789abcdef.ZYXWVUTSRQPONMLKQ"]) expect(serialized).toContain(kept);
  expect(counts).toEqual({ CREDENTIAL: 53 });
}

export async function theSessionCleanerScansALongDottedRunInBoundedTime(): Promise<void> {
  const { cleaner, context } = await sessionCleaner();
  const dottedRun = "a.".repeat(128_000);
  const started = performance.now();
  const { events, counts } = cleaner.cleanEvents([{ kind: "tool_result", tool: "shell", text: dottedRun }], context);
  expect(performance.now() - started).toBeLessThan(2_000);
  expect(events).toEqual([{ kind: "tool_result", tool: "shell", text: dottedRun }]);
  expect(counts).toEqual({});
}
