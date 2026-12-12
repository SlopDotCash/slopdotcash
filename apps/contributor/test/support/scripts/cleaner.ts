// spec/contributor/sessionCleaner.md, "Story: Keep only openly licensed in-repo content and redact everything else"
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { repoRoot } from "@repo/platform/testing/paths";
import { expect } from "vitest";
import { nodeAsync, templateScripts } from "./fixture.ts";

type Event = Record<string, unknown> & { readonly kind: string; readonly text?: string; readonly args?: Record<string, string> };

interface Cleaner {
  cleanEvents(events: ReadonlyArray<Event>, context: Record<string, unknown>): { readonly events: ReadonlyArray<Event>; readonly counts: Record<string, number> };
  makeRepoIndex(events: ReadonlyArray<Event>, repoRoot: string, homeDir: string): { readonly root: string };
  collectKnownSecrets(index: { readonly root: string }, homeDir: string): { readonly strings: ReadonlyArray<string>; readonly capped: boolean };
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
  const pulumiToken = `pul-${"0123456789abcdef".repeat(2)}deadbeef`;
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
  const txHash3 = `0x${"8".repeat(64)}`;
  const blockHash = `0x${"c".repeat(64)}`;
  const blockHash2 = `0x${"7".repeat(64)}`;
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
  const extendedPrivateKey = `xprv9s21ZrQH143K${"X".repeat(95)}`;
  const testnetExtendedPrivateKey = `tprv8ZgxMBicQKsP${"X".repeat(95)}`;
  const segwitExtendedPrivateKey = `zprvAWgYBBk7JR8G${"X".repeat(95)}`;
  const extendedPublicKey = `xpub661MyMwAqRbc${"X".repeat(95)}`;
  const ageSecretKey = `AGE-SECRET-KEY-1${"Q".repeat(58)}`;
  const agePqSecretKey = `AGE-SECRET-KEY-PQ-1${"Q".repeat(58)}`;
  const ageRecipient = `age1${"q".repeat(58)}`;
  const tailscaleAuthKey = `tskey-auth-k${"Ab".repeat(6)}CNTRL-${"0123456789abcdefghijklmnopqrstuv"}`;
  const tailscaleApiKey = `tskey-api-k${"Cd".repeat(6)}CNTRL-${"0123456789abcdefghijklmnopqrstuv"}`;
  const ankrKey = "f00dcafe".repeat(8);
  const ankrPublic = "https://rpc.ankr.com/eth";
  const ankrShortSegment = "https://rpc.ankr.com/eth/a1b2c3d4";
  const ankrLongSegment = `https://rpc.ankr.com/eth/${"0123456789abcdef".repeat(4)}0`;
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
    { kind: "assistant", text: `config ${stripeLiveKey} ${stripeTestKey} ${discordBotToken} ${slackAppToken} ${gitlabPat} ${pypiToken} ${huggingfaceToken} ${googleOAuthSecret} ${stripeRestrictedKey} ${stripeWebhookSecret} ${sendgridApiKey} ${solanaBase58Key} ${solanaBase58Key86} ${ethereumHexKey} ${digitalOceanToken} ${pulumiToken}` },
    { kind: "assistant", text: `config ${googleApiKeyDash} ${discordBotTokenDash} ${botTokenDash} ${gitlabPatDash} ${huggingfaceTokenDash} ${pypiTokenDash} ${sendgridApiKeyDash}` },
    { kind: "assistant", text: `config ${githubTokenItalic} ${githubTokenSuffixed} ${githubFineGrainedPatItalic}` },
    { kind: "tool_call", tool: "shell", args: { command: `cast send --private-key ${signingKey} --tx ${txHash}` } },
    { kind: "tool_result", tool: "shell", text: `{"blockHash":"${blockHash}","signature":"${signature}"}` },
    { kind: "tool_result", tool: "shell", text: `Signature: ${signature},  confirmed, finalized\nbytes32 public constant APP_DOMAIN = ${domainSeparator};` },
    { kind: "tool_result", tool: "shell", text: `{"transactions":["${txHash}","${txHash2}"],"signatures":["${signature}","${signature2}"]}` },
    { kind: "tool_result", tool: "shell", text: `{"hashes":["${txHash}","${txHash3}"],"txHashes":["${blockHash}"],"blockHashes":["${domainSeparator}"]}` },
    { kind: "tool_result", tool: "shell", text: `txHashes: ${txHash3} receiptHashes: ${blockHash2}` },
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
    { kind: "tool_result", tool: "shell", text: `rpc https://rpc.ankr.com/eth/${ankrKey} wss://rpc.ankr.com/base/${ankrKey} wss://rpc.ankr.com/eth/ws/${ankrKey} wss://rpc.ankr.com/premium-ws/eth/${ankrKey} https://rpc.ankr.com/premium-http/gnosis_beacon/${ankrKey}/eth/v1/node/version ${ankrPublic} ${ankrShortSegment} ${ankrLongSegment}` },
    { kind: "tool_result", tool: "shell", text: `build 0123456789abcdef0123456789abcdef.ZYXWVUTSRQPONMLKQ` },
    { kind: "assistant", text: `wallet ${extendedPrivateKey} watches ${extendedPublicKey}` },
    { kind: "tool_result", tool: "shell", text: `bitcoin-cli listdescriptors true\nwpkh(${testnetExtendedPrivateKey}/84h/1h/0h/0/*) ${segwitExtendedPrivateKey}` },
    { kind: "tool_result", tool: "shell", text: `# public key: ${ageRecipient}\n${ageSecretKey}` },
    { kind: "assistant", text: `identity ${agePqSecretKey}` },
    { kind: "tool_call", tool: "shell", args: { command: `tailscale up --authkey=${tailscaleAuthKey}` } },
    { kind: "assistant", text: `tailscale ${tailscaleApiKey} placeholder tskey-auth-xxxxx` },
    { kind: "tool_result", tool: "shell", text: JSON.stringify({ "age.agekey": `# public key: ${ageRecipient}\n${ageSecretKey}\n` }) },
  ], context);
  const serialized = JSON.stringify(events);
  for (const secret of [keypair, seed, botToken, eightDigitBotToken, groqKey, npmToken, discordBotToken, slackAppToken, gitlabPat, pypiToken, huggingfaceToken, googleOAuthSecret, stripeRestrictedKey, stripeLiveKey, stripeTestKey, stripeWebhookSecret, sendgridApiKey, solanaBase58Key, solanaBase58Key86, ethereumHexKey, digitalOceanToken, pulumiToken, googleApiKeyDash, discordBotTokenDash, botTokenDash, gitlabPatDash, huggingfaceTokenDash, pypiTokenDash, sendgridApiKeyDash, githubTokenItalic, githubTokenSuffixed, githubFineGrainedPatItalic, signingKey, payer, signer, signerTx, zaiKey, suiPrivateKey, firebaseLegacyServerKey, azureAccountKey, alchemyDefaultKey, alchemyHexKey, extendedPrivateKey, testnetExtendedPrivateKey, segwitExtendedPrivateKey, ageSecretKey, agePqSecretKey, tailscaleAuthKey, tailscaleApiKey, ankrKey]) {
    expect(serialized).not.toContain(secret);
  }
  for (const kept of [publicKey, digest, publishableKey, txHash, txHash2, txHash3, blockHash, blockHash2, domainSeparator, signature, signature2, "[1, 2, 3]", neitherSeedNorKeypair, aboveByteRange, oneAboveByte, commitStamp, "AccountName=st", "EndpointSuffix=core.windows.net", alchemyUrlWithoutKey, alchemyShortSegment, alchemyLongSegment, ankrPublic, ankrShortSegment, ankrLongSegment, "0123456789abcdef0123456789abcdef.ZYXWVUTSRQPONMLKQ", extendedPublicKey, ageRecipient, "tskey-auth-xxxxx"]) expect(serialized).toContain(kept);
  expect(counts).toEqual({ CREDENTIAL: 67 });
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

export async function theSessionCleanerRedactsProviderCredentials(): Promise<void> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
  const shopify = `shpat_${"a1b2c3d4".repeat(4)}`;
  const shopifyShared = `shpss_${"0123456789abcdef".repeat(2)}`;
  const square = `sq0atp-${"q7".repeat(11)}`;
  const replicate = `r8_${"Ab-3".repeat(9)}x`;
  const perplexity = `pplx-${"z9".repeat(24)}`;
  const xai = `xai-${"Qw4_".repeat(20)}`;
  const nvidia = `nvapi-${"Ln6-".repeat(16)}`;
  const googleAccess = `ya29.${"a9-".repeat(40)}`;
  const mailchimp = `${"c0ffee".repeat(5)}ab-us17`;
  const notion = `ntn_12345678901${"N5t".repeat(11)}Xy`;
  const linear = `lin_api_${"L8v".repeat(13)}Q`;
  const dockerPersonal = `dckr_pat_${"D4c-".repeat(6)}D4c`;
  const dockerOrganization = `dckr_oat_${"O4t-".repeat(8)}`;
  const vault = `hvs.${"Ce7m2K-9_pQrs".repeat(2)}`;
  const grafana = `glc_eyJ${"G1J2/K3+=".repeat(6)}`;
  const airtable = `pat${"A1b2".repeat(3)}Zq.${"0123456789abcdef".repeat(4)}`;
  const sentryUser = `sntryu_${"abcde01234".repeat(6)}abcd`;
  const sentryOrganization = `sntrys_${"eyJhbGciOiJ="}_${"AbC+12".repeat(7)}A`;
  const wif = `5H${"K".repeat(49)}`;
  const compressedWif = `L${"K".repeat(51)}`;
  const credentials = [shopify, shopifyShared, square, replicate, perplexity, xai, nvidia, googleAccess, mailchimp, notion, linear, dockerPersonal, dockerOrganization, vault, grafana, airtable, sentryUser, sentryOrganization, wif, compressedWif];
  const unprefixedHex = "e".repeat(32);
  const shortShopify = "shpat_deadbeef";
  const shortReplicate = "r8_short";
  const shortWif = `5H${"K".repeat(47)}`;
  const shortAirtable = `pat${"A1b2".repeat(3)}Zq.${"0123456789abcdef".repeat(3)}0123456789abc`;
  const mailchimpWithoutServer = `${"c0ffee".repeat(5)}ab`;
  const shortGrafana = `glc_eyJ${"G1J2/K3+=".repeat(2)}G1J2/K3`;
  const kept = [unprefixedHex, shortShopify, shortReplicate, shortWif, shortAirtable, mailchimpWithoutServer, shortGrafana];
  const context = { repoRoot: templateScripts, homeDir: templateScripts, knownSecrets: [], env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
  const { events, counts } = cleaner.cleanEvents([
    { kind: "assistant", text: `SHOPIFY_ACCESS=${shopify} shopify shared ${shopifyShared}` },
    { kind: "tool_call", tool: "shell", args: { command: `export SQUARE_APPLICATION=${square} REPLICATE=${replicate} PERPLEXITY=${perplexity}` } },
    { kind: "tool_result", tool: "shell", text: `xai ${xai} nvidia ${nvidia} google ${googleAccess} mailchimp ${mailchimp}` },
    { kind: "tool_result", tool: "shell", text: `notion ${notion} linear ${linear} docker ${dockerPersonal} ${dockerOrganization} vault ${vault} grafana ${grafana}` },
    { kind: "assistant", text: `airtable ${airtable} sentry ${sentryUser} ${sentryOrganization} wif ${wif} ${compressedWif}` },
    { kind: "tool_result", tool: "shell", text: `kept ${kept.join(" ")}` },
  ], context);
  const serialized = JSON.stringify(events);
  for (const credential of credentials) expect(serialized).not.toContain(credential);
  for (const value of kept) expect(serialized).toContain(value);
  expect(counts).toEqual({ CREDENTIAL: 20 });
}

export async function theSessionCleanerRedactsPasswordOnlyUrlCredentials(): Promise<void> {
  const { cleaner, context } = await sessionCleaner();
  const redacted = "[REDACTED:CREDENTIAL]";
  const password = "S3cretPassw0rd";
  const results = cleaner.cleanEvents([
    { kind: "assistant", text: `REDIS_URL=redis://:${password}@redis.internal:6379/0` },
    { kind: "tool_call", tool: "shell", args: { command: `psql postgresql://:${password}@db.internal:5432/app -c 'select 1'` } },
    { kind: "tool_result", tool: "shell", text: `connected mongodb+srv://:${password}@cluster0.abc12.mongodb.net/db` },
    { kind: "tool_result", tool: "shell", text: `amqps://:${password}@mq.internal:5671/vhost` },
    { kind: "assistant", text: `postgres://app:${password}@db.internal:5432/app` },
    { kind: "tool_result", tool: "shell", text: "redis://redis.internal:6379/0 amqp://mq.internal/vhost postgres://app@db.internal:5432/app git@github.com:octocat/app.git" },
  ], context);
  expect(results.events).toEqual([
    { kind: "assistant", text: `REDIS_URL=redis://${redacted}@redis.internal:6379/0` },
    { kind: "tool_call", tool: "shell", args: { command: `psql postgresql://${redacted}@db.internal:5432/app -c 'select 1'` } },
    { kind: "tool_result", tool: "shell", text: `connected mongodb+srv://${redacted}@cluster0.abc12.mongodb.net/db` },
    { kind: "tool_result", tool: "shell", text: `amqps://${redacted}@mq.internal:5671/vhost` },
    { kind: "assistant", text: `postgres://${redacted}@db.internal:5432/app` },
    { kind: "tool_result", tool: "shell", text: "redis://redis.internal:6379/0 amqp://mq.internal/vhost postgres://app@db.internal:5432/app git@github.com:octocat/app.git" },
  ]);
  expect(results.counts).toEqual({ CREDENTIAL: 5 });
}

export async function theSessionCleanerRedactsHomeAgentCredentialFileValues(): Promise<void> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
  const home = mkdtempSync(join(tmpdir(), "cleaner-home-"));
  const tokens: Record<string, string> = {
    claude: "claude-access-token-001",
    claudeRefresh: "claude-refresh-token-001",
    codexKey: "codex-openai-key-000001",
    codexToken: "codex-access-token-00001",
    codexId: "codex-id-token-0000001",
    codexRefresh: "codex-refresh-token-001",
    gemini: "gemini-access-token-0001",
    geminiRefresh: "gemini-refresh-token-0001",
    git: "git-credential-token-0001",
    gitPasswordOnly: "git-password-only-token-001",
    wrangler: "wrangler-oauth-token-0001",
    wranglerRefresh: "wrangler-refresh-token-001",
    kube: "kube-bearer-token-0000001",
    kubeKey: "kube-client-key-b64-000001",
  };
  try {
    mkdirSync(join(home, ".claude"), { recursive: true });
    mkdirSync(join(home, ".codex"), { recursive: true });
    mkdirSync(join(home, ".gemini"), { recursive: true });
    mkdirSync(join(home, ".config", "git"), { recursive: true });
    mkdirSync(join(home, ".wrangler", "config"), { recursive: true });
    mkdirSync(join(home, ".kube"), { recursive: true });
    writeFileSync(join(home, ".claude", ".credentials.json"), JSON.stringify({ claudeAiOauth: { accessToken: tokens.claude, refreshToken: tokens.claudeRefresh } }));
    writeFileSync(join(home, ".codex", "auth.json"), JSON.stringify({ OPENAI_API_KEY: tokens.codexKey, tokens: { access_token: tokens.codexToken, refresh_token: tokens.codexRefresh, id_token: tokens.codexId } }));
    writeFileSync(join(home, ".gemini", "oauth_creds.json"), JSON.stringify({ access_token: tokens.gemini, refresh_token: tokens.geminiRefresh }));
    writeFileSync(join(home, ".config", "git", "credentials"), `https://octocat:${tokens.git}@github.com`);
    writeFileSync(join(home, ".git-credentials"), `https://:${tokens.gitPasswordOnly}@github.com\n`);
    writeFileSync(join(home, ".wrangler", "config", "default.toml"), `oauth_token = "${tokens.wrangler}"\nrefresh_token = "${tokens.wranglerRefresh}"\n`);
    writeFileSync(join(home, ".kube", "config"), `users:\n- name: minikube\n  user:\n    token: ${tokens.kube}\n    client-key-data: ${tokens.kubeKey}\n`);
    const context = { repoRoot: templateScripts, homeDir: home, env: {}, userName: "fixture", keepRepoFiles: true, isRepoFile: () => true };
    const raw: Event[] = [
      { kind: "tool_result", tool: "shell", text: `dump ${Object.values(tokens).join(" ")}` },
      { kind: "tool_result", tool: "shell", text: `remote: Invalid username or password for 'https://github.com/octocat/app.git' (${tokens.gitPasswordOnly})` },
      { kind: "tool_result", tool: "shell", text: "plain output kept as written" },
    ];
    const known = cleaner.collectKnownSecrets(cleaner.makeRepoIndex(raw, templateScripts, home), home);
    const { events } = cleaner.cleanEvents(raw, { ...context, knownSecrets: known.strings });
    const serialized = JSON.stringify(events);
    expect(serialized).toContain("plain output kept as written");
    for (const secret of Object.values(tokens)) expect(serialized).not.toContain(secret);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

export async function theSessionCleanerRedactsDriveLetterPathsOutsideTheRepositoryFromAnyWorkingDirectory(): Promise<void> {
  const cleaner = (await import(pathToFileURL(join(templateScripts, "session-export.mjs")).href)) as Cleaner;
  const redacted = "[REDACTED:OUTSIDE_REPO]";
  const outside = [
    { kind: "assistant", text: "opened D:\\keys\\wallet.json ok" },
    { kind: "tool_call", tool: "shell", args: { command: "type D:/keys/wallet.json" } },
    { kind: "tool_result", tool: "shell", path: "D:\\keys\\wallet.json", text: "contents" },
  ];
  const outsideReplaced = {
    events: [
      { kind: "assistant", text: redacted },
      { kind: "tool_call", tool: "shell", args: redacted },
      { kind: "tool_result", tool: "shell", path: redacted, text: redacted },
    ],
    counts: { OUTSIDE_REPO: 3 },
  };
  const posix = { repoRoot, homeDir: join(repoRoot, "home"), knownSecrets: [], env: {}, userName: "alice", keepRepoFiles: true, isRepoFile: () => true };
  expect(cleaner.cleanEvents(outside, posix)).toEqual(outsideReplaced);
  const windows = { ...posix, repoRoot: "C:\\work\\repo", homeDir: "C:\\Users\\alice" };
  expect(cleaner.cleanEvents(outside, windows)).toEqual(outsideReplaced);
  const kept = { kind: "assistant", text: "edited C:\\work\\repo\\packages\\cli\\src\\index.ts ok" };
  expect(cleaner.cleanEvents([kept], windows)).toEqual({ events: [{ kind: "assistant", text: "edited packages/cli/src/index.ts ok" }], counts: {} });
}

export async function theSessionCleanerKeepsInRepositoryContentUnderWindowsPathSemantics(): Promise<void> {
  const ran = await nodeAsync([join(import.meta.dirname, "windows-cleaner.mjs"), templateScripts]);
  expect(ran.status, ran.stderr).toBe(0);
  const { roots, redacted, results } = JSON.parse(ran.stdout) as {
    roots: ReadonlyArray<string>;
    redacted: string;
    results: Record<string, unknown>;
  };
  const expected = {
    events: [
      { kind: "assistant", text: "edited packages/cli/src/index.ts ok" },
      { kind: "assistant", text: "edited packages/cli/src/index.ts ok" },
      { kind: "tool_result", path: "src/main.ts", text: "export {};" },
      { kind: "tool_call", tool: "shell", args: { path: "src\\main.ts" } },
      { kind: "tool_call", tool: "shell", args: redacted },
      { kind: "tool_call", tool: "shell", args: redacted },
    ],
    counts: { OUTSIDE_REPO: 2 },
    repoFiles: [true, true, false],
    filesUnder: [true, false],
  };
  expect(results).toEqual(Object.fromEntries(roots.map((root) => [root, expected])));
}
