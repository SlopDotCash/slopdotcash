# Prizes on Solana: mainnet deployment runbook

Prepared on 10 December 2026. On 10 December 2026 a `rehearsal` build ran the whole
split path on devnet with throwaway keys (120 staged entries, a real attestation,
review, commit, ten award commits, three bindings, three payments, fee claim) and
was closed again. The same day steps 3 to 10 were run as written on devnet, on the
default build of the source as it then stood, with a devnet program address
(`3MLhgvKLBVyJDowZrzHx8XVu5wJ5FKh8tBPSVrTUuaUs`, now immutable), with throwaway keys,
a stand-in 6-decimal mint and a plain keypair in place of the Squads vault: the
Docker build, the 4.3.0 deploy, every read-back hard stop, the Config, the allowed
mint (and an 8-decimal mint refused with `WrongDecimals`), the whole smoke test, a
freeze refusing `reclaim_award`, and the authority's removal. Not rehearsed: the
Squads vault transaction of step 7, `solana-verify` (steps 3, 5 and 11) and the
mainnet values the planner pins. After that run one more change was made to the
program (both releases take the Config and are refused while frozen, and a reclaim
or a release is allowed while frozen from 730 days after its commit time); those
bytes are covered by the LiteSVM suites and by the `solana-prize` CI job, and have
not been deployed to devnet. Modelled on
the [submission deposits runbook](submission-deposits-solana-deploy-runbook.md),
which was run on mainnet on 26 November 2026; its lessons are kept here (a
signing tool for base64 transactions, the buffer written under the upgrade
authority, `getLatestBlockhash` instead of `solana block`, hard-stop read-backs,
naming the recipient when closing a buffer, the authority's removal signed by
the authority).

The program is `packages/contracts/solana/programs/slop-prize`; see its
[README section](../packages/contracts/solana/README.md#prizes) and the spec
[`spec/contracts/solanaPrize.md`](../spec/contracts/solanaPrize.md). The
repository owner signs every transaction in this runbook; no agent and no Slop
service does. A deployment moves no money of anyone else's and activates
nothing: no Slop service reads the program until its address is recorded in a
separate reviewed change (the reviewed record of plan 2), and slop.cash offers
no Solana prize until plan 3 and that record say so.

Every planner command below is `node scripts/prize-plan.mjs <mode>
prize-input.json`, run from `packages/contracts/solana`. The planner only reads
the cluster and prints unsigned transactions and read-backs. It never reads a
key file, never signs and never sends. Its output is checked byte for byte
against the instruction builders of `integration/prize.mjs` by
`integration/prize-plan.unit.mjs`.

## 1. Decide and prepare

**Program address.** A new keypair, generated in step 2. It is needed once, to
deploy at that address, and gives no power over the program afterwards.

**Upgrade authority and deployer** (`$UPGRADE_AUTHORITY`, `$PAYER`). A
throwaway wallet funded for the deployment. It holds no role in the program and
is removed in step 10. It must not be one of the four Config keys (the planner
refuses that).

**Registrar: a Squads multisig vault.** Create it first, in the Squads app on
mainnet: 2 of 2, members the Solana accounts of the operator's two wallets (the
0x0676 and 0xbCA4 wallets). **Know the risk of 2 of 2 before creating it.** The
program can never be changed, and only the registrar can freeze, unfreeze, void
or rotate a key. If one of the two member keys is lost, the registrar can never
act again; if that happens while the program is frozen, no award is paid, and the
money stays where it is until 730 days after each list's commit, when its sponsor
can take back unpaid awards and uncommitted remainders. A 2 of 3 vault (a third
key kept offline) survives one lost key and is the recommended setup; 2 of 2 is
the operator's stated choice and this runbook is written for it. The registrar is the multisig's **vault address**
(vault index 0, the address that holds and signs), not the address of the
multisig account itself. Record the vault address, the multisig address, both
members and the threshold in `packages/contracts/DEPLOY-MAINNET.md` before
step 6. Send the vault about 0.01 SOL: it pays the rent of the USDC allow-list
account in step 7 and the fees of its own transactions.

**Identity authority and split signer: two new Ed25519 keys**, the keys of the
two plan 2 Workers. Create each straight into Cloudflare (below); only its
public key is read back. Hard stop: the two must differ from each other and from
the Solana escrow's identity authority
`Eq6tYrPnkhj3hLmSZUL9xUWjkZ3Y5j3naBAJyQyKMYzS`; the planner refuses any key of
the Solana escrow (`REVIEWED_SOLANA_PROGRAMS` in
`packages/platform/src/chain/reviewed.ts`) in any role.

**Fee recipient**: `9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG`, the Solana
account of the 0xbCA4 wallet, which already owns the fee deposit program.
**Hard stop** if it is ever `9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY`, the
Solana escrow's fee wallet: the planner refuses that address, and on mainnet
it refuses any fee recipient other than `9G6ipHDL...erAG` above. The fee recipient
can never change.

**Binding delay**: 0, fixed by the planner, as on Base and Robinhood Chain. It
can never change.

**Network domain**:
`9153d7c5242e94d5db756dc24bb60b5eca792c7bc7b9e847c05c9ce004b66a8f`, taken from
the `networkDomain` of the reviewed Solana escrow program in
`packages/platform/src/chain/reviewed.ts`. It is in every split and picks
attestation. On mainnet the planner refuses any other value; re-read it in
`reviewed.ts` before step 6.

**USDC mint.** Verify the address against a primary source at deploy time
(Circle's own page for USDC on Solana); never copy it from this file or from
any repository. Step 7 prints the mint's decimals, supply and authorities to
compare. A classic SPL mint with 6 decimals is the only kind the planner
accepts, and the program itself refuses to allow a mint of any other decimals
(`WrongDecimals`). USDC has a
freeze authority held by Circle, which can freeze any USDC account, a prize
vault included; that is accepted, as for every USDC payout.

**Never deploy a rehearsal build.** The `rehearsal` cargo feature shortens the
split review and the minimum payout period to 60 seconds for the devnet
rehearsal. Its bytes carry the line `slop-prize rehearsal build: 60-second
review and payout periods`. Steps 3 and 5 stop on it, and the planner refuses
a deployed program that carries it.

### Keys straight into Cloudflare

The signing tool below makes each key as a 64-hex-digit seed in a private
folder and prints only the public key; the seed goes into the Worker's secret
from the file and is never displayed. The two seed files are the only local
copies; they are used once more, in step 9's smoke test, and deleted in step 10.
The Worker and secret names below are the ones the release checks
(`apps/settlement/wrangler/attester-prize.solana-mainnet.production.jsonc` and
`prize-signer.solana-mainnet.production.jsonc`). Immediately after each
`wrangler secret put` below, in the same sitting and before any further release
of `main`, run the one plain placeholder `wrangler deploy` that declares that
Worker's Durable Object class (`packages/contracts/DEPLOY-MAINNET.md`, "Solana
prize program operations", step 2, says how): `secret put` creates the Worker,
from then on every release publishes it unpinned as a versioned upload, and
Cloudflare refuses that upload (code 10211) until the Durable Object class
exists, which fails the attester publication and the static site (the
8 December lesson).

```sh
umask 077 && mkdir -p ~/slop-prize-keys
prize_tool new-seed ~/slop-prize-keys/identity.seed   # prints IDENTITY_AUTHORITY
prize_tool new-seed ~/slop-prize-keys/split.seed      # prints SPLIT_SIGNER
export CLOUDFLARE_ACCOUNT_ID=<the Cloudflare account that runs the Slop Workers>
npx wrangler secret put \
  SOLANA_SIGNER_SEED --name slop-prizes-solana-mainnet-attester < ~/slop-prize-keys/identity.seed
npx wrangler secret put \
  SOLANA_SPLIT_SIGNER_SEED --name slop-prize-solana-mainnet-split-signer < ~/slop-prize-keys/split.seed
```

**Hard stop**: `IDENTITY_AUTHORITY` and `SPLIT_SIGNER` differ from each other
and from `Eq6tYrPnkhj3hLmSZUL9xUWjkZ3Y5j3naBAJyQyKMYzS`. If either `secret put`
fails, stop and make that key again. Send the identity authority about 0.01 SOL:
it pays the fee and the binding rent of step 9 (and in production of every
wallet binding, about 0.0015 SOL each).

### The signing tool

The solana CLI cannot sign a prepared base64 transaction or an attestation
message. Write this file to `~/slop-prize-keys/tool.mjs`, not into the
repository:

```js
import { createPrivateKey, randomBytes, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { Connection, Keypair, Transaction } from "@solana/web3.js";
const [mode, ...args] = process.argv.slice(1);
const load = (path) => {
  const text = readFileSync(path, "utf8").trim();
  return /^[0-9a-f]{64}$/.test(text)
    ? Keypair.fromSeed(Buffer.from(text, "hex"))
    : Keypair.fromSecretKey(Uint8Array.from(JSON.parse(text)));
};
if (mode === "new-seed") {
  writeFileSync(args[0], randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
  console.log(load(args[0]).publicKey.toBase58());
} else if (mode === "pubkey") {
  console.log(load(args[0]).publicKey.toBase58());
} else if (mode === "sign-message") {
  const plan = JSON.parse(readFileSync(args[0], "utf8"));
  const key = load(args[1]);
  if (key.publicKey.toBase58() !== plan.splitSigner) throw new Error("Not the Config's split signer");
  const secret = createPrivateKey({
    key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), key.secretKey.subarray(0, 32)]),
    format: "der",
    type: "pkcs8",
  });
  console.log(sign(null, Buffer.from(plan.messageHex, "hex"), secret).toString("hex"));
} else if (mode === "send") {
  const plan = JSON.parse(readFileSync(args[0], "utf8"));
  const keys = args.slice(1).map(load);
  const names = keys.map((k) => k.publicKey.toBase58()).sort();
  if (JSON.stringify(names) !== JSON.stringify([...plan.requiredSigners].sort()))
    throw new Error(`Sign with exactly: ${plan.requiredSigners.join(", ")}`);
  const transaction = Transaction.from(Buffer.from(plan.transactionBase64, "base64"));
  transaction.partialSign(...keys);
  if (!transaction.verifySignatures()) throw new Error("A signature is missing");
  if (process.env.SLOP_DRY_RUN === "1") { console.log("signed"); process.exit(0); }
  const connection = new Connection(process.env.SLOP_SOLANA_RPC_URL, "confirmed");
  console.log(await connection.sendRawTransaction(transaction.serialize()));
} else throw new Error("Usage: new-seed FILE | pubkey FILE | sign-message PLAN SEED | send PLAN KEY...");
```

and define, in the shell that runs this runbook (`$REPO` is the repository
checkout):

```sh
prize_tool() {
  (cd "$REPO/packages/contracts/solana" &&
    node --input-type=module -e "$(cat ~/slop-prize-keys/tool.mjs)" "$@")
}
```

It runs inside `packages/contracts/solana` so it uses that folder's
`@solana/web3.js` (`npm ci --ignore-scripts --legacy-peer-deps` there first).
`send` signs with exactly the keys the plan's `requiredSigners` names (keypair
JSON files or seed files), refuses any other set, and sends. A key file path is
given to the tool only, never to the planner. The tool was tried on 10 December
2026 for `new-seed`, `pubkey`, `sign-message` (the signature checked against
the public key) and a `send` with `SLOP_DRY_RUN=1`, including the refusal of a
wrong key; the devnet run of steps 6 to 9 sent every transaction with it.

### Costs

Ask the cluster; do not rely on a figure here:

```sh
solana rent "$(( $(wc -c < "$SO") + 45 ))" -u "$RPC"   # the program's data account
```

For orientation: the default build used in the devnet run (722,600 bytes; the
final source builds a slightly different size) cost
1,861,140,475 lamports of rent for its program data account on devnet on
10 December 2026 (about 2,576 lamports a byte; rent is the same on mainnet), spent
for good once step 10 is done. Writing the buffer and deploying cost 1.8695 SOL
from `$PAYER` in all, upload fees and the program account included. Hold at
least 2 SOL in `$PAYER`. (An earlier version of this paragraph said 3.66 SOL; that
used a wrong rate.) The Config, the allow-list
account, the smoke prize and its accounts cost well under 0.05 SOL together.

Have ready, each tried beforehand: the Agave 4.3.0 CLI (`solana`, `spl-token`;
see step 5), first on PATH; the signing tool; Docker running and
`solana-verify` installed; `jq`, `node`, `spl-token`; the Squads app open on
both member wallets.

## 2. Set the program address in the source

```sh
solana-keygen new --no-bip39-passphrase --outfile ~/slop-prize-keys/program.json
solana-keygen pubkey ~/slop-prize-keys/program.json   # PROGRAM
```

In a small reviewed change into `main`, replace the placeholder address
`Cvp9JyLxb6SS4CNiMn389QxAJnGo9a2GB2oo5z5cwTej` everywhere it appears (find
every place with `git grep Cvp9JyLx`): `declare_id!` in
`programs/slop-prize/src/lib.rs`, `slop_prize` in `Anchor.toml`, the address in
`idl/slop_prize.json` (rebuild it with `scripts/build-prize-local.sh` and format
it as the deposits runbook describes), `PROGRAM_ID` in `integration/prize.mjs`,
and the JS fixtures (`SLOP_PRIZE_WRITE_FIXTURES=1 cargo test --locked -p
slop-prize --test js_fixtures`). Run `bash scripts/test-prize-unit.sh` and
`bash scripts/test-prize.sh`. Record the merged commit as `$COMMIT`.

Replacing the placeholder address produces new program bytes, which no earlier
review, rehearsal or CI run has seen. The hard stop of step 3 is what covers
them: the deployed build must have the hash CI built at `$COMMIT`, in a run
whose `solana-prize` job passed on those exact bytes.

## 3. Build verifiably from the merged commit

Use the pinned image, tools and command of the `solana-verifiable` job in
`.github/workflows/contracts.yml` at `$COMMIT`:

```sh
git clone https://github.com/SlopDotCash/slopdotcash.git && cd slopdotcash
git checkout "$COMMIT"
IMAGE=<the SLOP_SOLANA_BUILD_IMAGE of contracts.yml at $COMMIT>
docker pull --platform linux/amd64 "$IMAGE"
docker run --rm --platform linux/amd64 \
  --mount "type=bind,source=$PWD/packages/contracts/solana,target=/workdir" --workdir /workdir \
  --env CARGO_TARGET_DIR=/workdir/docker-target "$IMAGE" \
  cargo build-sbf --manifest-path programs/slop-prize/Cargo.toml \
    --arch v3 --tools-version v1.57 -- --locked
SO=packages/contracts/solana/docker-target/deploy/slop_prize.so
readelf --file-header "$SO"                # e_flags must be 0x3
sha256sum "$SO"                            # REVIEWED_SO_SHA256
solana-verify get-executable-hash "$SO"    # REVIEWED_EXECUTABLE_HASH
LC_ALL=C grep -a -c "slop-prize rehearsal build" "$SO" # must print 0
```

On a Mac the two plain tools have other names: use `shasum -a 256 "$SO"` for
`sha256sum`, and for `e_flags` either run `readelf` inside the build image
(`docker run --rm --platform linux/amd64 --mount
"type=bind,source=$PWD/packages/contracts/solana,target=/workdir" "$IMAGE"
readelf --file-header /workdir/docker-target/deploy/slop_prize.so`) or use
`llvm-readelf --file-header "$SO"`. The same goes for `sha256sum` in step 5.

Build in this image even on a Mac: on 10 December 2026 the image under Docker
Desktop on Apple silicon (`--platform linux/amd64`, about two minutes) gave the
CI artifact's hash exactly, while `cargo build-sbf` 4.3.0 run natively on the
Mac, same tools version and lockfile, gave different bytes.

**Hard stop.** `REVIEWED_SO_SHA256` must equal the `sha256` in
`slop-prize.manifest.json` of the `solana-verifiable-<COMMIT>` artifact of a
successful `.github/workflows/contracts.yml` run at `$COMMIT`, whose
`solana-prize` job also passed (the LiteSVM suites and the validator suite on
those bytes). That manifest's `command` must have no `--features` and its
`cargoFeatures` must be `[]`; `grep -a -c` must print `0` (`-a` makes grep read the
binary file as text; a grep that skips binary files prints nothing, which is a stop,
not a pass). A rehearsal build, a
pull request's artifact, or any difference: stop.

## 4. Check the cluster and the address

```sh
solana genesis-hash -u "$RPC"        # 5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d on mainnet
solana account "$PROGRAM" -u "$RPC"  # must say the account does not exist
```

An RPC failure is not evidence. `$RPC` is a private mainnet endpoint; never
commit it. Every command names its cluster and its keypair.

## 5. Deploy

**Check the CLI first.** The build is sBPFv3, the only format either cluster
deploys: `solana feature status --display-all` read on 10 December 2026 shows
`5cC3foj77CWun58pC51ebHFUWavHWKarWyR5UUik7dnC` (SIMD-0178, enable sBPFv3) and
`B8JJXCy5amZyWG9r7EnUYLwzXSXTxG7GZ1qZ1qggo83g` (SIMD-0500, disable deployment of
sBPF v0, v1 and v2) active on mainnet and devnet. The required CLI is Agave 4.3.0,
the version CI installs. Older CLIs refuse or cannot parse an sBPFv3 file
(2.3.0 and 3.1.12 failed on 10 December 2026) and their feature lists name an
older sBPFv3 gate that reads inactive.

```sh
solana --version   # must print "solana-cli 4.3.0 "; stop otherwise
solana feature status 5cC3foj77CWun58pC51ebHFUWavHWKarWyR5UUik7dnC -u "$RPC"   # active
```

```sh
solana program write-buffer "$SO" -u "$RPC" --keypair "$PAYER" \
  --buffer-authority "$UPGRADE_AUTHORITY"                         # prints BUFFER
solana program dump "$BUFFER" buffer.so -u "$RPC"
cmp <(head -c "$(wc -c < "$SO")" buffer.so) "$SO"
solana program deploy --program-id ~/slop-prize-keys/program.json \
  --buffer "$BUFFER" --max-len "$(wc -c < "$SO")" \
  --upgrade-authority "$UPGRADE_AUTHORITY" --keypair "$PAYER" -u "$RPC"
solana program show "$PROGRAM" -u "$RPC"             # Authority: $UPGRADE_AUTHORITY_PUBKEY
solana program dump "$PROGRAM" deployed.so -u "$RPC"
sha256sum deployed.so                                # DEPLOYED_CODE_SHA256
solana-verify get-program-hash "$PROGRAM" -u "$RPC"  # must equal REVIEWED_EXECUTABLE_HASH
LC_ALL=C grep -a -c "slop-prize rehearsal build" deployed.so     # must print 0
```

`$PAYER` and `$UPGRADE_AUTHORITY` are signers (keypair paths or hardware wallet
URLs), not bare addresses; `$UPGRADE_AUTHORITY_PUBKEY` is the authority's
address. The buffer is written under the upgrade authority, because the loader
deploys a buffer only when its authority signs the deployment.

**Hard stop.** `DEPLOYED_CODE_SHA256` must equal `REVIEWED_SO_SHA256` (with
`--max-len` equal to the build's size, the program's data after its 45-byte
header is exactly the build), `solana-verify get-program-hash` must equal
`REVIEWED_EXECUTABLE_HASH`, `LC_ALL=C grep -a -c` must print `0`, and `solana program show`
must print `$UPGRADE_AUTHORITY_PUBKEY`. Otherwise stop: `initialize_config`
can be signed only by the key shown there.

If `write-buffer` stops part way, pass a buffer keypair file with `--buffer
<file>` and run it again; close an unused buffer with `solana program close
<BUFFER> --authority "$UPGRADE_AUTHORITY" --recipient <PAYER_PUBKEY> --keypair
"$PAYER" -u "$RPC"`, naming the recipient, since the CLI otherwise sends the
lamports to its default wallet. Delete `~/slop-prize-keys/program.json` once the
deployment is final.

The planner reads finalized state. Before each planner command below, wait until
the transaction before it is finalized (`solana confirm <signature> -u "$RPC"`
says `Finalized`).

## 6. Create the Config, once, with the upgrade authority

Write `prize-input.json` in `packages/contracts/solana` (it holds no secret).
`codeSha256` is `REVIEWED_SO_SHA256` from step 3, the CI-reviewed hash: step 5's
hard stop made the deployed hash equal to it, and the reviewed hash is the anchor
every later planner command checks the deployed bytes against.

```json
{
  "programId": "<PROGRAM>",
  "upgradeAuthority": "<UPGRADE_AUTHORITY_PUBKEY>",
  "codeSha256": "<REVIEWED_SO_SHA256>",
  "registrar": "<SQUADS_VAULT_ADDRESS>",
  "identityAuthority": "<IDENTITY_AUTHORITY>",
  "splitSigner": "<SPLIT_SIGNER>",
  "feeRecipient": "9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG",
  "network": "9153d7c5242e94d5db756dc24bb60b5eca792c7bc7b9e847c05c9ce004b66a8f",
  "mint": "<USDC MINT, verified against Circle's page>"
}
```

```sh
cd packages/contracts/solana && npm ci --ignore-scripts --legacy-peer-deps
export SLOP_SOLANA_RPC_URL="$RPC"
export SLOP_SOLANA_GENESIS=5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d
blockhash() {
  curl -s "$RPC" -H 'content-type: application/json' \
    -d '{"jsonrpc":"2.0","id":1,"method":"getLatestBlockhash","params":[{"commitment":"finalized"}]}' |
    jq -er .result.value.blockhash
}
blockhash   # must print a blockhash; stop if it prints nothing or an error
SLOP_SOLANA_RECENT_BLOCKHASH="$(blockhash)" \
  node scripts/prize-plan.mjs initialize prize-input.json > initialize-plan.json
```

The blockhash is read with `getLatestBlockhash`: `solana block --output json` of
CLI 2.3.0 failed on mainnet on 25 November 2026. Installed without lifecycle
scripts, every planner command first prints `bigint: Failed to load bindings,
pure JS will be used` on standard error; it is harmless.

The planner checks the cluster, that the program at `programId` is the address
in `integration/prize.mjs`, the deployed bytes against `codeSha256`, that they
are not a rehearsal build, the upgrade authority, that the four keys are
non-zero, pairwise distinct, none a key of the Solana escrow and none the
upgrade authority, the mainnet network domain, and that no Config exists.

Check `initialize-plan.json`: `requiredSigners` is the upgrade authority alone;
`registrar` is the Squads vault address; `identityAuthority` and `splitSigner`
the two Worker keys; `feeRecipient` is `9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG`;
`network` the reviewed domain; `bindingDelaySeconds` is `0`. Then:

```sh
prize_tool send initialize-plan.json "$UPGRADE_AUTHORITY"
```

within the blockhash's lifetime (about a minute; rebuild the plan if it
expires). The Config cannot be closed and its fee recipient, network and binding
delay have no update instruction. A wrong registrar, identity authority or split
signer can be replaced only by the registrar's 7-day rotation. Check every value
twice before signing.

## 7. Allow USDC, through the Squads vault

```sh
SLOP_SOLANA_RECENT_BLOCKHASH="$(blockhash)" \
  node scripts/prize-plan.mjs allow-mint prize-input.json > allow-mint-plan.json
```

Check `allow-mint-plan.json`. The planner refuses a mint whose decimals are
not 6, and so does the program. `mintFacts` must match the primary source you
used for the address: `decimals` `6`, `tokenProgram` the classic SPL Token
program, `initialized` `true`, and the mint authority, freeze authority and
supply as Circle's mint shows them in an explorer. `requiredSigners` is the
Squads vault; `instruction` lists the vault as both registrar (signer) and rent
payer (signer, writable).

In the Squads app, create a vault transaction (vault index 0) carrying exactly
that instruction: import `transactionBase58` (or `transactionBase64`) where the
app offers to import a serialized transaction, or rebuild it from `instruction`
(program, accounts with their flags, data in hex) in its transaction builder.
Compare the instruction the app shows with `instruction` before approving: same
program, same accounts in the same order with the same flags, same data. Both
members approve; one executes. A blockhash in the imported transaction does not
matter to Squads, which builds its own.

## 8. Read everything back

```sh
node scripts/prize-plan.mjs read-config prize-input.json
```

Expected: `upgradeable` `true`, `upgradeAuthority` the key you named; `config`
with the Squads vault as `registrar`, the two Worker keys, `feeRecipient`
`9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG`, `network` the reviewed domain,
`bindingDelaySeconds` `0`, `frozen` `false`, nothing pending; every entry of
`matches` `true` and `allMatch` `true`; `mint.allowed` `true` with the same mint
facts as step 7.

**Hard stop.** Do not go on unless this read-back printed a `config`, `allMatch`
is `true`, and you compared, character by character, the registrar with the
Squads vault address recorded in `DEPLOY-MAINNET.md`, the identity authority
and split signer with the public keys printed in step 1 (different from each
other and from `Eq6tYrPnkhj3hLmSZUL9xUWjkZ3Y5j3naBAJyQyKMYzS`), and the fee
recipient with `9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG` (never
`9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY`).

- No `config`: `initialize_config` has not landed. Go back to step 6. Removing
  the upgrade authority now ends the program for good.
- A wrong fee recipient, network or binding delay: do not remove the authority.
  Nothing holds money yet. Deploy again at a fresh program address (step 2).
- A wrong registrar, identity authority or split signer: the same, or rotate it
  (7 days) and read back again.
- A read through a different RPC endpoint is a useful second opinion; an RPC
  failure is not a pass.

## 9. Smoke test on mainnet, with the real keys

The last check while a fault can still be repaired by replacing the program: a
tiny sponsor-picks prize, end to end, with the real identity authority, split
signer and fee recipient. It exercises `create_prize`, `deposit`, `bind_wallet`,
staging, the real split signer's attestation in `commit_picks`, two award
commits with proofs, two payments into a fresh wallet (creating its token
account) and `claim_fees`.

**What it cannot test.** A split cannot be smoke-tested on mainnet: a split is
proposed only after the window ends, waits a 72-hour review before anyone can
commit it, and its lock opens no earlier than the payout deadline, at least 14
days after the window ends. The split path, objection, void, rotation, freeze,
reclaim and release are covered by the LiteSVM suites, the validator suite and
the devnet dress rehearsal on a `rehearsal` build. **The smoke prize's leftover
can be withdrawn only from its payout deadline, at least 14 days after its window
ends**, so the amounts are tiny: 100 base units of USDC (0.0001 USDC) in, 30 and
20 to the smoke wallet, 50 left.

Needed:

- `smokeOwner`: a wallet you keep for at least 14 days (not a Config key; the
  planner refuses one), whose USDC associated token account holds at least 100
  base units, with a little SOL.
- `smokeWallet`: a fresh wallet, as a keypair file, holding nothing; it signs
  the binding and receives the payments.
- `payer`: any wallet with a little SOL (`$PAYER` will do); it pays for the
  payments and creates the smoke wallet's token account.
- The fee recipient's USDC associated token account must exist before
  `claim_fees`. Anyone can create it, no key of the fee recipient is needed:

  ```sh
  spl-token create-account "$USDC" --owner 9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG \
    --fee-payer "$PAYER" -u "$RPC"
  ```

- The identity authority holds about 0.01 SOL (step 1).

Add to `prize-input.json`:

```json
  "smokeOwner": "<SMOKE_OWNER_PUBKEY>",
  "smokeWallet": "<SMOKE_WALLET_PUBKEY>",
  "payer": "<PAYER_PUBKEY>",
  "smokeNonce": "1"
```

The prize ID is the SHA-256 of `slop-prize:deployment-smoke-test:prize:<smokeNonce>`
and the smoke actor is account ID 18446744073709551615, which no GitHub account
has, so no reader takes either for a real prize or contributor. Use a new
`smokeNonce` to run the test again.

Write down the fee recipient's USDC balance first:

```sh
spl-token balance "$USDC" --owner 9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG -u "$RPC"
```

**Create and fund.** One transaction by the owner, with a window ending 120
seconds after the cluster's finalized time (`smokeWindowSeconds`, 60 to 600,
changes it). The window is counted from the finalized clock read when the plan
is printed, and the deposit in the same transaction is refused once the window
has ended. Send `smoke-create` at once after printing it, with no finality wait
or other step in between, and keep the window at 120 seconds or more; the
optional `smoke-deposit` also needs 30 seconds of it left. The waits for
finality before the bind, stage and picks steps may run past the window's end:
those steps do not need it open.

```sh
SLOP_SOLANA_RECENT_BLOCKHASH="$(blockhash)" \
  node scripts/prize-plan.mjs smoke-create prize-input.json > smoke-create-plan.json
prize_tool send smoke-create-plan.json <SMOKE_OWNER_KEYPAIR>
```

Check the plan first: `deposit` `"100"`, `payoutDeadline` 14 days after
`windowEnd`, `requiredSigners` the owner. (`smoke-deposit` adds one base unit
from `smokeFunder` while at least 30 seconds of the window are left; it is
optional, and `smoke-read` accounts for it.)

**Bind the smoke wallet.** Signed by the identity authority (fee payer) and the
smoke wallet:

```sh
SLOP_SOLANA_RECENT_BLOCKHASH="$(blockhash)" \
  node scripts/prize-plan.mjs smoke-bind prize-input.json > smoke-bind-plan.json
prize_tool send smoke-bind-plan.json ~/slop-prize-keys/identity.seed <SMOKE_WALLET_KEYPAIR>
```

**Stage the two picks.** By the owner:

```sh
SLOP_SOLANA_RECENT_BLOCKHASH="$(blockhash)" \
  node scripts/prize-plan.mjs smoke-stage prize-input.json > smoke-stage-plan.json
prize_tool send smoke-stage-plan.json <SMOKE_OWNER_KEYPAIR>
```

**Attest and commit.** Once the window has ended and the staging is finalized,
print the picks message; the planner checks that the staging account holds the
two picks and their root. Sign it with the real split signer:

```sh
node scripts/prize-plan.mjs smoke-picks prize-input.json > smoke-picks-message.json
prize_tool sign-message smoke-picks-message.json ~/slop-prize-keys/split.seed   # PICKS_SIGNATURE
```

Add `"picksSignature": "<PICKS_SIGNATURE>"` to `prize-input.json`, then:

```sh
SLOP_SOLANA_RECENT_BLOCKHASH="$(blockhash)" \
  node scripts/prize-plan.mjs smoke-picks prize-input.json > smoke-picks-plan.json
prize_tool send smoke-picks-plan.json <SMOKE_OWNER_KEYPAIR>
```

The planner refuses a signature that is not the Config's split signer's over
that message, and a window that has not ended. The transaction carries the
Ed25519 check, `commit_picks` for batch 1 and both award commits.

**Pay and claim the fees.** Signed by `payer`:

```sh
SLOP_SOLANA_RECENT_BLOCKHASH="$(blockhash)" \
  node scripts/prize-plan.mjs smoke-pay prize-input.json > smoke-pay-plan.json
prize_tool send smoke-pay-plan.json "$PAYER"
```

Check the plan first: `net` `["29","19"]`, `fees` `["1","1"]`, `destination`
the smoke wallet, `feeAccount` the fee recipient's USDC account.

**Read every balance back:**

```sh
node scripts/prize-plan.mjs smoke-read prize-input.json
```

Confirm, and stop if any of these is not so:

- `allMatch` is `true`: the vault holds 50, `free` is 50, nothing reserved or
  accrued, `totalPaid` 48, `totalPayoutFees` 2, one picks batch, both awards
  paid, the smoke wallet's USDC account holds 48.
- `feeAccountBalance` is the starting figure plus 2.
- The owner's USDC balance fell by 100.
- In an explorer, the transactions moved exactly these amounts and nothing else.

If a step fails: do not remove the upgrade authority. While the authority
exists the program can be replaced with a corrected build, through the escrow's
buffer procedure in `packages/contracts/DEPLOY-MAINNET.md` section 2; once it is
removed it cannot. The 50 left in the smoke prize can be withdrawn by the owner
from its payout deadline with `withdraw_unused` (the `withdrawUnused` builder of
`integration/prize.mjs`), less the 2% fee rounded up; leaving it is harmless.

## 10. Remove the upgrade authority

It cannot be undone. Immediately before, in the same sitting:

```sh
solana program show "$PROGRAM" -u "$RPC"
#   Authority: $UPGRADE_AUTHORITY_PUBKEY (not "none", not another key)
node scripts/prize-plan.mjs read-config prize-input.json   # step 8's hard stop again: allMatch true
node scripts/prize-plan.mjs smoke-read prize-input.json    # allMatch true
```

Removing the authority before `initialize_config` has landed kills the program:
nobody could ever create the Config, and the rent is spent. Only then:

```sh
solana program set-upgrade-authority "$PROGRAM" --final \
  --upgrade-authority "$UPGRADE_AUTHORITY" --keypair "$PAYER" -u "$RPC"
solana program show "$PROGRAM" -u "$RPC"   # Authority: none
solana transaction-history <PROGRAM_DATA_ADDRESS> -u "$RPC" --limit 1   # the removal's signature
```

`set-upgrade-authority` prints no signature; the newest transaction of the
program data account (the `ProgramData Address` that `program show` prints) is
the removal, for the record of step 12.

Set `"upgradeAuthority": null` in `prize-input.json` and run `read-config` again:
`upgradeable` must be `false`, with the same Config. Run it once more with the old
authority in the file: it must refuse with "Upgrade authority mismatch".

Then delete `~/slop-prize-keys/identity.seed` and `~/slop-prize-keys/split.seed`
(the Workers keep their copies; a lost Worker secret is replaced by the
registrar's 7-day rotation, never by restoring a file) and the program keypair.
Keep the smoke owner's key until its leftover is withdrawn or abandoned.

## 11. Publish the verification (optional)

```sh
solana-verify verify-from-repo -u "$RPC" --program-id "$PROGRAM" \
  --library-name slop_prize --mount-path packages/contracts/solana \
  --commit-hash "$COMMIT" https://github.com/SlopDotCash/slopdotcash
```

If the default `solana-verify` image cannot build this lockfile (as for the
escrow), the hashes of steps 3 and 5 are the evidence and this step is skipped.

## 12. Record it

A separate reviewed change, not part of deployment. Add to
`packages/contracts/DEPLOY-MAINNET.md` and the program's README section: the
program address; the deployment, `initialize_config` and smoke test
transactions; the Squads transaction that allowed USDC; the commit; both hashes;
the read-backs of steps 8 and 10; the registrar (vault address, multisig
address, members, threshold), identity authority, split signer, fee recipient,
network domain and binding delay; the USDC mint and the primary source it was
checked against. The authority removal is recorded by its read-back
("Authority: none"). Then follow `packages/contracts/DEPLOY-MAINNET.md`,
"Solana prize program operations": the placeholder deploy of both Workers, the
SOL each holds, the reviewed-record pull request (`REVIEWED_SOLANA_PRIZE_PROGRAMS`
with a test that its `codeSha256` equals the CI artifact's hash) and the keeper
lines for toonbox.

## If something is wrong after deployment

Before step 10: replace the program with a corrected build through the
buffer procedure. After step 10 the program cannot be changed. The registrar
(both Squads members) freezes the program, which stops bindings, split
proposals and commits, picks, award commits, payments, award reclaims and
releases of uncommitted remainders; while frozen it can void a pending split
or a binding. Deposits, withdrawals of what the lock allows, objections and
fee claims still work. A reclaim or a release is allowed again, even while
frozen, from 730 days after the commit time it measures from. If a
contributor reports a stolen wallet, freeze and void that actor's binding:
the owner can cancel a pending replacement at most three times between
payments, so the old wallet cannot be kept payable for long, but only the
registrar's void removes it at once. New prizes
then go to a corrected program at a new address.

Accepted risks to keep in mind while operating it (also in the spec):

- Once three of the owner's cancels are counted between payments, the owner
  cannot cancel a hostile pending rebind written by a compromised identity
  authority; it becomes payable after 3 days unless the registrar proposes an
  identity authority rotation (cancels then stop counting) or freezes the
  program and voids the binding.
- A registrar that freezes the program and can never unfreeze it (a lost key
  in a 2 of 2 vault) stops payments for good. The money is not held for good:
  from 730 days after a list's commit its sponsor can reclaim unpaid awards
  and release the uncommitted remainder even while frozen, then withdraw. The
  contributors behind those awards are never paid by the program.
