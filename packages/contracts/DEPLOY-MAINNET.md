Copied from SlopDotCash/slopdotcash (`main`, `eb4f41bee`). Its commands and
the paths outside this package (`bun`, `scripts/`, `workers/`, `src/lib/`, `docs/`,
`contracts/*.ts`) belong to that repository; `contracts/evm` and `contracts/solana`
are `packages/contracts/evm` and `packages/contracts/solana` here.

> Current owner decision (24 October 2026): deploy replacement EVM UUPS proxies
> with `ESCROW_UPGRADE_AUTHORITY` explicitly set and `BINDING_DELAY = 0`.
> The script deploys vault logic, factory logic and an atomically initialized
> factory proxy. Retain Solana upgrade authority. Neither upgrade path has a
> timelock. Historical immutable contracts retain their original behavior.
> Record `evmUpgrade` (authority, both implementation addresses and both code
> SHA-256 digests) alongside the proxy digests. Read ERC-1967 implementation
> slots at the same finalized block used for verification. Proxy bytecode alone
> does not prove the approved logic. After an upgrade, review and append a new
> registry revision before treating the new implementation as accepted, and keep
> the outgoing implementation in its reviewed history so events from before the
> upgrade still verify. Copy the same `evmUpgrade` (including `history`) into the
> executor's pinned `PAYMENT_DEPLOYMENTS`; it is compared field by field, and a
> mismatch makes monthly signing fail closed. Each history entry's
> `supersededAtBlock` is the block of the LAST proxy upgrade (vault or factory)
> that leaves that review; events after it from that review are rejected, so a
> bound set at the first of several upgrades would reject events from proxies
> not yet upgraded.
>
> The bundled monthly reserve upgrades finalized on Base, Ethereum, Robinhood
> Chain and Solana on 26 October 2026. Do not repeat them to complete setup.
> The EVM records are below; the [Solana upgrade record](https://github.com/SlopDotCash/slopdotcash/issues/901#issuecomment-6406837627)
> identifies its exact artifact and finalized transaction. This includes the
> owner's release of a provably unsettleable monthly reserve. The earlier
> `bce5b0df` deployment and proposed `d29200ec…` hash are superseded.
> Registry acceptance, network activation and first reconciled payments remain
> under #904. A deployed program alone does not complete those steps.

# Owner-controlled escrow mainnet deployment

## Current mainnet deployments

The owner approved activation on every network on 24 October 2026. These are
deployments, not project activations. The initial source is `main` at `bce5b0df`.
Base then received the `208fbf5b` upgrade, and all three EVM networks then
received the bundled monthly reserve V2 upgrade from `7fdedd35`, as recorded below.
The independent reviews were waived (#903), not completed.

The EVM deployments (Base 8453, Ethereum 1, Robinhood Chain 4663) use the same
addresses and runtime code. Since the bundled upgrade (26 October 2026), every
network selects the same implementations:

| Role                   | Address                                      | Runtime SHA-256                                                    |
| ---------------------- | -------------------------------------------- | ------------------------------------------------------------------ |
| Factory proxy          | `0xe51AbF8c6Dbb3Ca6E9AD09F2dc6EF141d7364aAb` | `afb62459ccdd87d344b8bfa367c8dc49586323316bb8a51f1dfbe753336c0509` |
| Factory implementation | `0x9f27aec70559D8f4CA1A62398e673A25B1cE3e2f` | `976208154ce5e58f59d826e58273d917adc226109bf95ab4894b9cf144e4a1dd` |
| Vault implementation   | `0x90C46e3E5be35B1048cD69403d1402Feed1240D8` | `155c7ea2fdeeaeccfd6daac64b6105e968c1927092f8761f34090a8b42e15bfc` |

Superseded implementations: the initial `bce5b0df` factory
`0xc831Fc745a63161Df6Fae612bDFE77B969b329fE` (`62a3bf4a…4275`) and vault
`0xe137dE4fbAc6438007703065C905a58b03322Fc8` (`1c21fa90…d551`) on all three
networks, and the Base-only `dd1af34d` vault template
`0x6A79B8970E980159c362d11F37dC8BFFbF2da027` (`112ea257…b1e3`). No vault
existed on any network before the upgrade, so no deployment record has an
implementation history.

Registrar `0xd64F35aC87D9a1FB8eBD44e745c24436B606cF60`, identity authority
`0x31B87d13f9091bC3b8A5cb6F45C8b3cB99Ed6d70`, fee recipient
`0x8f77C37D8650776bFe73c9b12B15209eE15D9b86`, upgrade authority and deployer
`0x2Ad20Afa352Ec70E43A6d0E7794cf305c9Cbe35D`, binding delay 0. Sourcify has a
full match for all three initial contracts on each chain. Since 17 November
2026 it also has a match for the replacement factory and vault implementations
above on each chain, built from `7fdedd35` with the pinned `foundry.toml`
settings, and for every EVM vault registered by that date. The Robinhood Chain
Blockscout explorer shows that source. The Etherscan-family explorers
(etherscan.io, basescan.org, robin.etherscan.io) are not verified.

Solana program `7E5ZRh5y6Xgg7k3kdS75CMiTE2efoq9PqNWR5fCVDavQ` was upgraded
at finalized slot **461,493,344** from reviewed source `83827c04` (#1271).
The 685,664-byte artifact SHA-256 is
`bcf35ce6d86e516dd6479fea3cadcfdc83b9e41fe0decba70e04afad95ae568d`.
Its allocated code region is 691,632 bytes: the artifact followed by zero
padding, with `codeSha256`
`38c8d776e9d4d763f16c834d76aa0497ba1c3f2a3b8bbe17a60067268782005d`.
The ProgramData account includes a separate 45-byte loader header.
The upgrade record also reports `solana-verify get-program-hash` as
`b07b13a47e0b3c8fcad84f7c988913a24874b2f9f5e45052684cdf14eaabb03e`.
This tool-specific program hash differs from the file and padded-region
SHA-256 values above; compare each command with its corresponding value.
Upgrade authority remains `EmMRRFhjZmr2SN5RdhV98WPnUhgJxKMoE1itSwUsU8tr`.

Config `9hjoFnUrgF65K4DnWSDbS1WJjoGu4LChuz8XFq73UtaS`: identity authority
`Eq6tYrPnkhj3hLmSZUL9xUWjkZ3Y5j3naBAJyQyKMYzS`, fee recipient
`9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY`, rotation authority
`2tAA47aavW2mqtCAxbn21ZqLb8xZTeq8XvkRR9emduiy`.
A fresh read on 26 October at 14:41 UTC confirmed the code at finalized
context slot 461,701,579 and these Config roles at slot 461,701,582.

The [upgrade record](https://github.com/SlopDotCash/slopdotcash/issues/901#issuecomment-6406837627)
contains the deterministic build and devnet qualification. The
[independent byte check](https://github.com/SlopDotCash/slopdotcash/issues/901#issuecomment-6407077336)
confirms the artifact prefix, zero padding and retained authority. The owner
waived a second operator and a different build machine on 25 October 2026;
that check was not completed (PRD section 11). These records do not prove
project activation, wallet binding or a first payment; continue those under
#904 without repeating the program upgrade.

### Submission fee deposit contracts (19 November 2026)

`SubmissionDeposits` (`contracts/evm/src/SubmissionDeposits.sol`, not
upgradeable, separate from the escrow) was deployed on Base and Robinhood Chain
on 19 November 2026 by the steps in
[`docs/submission-deposits-deploy-runbook.md`](../../docs/submission-deposits-deploy-runbook.md),
from `main` at `3e42b20a` (contract source unchanged since `839399ad`). The
deployer sent each from the same nonce, so both chains use one address:
`0xDe40B32A4156ABC2A05987367966d994BcFbf8D8`.

| Network                | Deployment transaction                                               | Block     | Block time (UTC)     |
| ---------------------- | -------------------------------------------------------------------- | --------- | -------------------- |
| Base (8453)            | `0x6bff20e1262df06beb043345004a58b3076210653d0d7431a53dc3a2e342a211` | 59572869  | 2026-11-19T16:15:49Z |
| Robinhood Chain (4663) | `0x1b6e2e97b92c58935d952dc4cffea679ca5df7dcf1d5ac0a75c76c8c37f01020` | 118349901 | 2026-11-19T16:15:03Z |

Read back on both chains the same day: owner
`0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7` (the S.P. operating wallet), no
pending owner, reclaim delay 2,592,000 seconds (30 days), no deposits, deposits
not paused, and runtime code hash (keccak-256)
`0xe4c13bf58d547617ad10f4ee7bf4a43fb47ab68a4f6e841f5c22acd3874c55ef`, the hash
a local build with the pinned `foundry.toml` settings gives. The deployer
`0x5d9823205961809c02ddeb9e736254367706eEDe` paid gas and holds no role.
Sourcify has a match for the contract on each chain. The Etherscan-family
explorers are not verified.

Both were deployed with the unusable address
`0x000000000000000000000000000000000000dEaD` as resolver. On 19 November 2026
the owner named the submission-fee Worker's resolver,
`0xB3a6E36f23B74C870b56fE3CCE425a78a0a8f525`, with `setResolver` on each
chain. Its key exists only as the Worker secret `SUBMISSION_FEE_RESOLVER_KEY`
and was never shown or stored anywhere else. It can only mark an open deposit
refunded to its payer or kept at the destination fixed at deposit time.

| Network                | `setResolver` transaction                                            | Block     | Block time (UTC)     |
| ---------------------- | -------------------------------------------------------------------- | --------- | -------------------- |
| Base (8453)            | `0xa02965d3ba5720b9eb8553bc644045651d1fa9af00171a1c13f75f288194c250` | 59589931  | 2026-11-19T17:12:41Z |
| Robinhood Chain (4663) | `0x3eb5b206e41934f482542ac3d0d03775cb057b78c421201a766008ee3cf7e220` | 118384715 | 2026-11-19T17:13:23Z |

Read back on both chains afterwards: resolver
`0xB3a6E36f23B74C870b56fE3CCE425a78a0a8f525`, owner unchanged, no pending
owner, no deposits, deposits not paused. The resolver address holds a little
ETH for gas on each chain and has sent no transaction.

A deployment collects no fee. Both addresses and start blocks are in
`src/lib/submission-fee.mjs`. From 19 November 2026 `SUBMISSION_FEE_MODE` was
`dry_run` in Slopbot, which recorded what it would ask and wrote nothing to
GitHub, and in the submission-fee Worker, which read the contracts and
recorded what it would send, loaded no key and signed nothing
(`workers/submission-fee/README.md`). Since 21 November 2026 both are `live`
(operator decision; PRD section 6, FEE-06): Slopbot asks for the fee on a
project whose owner turned it on, and the Worker signs the resolver's refunds
and kept fees. On that day no project had the setting on, the record-only
period had recorded no deposit and no fee row, and the first SLOP rate had
been published (effective 20 November 2026 23:00 UTC).

### Submission fee deposit program on Solana (26 November 2026)

`slop-submission-deposits`
(`contracts/solana/programs/slop-submission-deposits`, separate from the
escrow) was deployed on Solana mainnet on 26 November 2026 by the steps in
[`docs/submission-deposits-solana-deploy-runbook.md`](../../docs/submission-deposits-solana-deploy-runbook.md)
(operator decision, 26 November 2026). Its upgrade authority was removed in the
same sitting, so the program is not upgradeable and cannot be closed.

| Fact                     | Value                                                              |
| ------------------------ | ------------------------------------------------------------------ |
| Program id               | `4St4KPBhaHZw29gEaqstU9TzYHRfXLq7aat932r1uzW7`                     |
| ProgramData address      | `DfcXUzeAxvfar3xvsg1E5KM5mDE9ZG4MNa4pHWrucDff`                     |
| Deployed in slot         | 474210854                                                          |
| Data length              | 435,048 bytes                                                      |
| SHA-256 of the program   | `389b857fb05f9be1d24bdc41ad52d48801c5272bdf5ee8a7e69758674eba2444` |
| Source commit            | `88d35f1bc50c747411a41c4b0f89b2c6274c20cb`                         |
| Upgrade authority        | none (removed with `--final`)                                      |

The SHA-256 equals that of the `solana-verifiable` artifact of
`escrow-tests.yml` run 45839767536 at that commit (pinned image, build attempt
1). That run's `solana` job ran the submission deposit suite on those bytes on
a rerun attempt. The run as a whole is red only on the later, unrelated step
"Load deployed public ledger for browser checks". The independent
`solana-verify` public verification (runbook step 11, optional) was not done.

The deployer and temporary upgrade authority was the throwaway key
`26ZBDreb88gQA1XXQszPTeb5CpGQQ3AyeQCMWWKM7Hp1`. It holds no role.

| Step         | Transaction signature                                                                      | Slot      |
| ------------ | ------------------------------------------------------------------------------------------ | --------- |
| Deploy       | `2HUxox8KZngEZ9L5VU38ziNaLT5dtHYsWVrubeacGG1eNKPM2JxMy81DgZkdEqTR9i342f4Ev7GWx6q66k7s6Fmh` | 474210854 |
| `initialize` | `2cfx6Vm5NWWkFCR15yjtyD9Qt28Zocx66oWyUNN1QAu22NijAa4JqPS5Yv2QFf3dscjHmcCujQqr8YEAPsZqRky7` | 474211652 |
| `open_vault` | `3ta3zWbyXyu9Pzx4M9vNvAVztkuvRb4KmUxEPorWPc51MTCSe2p2sFRMpetjiTwiz4gcQnBJ3vVdfQQ5HKBu6pCm` | not recorded here |

The slot of `initialize`, 474211652, is the start slot.

| Account          | Address                                        |
| ---------------- | ---------------------------------------------- |
| Config           | `E7MdQ3sFJXDmNqrbTgGjDWWeTfLHXg4wUD8npN8m22nD` |
| Owner            | `9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG` |
| Resolver         | `CuAMc2TYgLdzXRHEWSikzvdQQhWLyUBRbnGizQE2Xsxv` |
| USDC mint        | `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` |
| USDC ledger      | `9WLPLtUBiah7Jv9v9P7EjafG9STVYywEgPK7v8GWdWqt` |
| USDC vault       | `CJjoopm359oTrmRXz57oJhkN1uya5FWJ2VYKJacWpEXj` |
| Fee wallet       | `9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY` |
| Fee wallet USDC  | `7FtdCr5vMJvKfs7DmdkDpWb6sdJvaouwrFyh3zo8LfET` |

The reclaim delay is 2,592,000 seconds (30 days). The fee wallet's USDC token
account, where a kept fee goes, existed before the deployment. The resolver can
only mark an open deposit refunded to its payer or kept at the destination
fixed at deposit time.

Smoke test on mainnet with the real resolver, before the upgrade authority was
removed (runbook step 9): two deposits of 1 base unit of USDC at nonce 1, which
used the same deposit address `8xEzpt7VmDRwvQo4da1UB3ENvZEM4ipf463s4EeZnAcW`
one after the other and received ids 1 and 2. Each was refunded. Afterwards the
deposit count was 2, the vault's open total 0 and its balance 0. A kept (not
refunded) deposit has not been exercised on mainnet.

| Id  | Deposit                                                                                    | Resolve (refund)                                                                           |
| --- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| 1   | `5BtBcpaN9VabW4og6YFYxSQjvSLqviyYK85gjHA4AT4MTmTtEFvibCdkHt6pYDq7TdGkqK85JCiS2yWBAhFt5FzQ` | `pQN1G8wq4HNQTbvkdPrfzbm59rbLWe7ufRZWsDdNkMME5BizHqwE9qkE7DZLhCrMZe6boaouucrjWBLHNyKPLRc`  |
| 2   | `2mVfiDHfLbMjhSfMSpsBpEV4TgPzcsAYSM1CH9FoDef6mBMKLcpZ8L5DzGv2yXwq39E3WpU7Q7xx2r7qGPLqMbQD` | `3YjcmuryaSHA7k1wFfo1C5ixQQkufpDUFVc8LX4M8MzuND4LxKhoSqa8LDKeywApS1dByzUJPciMRxc1HjF5fsen` |

After the smoke test the upgrade authority was removed and
`solana program show` reads "Authority: none".

A deployment collects no fee, and this one switched nothing on. The fee was
switched on for Solana on 26 November 2026 (operator decision), in its own
reviewed change: `SUBMISSION_FEE_SOLANA_MODE` in
`workers/submission-fee/wrangler.toml` is `live` and
`SUBMISSION_FEE_SOLANA_SWITCHED_ON` in `src/lib/submission-fee.mjs` is true, so
the pay page, Slopbot's comment and the public reads list USDC on Solana, and
the Worker reads the program and sends the resolver's transactions. SLOP stays
payable on Robinhood Chain only. The Worker's endpoint secret
`RPC_URL_SUBMISSION_FEE_SOLANA` and resolver secret
`SUBMISSION_FEE_SOLANA_RESOLVER_SEED` are set, and a record-only pass against
mainnet from Cloudflare read the program without error on 26 November 2026. A
kept (not refunded) deposit and a real pull request payment have not yet been
exercised on mainnet (`workers/submission-fee/README.md`, "Solana").

### Standing deposit contract (24 November 2026)

A second `SubmissionDeposits` (`contracts/evm/src/SubmissionDeposits.sol`,
unchanged) holds standing deposits (operator decision, 23 November 2026; PRD
section 5, "Standing deposit", and section 6, FEE-08). It was deployed on
Robinhood Chain on 24 November 2026 with
`contracts/evm/script/DeployStandingDeposits.sol` from `main` at `5c86837d`,
at `0x446604d5c3Cc99c60CCE3d5C4357BC60f5b45993`.

| Network                | Deployment transaction                                               | Block     | Block time (UTC)     |
| ---------------------- | -------------------------------------------------------------------- | --------- | -------------------- |
| Robinhood Chain (4663) | `0x473d7504451f8d226fb60fba9c669f7215e8d60da825e51ff2b9c39afcc53016` | 122128533 | 2026-11-24T09:40:49Z |

Read back the same day: owner `0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7`
(the S.P. operating wallet), resolver
`0xB3a6E36f23B74C870b56fE3CCE425a78a0a8f525` (the submission-fee Worker's,
named in the constructor), no pending owner, reclaim delay 31,536,000 seconds
(365 days), no deposits, deposits not paused. Its runtime code equals that of
the per pull request contract except for the immutable reclaim delay (runtime
code hash `0x25d7a45bb28b2ed5d579dfa937041394f2a4a4ec5850babb41c7b940921d7631`).
The deployer `0x5d9823205961809c02ddeb9e736254367706eEDe` paid gas and holds
no role. Sourcify has a full match. The Etherscan-family explorers are not
verified.

### Prize factory

Deployed 8 December 2026 on Base and Robinhood Chain. `contracts/evm/script/DeployPrizeFactory.s.sol` deploys a
non-upgradeable `PrizeFactory` (`contracts/evm/src/PrizeVault.sol`) on Base
with USDC as its only token and on Robinhood Chain with USDG. Record here, for
each network: the source commit, the deployment transaction, block and block
time, the factory address and its deployer's address, the registrar, the
identity authority, the split signer, the fee recipient (never `0x8f77C37D8650776bFe73c9b12B15209eE15D9b86`), the binding
delay, the allowed token, the runtime code hash, the deployer, and the
Sourcify result.

| Network                | Factory | Deployment transaction | Block | Block time (UTC) |
| ---------------------- | ------- | ---------------------- | ----- | ---------------- |
| Base (8453)            | `0x446604d5c3Cc99c60CCE3d5C4357BC60f5b45993` | `0xc095e6fea1bc9e71f7150c3694b25604ad1241e0cc2c0b4c13516aa16ee83b49` | 67,693,842 | 2026-12-08 11:25:44 |
| Robinhood Chain (4663) | `0x668933DF476F2eF370a76D607dd61689B61C4725` | `0x7e772d34e0ec320277f79e9a41907eb47cf67568b82c8590094f4867784c4ba7` | 133,032,578 | 2026-12-08 11:25:58 |

Both from source commit `5fd4a522394c80826e8eb446f480ee3062c319ea`, deployer
`0x5d9823205961809c02ddeb9e736254367706eEDe` (keystore `slop-deployer`, no role),
binding delay 0, factory not frozen, no pending rotation; Sourcify `match` on both.

| Role | Base | Robinhood Chain |
| --- | --- | --- |
| Registrar (Safe 1.4.1, the same address on both networks) | `0x31c7F14ac73F80589E73CFB82F45190111988f4b` | `0x31c7F14ac73F80589E73CFB82F45190111988f4b` |
| Identity authority (Worker `slop-prizes-<network>-attester`) | `0xf636d96eea1DB81F5b1529fF546732D3B420fF1E` | `0x3c0E298f8409e4a3031A91Cb1A43878B13BAb385` |
| Split signer (Worker `slop-prize-<network>-split-signer`) | `0xb152cE7AE16D96bDD5E830c11D1bb2Ce879Bf016` | `0x74e431c109e724465f06DAfce8Ca5AF221661e0C` |
| Fee recipient (S.P. operating wallet) | `0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7` | `0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7` |
| Allowed token | USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` | USDG `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` |
| Vault deployer | `0x852EE76601fc203C54f33423BEBc3D62879fFf23` | `0x3C3128ae42Da41251017dD22B4a8dF8DC9CcAc0a` |
| Factory runtime SHA-256 | `faa5f2b742b0f9ba54a9e714d363169458516ea4a1a23c2182ff20eb58cfa9a8` | `6730c2f8168f63524d7f97b6f58932c9f97637f93e66c9c59443aeb13c3c569c` |

The Safe has two owners, `0x067672F421262f086e25b1789eaE05D9886D132d` and
`0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7`, threshold 2 of 2, created by a
`createProxyWithNonce` call from `0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7` on the
Safe proxy factory `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67` (singleton SafeL2
1.4.1, compatibility fallback handler, salt nonce 20261208). The identity-authority
and split-signer keys were generated on 8 December 2026 and stored straight into the
Workers; neither was displayed. The vault code SHA-256 with immutables masked is
`ab6f4b88aba1bebccf3be721af9c8b643ed3ee0247d77d9dc4ccfba43328b9bb`, checked against a
vault created on a fork of Base.

#### Adding a prize token

Adding a project token for prizes takes two steps, in this order. First the
registrar Safe calls `setAllowedToken(token, true)` on that network's prize
factory; read `allowedToken(token)` back. Then a pull request adds the token's
address, symbol and decimals to `apps/settlement/src/kernels/prizeTokens.ts`
and is released. The site offers only listed tokens and the factory refuses
any token it does not allow, so a token listed before the Safe call would
fail at vault creation. A token that takes a cut on transfer cannot be used:
the vault's deposit and payout balance checks refuse it. First token: SLOP
(`0xfeb4E36FA4a2A494FF25ae4a63491e4c584A67AE`, 18 decimals) on Robinhood
Chain, factory `0x668933DF476F2eF370a76D607dd61689B61C4725`.

#### Prize factory operations

Do these steps in order, once for Base and once for Robinhood Chain.

1. Create a Safe on the network to act as the registrar. Record its address,
   every owner address and its threshold in this section before deploying.
   The registrar must be a contract; the factory refuses a plain account.
2. Generate the identity-authority key and the split-signer key. Three keys
   must never be the same: the escrow identity authority
   `0x31b87d13f9091bc3b8a5cb6f45c8b3cb99ed6d70`, the prize identity authority
   and the split signer. The release refuses a prize vault whose identity
   authority or split signer is also an escrow identity authority on the same
   network, or whose split signer is also its prize identity authority, and
   the split signer refuses to run with the prize identity authority's key. Never print a private key. Pipe
   each new key straight into `wrangler secret put` by hidden input and print
   only its address, for example
   `cast wallet new --json | jq -r '.[0].private_key' | npx wrangler secret put SIGNER_PRIVATE_KEY --name slop-prizes-base-mainnet-attester`
   and `... | npx wrangler secret put SPLIT_SIGNER_PRIVATE_KEY --name slop-prize-base-mainnet-split-signer`,
   with `CLOUDFLARE_ACCOUNT_ID` set to the Eliza Labs account. Store
   `PAYMENT_RPC_URLS` on both Workers the same way. Use the
   `robinhood-mainnet` Worker names on Robinhood Chain. Storing a secret
   creates the Worker if it does not exist; the release updates a prize Worker
   only once it exists and never creates one. The identity-authority Worker
   needs a little native gas on the network; the split signer sends no
   transaction.
3. Choose the fee recipient: an address the S.P. owns, never
   `0x8f77c37d8650776bfe73c9b12b15209ee15d9b86`. The deploy script refuses
   that address.
4. Deploy with `contracts/evm/script/DeployPrizeFactory.s.sol`, giving
   `PRIZE_REGISTRAR` (the Safe), `PRIZE_IDENTITY_AUTHORITY`,
   `PRIZE_SPLIT_SIGNER`, `PRIZE_FEE_RECIPIENT` and, if wanted,
   `PRIZE_BINDING_DELAY`. Fill the table above and verify the source on
   Sourcify.
5. Open a pull request that adds the factory to `REVIEWED_PRIZE_FACTORIES` in
   `packages/platform/src/chain/reviewed.ts`, with `vaultImmutableRegions`
   taken from the forge artifact of `PrizeVault`. The same pull request must
   add a test that compares the entry's `vaultImmutableRegions` with the
   `deployedBytecode.immutableReferences` of the forge artifact built at the
   entry's `sourceCommit`, so a wrong offset cannot hide a changed vault. Until that entry exists
   the release plans no prize pin: the prize attesters and split signers
   run with no pins and no schedule, and their secrets stay optional.
6. Once that entry is released, `slop.cash/prizes/new` opens by itself for
   that network: sponsors create pot records and their own vaults, and the
   site registers each vault after finality. Give the keeper
   `prizeVaultsFromSite: "https://slop.cash"` in its config so it reads the
   registered prize vaults from the site instead of a hand-written list.

Immediately after the `wrangler secret put` that creates a new prize Worker,
in the same sitting and before any further release of `main`, run one plain
`npx wrangler deploy` of a placeholder that only declares its Durable Object
class (`PaymentSignerJournal` for an attester, `PrizeSplitSignerJournal` for a
split signer); the release then replaces it. The reason: `wrangler secret put` creates the Worker, from then on every release publishes
it unpinned as a versioned upload, and Cloudflare refuses that upload (code
10211) until the Durable Object class exists, which fails the attester
publication and the static site. This
is the 8 December 2026 lesson, met by all four EVM prize Workers.

### Solana prize program deployment

Operator decision, 13 December 2026. The `slop-prize` program was deployed on
Solana mainnet on 13 December 2026 by `docs/solana-prize-deploy-runbook.md`, and
its upgrade authority was removed the same day, so it cannot be changed or closed.

| Fact | Value |
| --- | --- |
| Program | `5wBYk7hCGgrba6rePE3JaFT32AXJPYKKF5TkKrzyPdYK` |
| Program data account | `CUpmSczLT31RP6tQPwS6qRHZLS8gecYGSWteRFenpWj8` |
| Source commit | `f7a4a2e8f36fc4af936db758a1972065091be7f9` |
| Program SHA-256 (730,288 bytes, sBPF v3) | `5c3d7b2e5837cc642441b3afb45ee2c19b50f6e3fa88843ca00d7262ef6b1aec` |
| Config account | `4tf59dctSxzeEDVVjtpiHsYuaTBZNaj7dFvJP5u3dwMj` |
| Registrar (Squads v4 vault, index 0) | `AciUoYYGpQvWh12ECkZrqoLE8ATV7FJiKeuLnfvL6xcK` |
| Identity authority (Worker `slop-prizes-solana-mainnet-attester`) | `B4uX7xY7v5CJc79HJdoj7GGS81Vaa6VcJCQhrKQz9YzL` |
| Split signer (Worker `slop-prize-solana-mainnet-split-signer`) | `8tEiUw5CUTJCXz396m6jFq4hb9mEbmT8LMhip3wgpBzy` |
| Fee recipient (Solana account of the S.P. operating wallet) | `9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG` |
| Network domain | `9153d7c5242e94d5db756dc24bb60b5eca792c7bc7b9e847c05c9ce004b66a8f` |
| Binding delay | 0 |
| Allowed mint | USDC `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` (allowed-mint account `jqjcuCh3RgYh9uCvQEDiHeoKPmHKcKdE9wJX2RkHHun`) |
| Deployer (throwaway, no role after the last step) | `BqtGhjbN9DPJK3Lu1dtaJ3GC8UQuD9Uv7NtfedNUfRcg` |

| Step | Transaction | Slot |
| --- | --- | --- |
| Deploy | `4ui1BRmcJS65iUYZW2LsLXZiw9zErzTJopjRJ3XkKRiCDA1XsJwfVWfBVPQU6Y6bS29KrUExZ9feAJixr8iQKHH7` | 481164783 |
| `initialize_config` | `wet3zXmijSYQoi7MDkFQjxSgkCcmYD5GJJ4oZLBbTTrgRMaTJwevtebsitJS4nmGEKk75rek8JWxdoUDQQ6uWZc` | 481165813 |
| Allow USDC (executed by the Squads vault) | `2ipgm1MuGkNSYaP9LBsQHrsfyAXVRJLCGRuCi8hxSGVTR2DS1LPkCZuobqjaxL56Z9zM4tgWPfyNNyWooxhbECxQ` | 481167747 |
| Remove the upgrade authority | `2ivMna1u2bEJF15aoG1eGmpXLipBBedWB58cv9zSYkJT8ms7vSFPfrcQBfyjjCHxtY8EFAjcTLUwUkyoFiXvtsfa` | 481169537 |

The deployed bytes were dumped from mainnet and are byte-identical to the
program built by the `contracts` workflow at the source commit (run
49126307039, artifact `solana-verifiable-f7a4a2e8f36fc4af936db758a1972065091be7f9`)
and to a local build in the same pinned image; that build's manifest is kept at
`packages/contracts/solana/reviewed/slop-prize.solana-mainnet.manifest.json`.
The comparison was by SHA-256 and `cmp`; `solana-verify` was not run.

The registrar is a Squads v4 multisig, account
`JAueRu1LpffYRtxxUfDD9Tnk14gVD7ZDhBvPon4jpx2V`, threshold 2 of 2, no time lock
and no config authority. Its members are
`5C71fZhZ1AffQ6X7JfN3fMQZct1mTEvysNYanEviGJVz` and
`FQwMv8fJVPAEQihvwTcFWunVBUiU7vcrjJqkrcNsrxoH`, both wallets of the operator.
With two of two, a lost member key means the program can never again be frozen
or have a key rotated. The identity-authority and split-signer keys were
generated on 13 December 2026 and stored straight into the Workers; neither was
displayed. The USDC mint was taken from Circle's published contract addresses.

Smoke test, 13 December 2026, a picks prize of 100 base units of USDC owned by
the deployer (prize `6MfKtPiMztKDnCxyQzzDkS9KDayyLrySFDnvHLS6Cptq`): create
`tMfGSU7u9sRtv42uZTNFfhajUus1J7BCah5EFo1pvMZQZwXYjmEPFeDqMzSm6bC9CFQMyaPK6CYbTqdZQUExQSU`,
bind `3e4L45kb6YX4KaeUmhP7nSNm8kghqUdgoyDNzKSboHAmu9qrPmYTpp1Cx1Rb7c9K4MGp8aBcdmyJxpogm8XLtE7n`,
stage `2aHKoCZGtYyX3Cop6yx96MbgGnHB8XQ3y8Y45HzmnCgdzfbMtdtDAmhKDyvToCePy7ChRB4NeRMsPCYvjdjHAEGg`,
commit picks `3gkyhGQUwTbXEXiavBtifh8NyS5r5nn6dMdLGeKb3W72hpQLDQCbek81mwGDEFzUqjcUbwEuU1GyLR6Bcf29LyEV`,
pay `2toQYZtQkkQhZBAmYZTKtfgWF4uZs2wkaQz11M6b5ASugDSNbVmJ3EcWAYikWfTUjT5Xro5CUcDqBVrsHeyXwxDC`.
The test wallet received 48 base units and the fee recipient 2, as planned.
The test signed with key files. No sponsor step has been signed with a browser
wallet through the site, a split prize was exercised only on devnet, and the
program has had AI-assisted reviews and no independent audit.

### Solana prize program operations

The `slop-prize` program is deployed by `docs/solana-prize-deploy-runbook.md`.
Its two Workers are `slop-prizes-solana-mainnet-attester` (the identity
authority; it prepares wallet bindings and records committed awards) and
`slop-prize-solana-mainnet-split-signer` (signs ready split and picks lists;
no HTTP input). Do these steps in order.

1. Make the two keys with the runbook's signing tool and store each seed
   straight into its Worker by hidden input, printing only the public key:
   `npx wrangler secret put SOLANA_SIGNER_SEED --name slop-prizes-solana-mainnet-attester < ~/slop-prize-keys/identity.seed`
   and
   `npx wrangler secret put SOLANA_SPLIT_SIGNER_SEED --name slop-prize-solana-mainnet-split-signer < ~/slop-prize-keys/split.seed`,
   with `CLOUDFLARE_ACCOUNT_ID` set to the Eliza Labs account. Store
   `PAYMENT_RPC_URLS` (with a `solana-mainnet` entry) on both the same way.
   The escrow identity authority
   `Eq6tYrPnkhj3hLmSZUL9xUWjkZ3Y5j3naBAJyQyKMYzS`, the prize identity
   authority and the split signer are three different keys, and neither
   prize key is the registrar or the fee recipient: the release refuses a
   plan otherwise.
2. Immediately after each `wrangler secret put` above, in the same sitting
   and before any further release of `main`, give that Worker the one plain
   placeholder deploy described above: `secret put` creates the Worker, from
   then on every release publishes it unpinned as a versioned upload, and
   Cloudflare refuses that upload (code 10211) until the Durable Object class
   exists, which fails the attester publication and the static site.
3. Hold SOL: the identity authority pays the fee and rent of every wallet
   binding, about 0.0015 SOL each; the keeper pays about 0.0006 SOL per award
   committed, plus the rent of its staging account while a split is staged,
   which `close_staging` and `propose_split` return.
4. Open the reviewed-record pull request: it adds the program to
   `REVIEWED_SOLANA_PRIZE_PROGRAMS` in `packages/platform/src/chain/reviewed.ts`
   (program ID, source commit, code SHA-256, registrar, identity authority,
   split signer, fee recipient, network domain, binding delay) with a test
   that the record's `codeSha256` equals the SHA-256 of the CI-built program
   artifact at the record's `sourceCommit`. The site needs no configuration
   change: the release binds `PRIZE_SOLANA_IDENTITY_ATTESTER` to the site
   once the Solana prize attester runs with pins, and drops that binding from
   `apps/app/wrangler/pages.production.jsonc` if one is written there. Until
   the record is released the two Workers run with no pins and no schedule,
   their secrets stay optional, and the release never creates them.
   Removing a program from `REVIEWED_SOLANA_PRIZE_PROGRAMS` refuses every
   release while any registered prize of that program is still in the
   registry snapshot, so retire a program only after its prizes are delisted.
5. Give the Solana keeper on toonbox `prizeVaultsFromSite: "https://slop.cash"`
   (or a `prizeVaults` entry whose `network` is `solana-mainnet` and whose
   `vault` is the base58 prize address) and, if wanted, `prizePerRun`, the
   bound on prize transactions per run (default `perRun`). The keeper key
   must hold no role on the prize: not the identity authority, split signer,
   owner, registrar or fee recipient. Its `gas.perTransaction` must cover the
   network fee plus a rent quote of 437 bytes for each writable account a
   transaction creates.
6. A split left uncommitted 24 hours after its 72-hour review fails the
   keeper run on purpose (`split_uncommitted`), so the run pages until it is
   committed. A signed split still not proposed 24 hours after the window
   ended fails the run the same way (`split_unproposed`) until it is proposed.

### Token-2022 owner vault setup upgrade (28 October 2026)

The owner approved this exact program upgrade.
The previous deployment above remains historical evidence. The upgrade finalized
at slot **462,466,131**, transaction
[`4cScJHGH…WP2T1`](https://solscan.io/tx/4cScJHGHPKNp23A5NDJ5Ydte3LbzmufkaVo22y9fmG3fKgBjHikrX7TvQFCjtruArhbdTb6zGBpZwNkzUCMWP2T1).

The 731,040-byte deployed code region has SHA-256
`f250228d87493c024737de9dea4290ed0d28ed777eaddf17b874d493b77274a6`.
It matches the retained verifiable build from source
`c9564479a65523756fd2998e04d192be3f88579a` and contract tree
`1899bd10df62916a75936c78bd6a80e5b2065a75`. The same bytes passed the
[full local-chain lifecycle run](https://github.com/SlopDotCash/slopdotcash/actions/runs/40672894952)
and match the [independent build](https://github.com/SlopDotCash/slopdotcash/actions/runs/40677418859).

The program account was extended by 39,408 bytes before uploading. Buffer bytes
were checked in full before the upgrade. The upgrade transaction cost 10,000
lamports and returned the buffer's 3,714,562,040 lamports to the funding wallet.
Finalized reads verified the code digest and the unchanged upgrade, identity,
fee-recipient and rotation authorities. No payout-execution switch was changed.
Vault creation, deposits and registration remain separate operations.

### Base monthly reserve V2 upgrade

The owner authorized the reviewed Base sequence on 25 October 2026 with a
0.001 ETH total gas ceiling for its upgrade, first vault, selected deposit and
test payment. The upgrade finalized on 26 October. Source
`208fbf5ba2896d7db6452fa8df83a2e0e7fc1f52` uses the same EVM contract and
compiler configuration as the accepted public-testnet upgrade at `71545524`
and recovery at `5ae2d5c6`. The fresh Base fork rehearsal and the exact ordered
three-transaction simulation passed before signing.

| Step                                                | Finalized transaction                                                                                  | Block    |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------- |
| Deploy vault implementation                         | [9f8128f8](https://basescan.org/tx/0x9f8128f841b4f24ee1af8a06d0b98a3c4eb34cfa218b1a11a9970682cf60410f) | 53088824 |
| Deploy factory implementation                       | [0f5d3967](https://basescan.org/tx/0x0f5d3967d76d6d7cd7df39cfb3bc6b479ea9ecd049ba01f9630946f85e36e62f) | 53088858 |
| Atomic factory upgrade and vault-template selection | [4cc82cf7](https://basescan.org/tx/0x4cc82cf7f353dae6b473c8ea4844f10c4a597f69875968a3c8139d2f9cd00dd8) | 53093023 |

At finalized block `53093153`, hash
`0x9702c52d424543aa55a7505185060a9390dbd45bf9f18216aaf5a12ba4dd0498`,
the independent read-only verifier checked all three canonical successful
receipts, sender, nonce, zero native value and exact calldata. The factory's
ERC-1967 slot selects `0x9f27aec70559D8f4CA1A62398e673A25B1cE3e2f`; its
vault template is `0x6A79B8970E980159c362d11F37dC8BFFbF2da027`. Both runtime
SHA-256 values matched the `dd1af34d` kit. The bundled upgrade below has since
replaced that vault template. The proxy runtime remains
`afb62459ccdd87d344b8bfa367c8dc49586323316bb8a51f1dfbe753336c0509`.

Registrar, identity authority, fee recipient and upgrade authority remain the
approved addresses above. Binding and authority-rotation delays are zero,
with no pending authority changes. The complete factory creation-log inventory
through that finalized block contains no vaults. Actual upgrade fees,
including Base's L1 component, total `38263652561604` wei
(`0.000038263652561604 ETH`).

This is finalized infrastructure evidence. Project vaults, funding, binding,
payments, hosted attester acceptance and future monthly execution remain
separate. New vaults register through the normal owner flow in D1; the public
factory review contains no project or owner inventory. The normal protected
release must publish the review before the website offers this factory.
External explorer verification of the replacement implementations was not
part of this evidence; exact runtime and source checks are the independent
proof here. Sourcify verification followed on 17 November 2026 (see "Current
mainnet deployments"). The
[sanitized finalized proof and checksum](https://github.com/SlopDotCash/slopdotcash/releases/tag/pr-evidence-base-upgrade-208fbf5b)
include the independent readback, exact source mapping and local rehearsal;
private signing journals and credentials are excluded.

### Bundled monthly reserve V2 upgrade (all EVM networks)

The owner authorized the section 4 kit for Base, Ethereum and Robinhood on
25 October 2026. Contract source: merged `development` commit
`7fdedd3507c3f79217ccc896ace0e0b7472ca092` (PR #1271), `ProjectEscrow.sol` git
blob `ecccaa8b…c5b1`, SHA-256 `21378ff6…856e`. Before signing, the section 4.6
fork rehearsal passed on each network at a current block (Base 53094704,
Ethereum 26273695, Robinhood 98046027), and a local fork simulation of the
exact ordered transactions passed. Every transaction is from the upgrade
authority `0x2Ad20Afa352Ec70E43A6d0E7794cf305c9Cbe35D` with value zero. The
factory step is `upgradeToAndCall(0x9f27…3e2f, setVaultImplementation(0x90C4…40D8))`
(calldata keccak `0x885f5acc…89ec`). Base already ran factory implementation
`0x9f27…3e2f`, so it needed two transactions.

| Network | Nonce | Step | Transaction | Block |
| --- | --- | --- | --- | --- |
| Base | 6 | Deploy vault implementation | [`0x56dede80…6b24`](https://basescan.org/tx/0x56dede8043bfa5c9d90d917b17a16d338d4a22e08a623d4b4f8d244fe11b6b24) | 53096312 |
| Base | 7 | Factory upgrade and template selection | [`0xc448c492…117e`](https://basescan.org/tx/0xc448c492019a7de81e71a9bb231f7411b0989364b84dadcdd308897f9081117e) | 53096318 |
| Ethereum | 3 | Deploy vault implementation | [`0x050fc657…772f`](https://etherscan.io/tx/0x050fc657693254240c2339b1f755f208f4290a30ff77b4070dfa1527f34e772f) | 26273902 |
| Ethereum | 4 | Deploy factory implementation | [`0x9cd100a5…7c4e`](https://etherscan.io/tx/0x9cd100a5a0e8d6395e50e72574c7fcf1ca89f75e73d0560e44381b68c3717c4e) | 26273904 |
| Ethereum | 5 | Factory upgrade and template selection | [`0x749f9a9e…fd36`](https://etherscan.io/tx/0x749f9a9e40f4bbc151b35fcfe0de3490821763faaa73ab28f92570e23288fd36) | 26273905 |
| Robinhood | 3 | Deploy vault implementation | `0xaf9222840b41ced1881a1fb34bae1c67c901dc0ae87dbcf6787390da9c15d851` | 98074427 |
| Robinhood | 4 | Deploy factory implementation | `0x2f0e102930acedde302a7c8925053511650321677e9ee009b498f05cd2378cdc` | 98074435 |
| Robinhood | 5 | Factory upgrade and template selection | `0x19c0da1b3c2ea8ca807a062d11996147ffc6e587e249d2d3746eed7f6512a889` | 98074439 |

A read-only check at each finalized block confirmed: every receipt is
successful and canonical, with the expected sender, nonce, zero value and
exact calldata; the factory ERC-1967 slot selects `0x9f27…3e2f`;
`vaultImplementation()` is `0x90C4…40D8`; the three runtime SHA-256 values
match section 4.3 and the proxy runtime is unchanged; upgrade authority,
registrar, identity authority and fee recipient are unchanged, with no pending
identity authority and a binding delay of 0; `monthlyReserveVersion()` is 2;
and the factory has no `VaultCreated` log from its deployment block.

| Network | Finalized block | Block hash | Actual fees |
| --- | --- | --- | --- |
| Base | 53096431 | `0xc6fca3bdc7bc7d8ba74c925d2ae87be7f44957ce545c60f9a4410c14b75da74b` | 30365858256101 wei, including the L1 data fee |
| Ethereum | 26273917 | `0xf3c40d96b590dd0b8211ba63cec6f2e2b325352cda6280cbeefe015fcb31633f` | 335919161746202 wei |
| Robinhood | 98075067 | `0x47432ebb80acfcdf77088335088a45187ac20cffa45a4e0e08b8660ea3c9088d` | 132785835436000 wei |

`supersededAtBlock` (section 4.7) is the block of each factory upgrade:
Base 53096318, Ethereum 26273905, Robinhood 98074439. No vault proxy existed,
so no vault upgrade was needed and no deployment record needs a history entry.
`contracts/evm/factories.ts` holds the new review for all three networks.

These steps deploy replacement UUPS EVM factories and vault implementations,
and deploy or upgrade the Solana program with owner-controlled upgrades.
The approved live qualification order is Base, Solana, then Robinhood.
The owner waived the separate Ethereum first-vault live qualification on
27 October 2026 (PRD section 11). Record that launch gate as waived, not as
a completed live test. Successful Base and Robinhood qualification supplies
the shared EVM coverage. Existing Ethereum asset, authority, finality and
explicit activation controls remain; this waiver authorizes no new funding
or transaction.

A human or an owner-authorized agent may execute the reviewed plan within
the owner's authorized financial scope (PRD section 11, 25 October 2026). An
authorized agent may use necessary existing credentials privately. Never print
secrets or signing material. Required acceptance, explicit mainnet activation
and the reviewed release flow remain. Application services receive only their
separately authorized attester or fee-conversion key, never deployment or
upgrade keys.
Keep signing material and transaction journals private; publish only
transaction identities and verified results.

No project activates escrow because a factory or program exists. Activation
needs a reviewed manifest revision with the deployment evidence below
(`src/lib/escrow-policy.mjs`, `assertEscrowPolicy`).

## 0. Before any network

1. Check out the reviewed commit of `main`. Record its SHA. Run
   `git status` and confirm a clean tree.
2. Record the owner waiver of independent contract and legal reviews
   ([#903](https://github.com/SlopDotCash/slopdotcash/issues/903)). Do not report
   those reviews as completed. Confirm that the testnet acceptance runs
   (`docs/robinhood-chain-testnet-runbook.md` and the Base Sepolia run) and a
   rehearsed key recovery runbook are recorded. These are launch gates.
3. Record the approved public role addresses and their
   custody:
   - `ESCROW_REGISTRAR`: proposes identity authority
     rotations. Use the owner-controlled custody process, never the attester
     service key.
   - `ESCROW_IDENTITY_AUTHORITY`: Slop's attester key (PAY-05).
   - `ESCROW_FEE_RECIPIENT`: the network fee wallet. On Base the script
     defaults to Slop's published Base fee recipient
     `0x8f77C37D8650776bFe73c9b12B15209eE15D9b86` when this variable is not
     set. On every other chain it is required.
4. Set `ESCROW_UPGRADE_AUTHORITY` to the approved deployment authority. It can
   upgrade factory and vault logic immediately. The deployer pays gas and holds
   upgrade power only if selected. Use a hardware
   wallet (`--ledger` or `--trezor`) or an owner-controlled Foundry keystore
   (`--account`). Hardware is optional; the owner selected software custody.
   Never pass a private key on the command line.
5. Use Foundry 1.7.1 (commit `4072e48705af9d93e3c0f6e29e93b5e9a40caed8`).
   Build and test the exact tree:

   ```sh
   cd contracts/evm
   forge fmt --check
   forge build --sizes
   forge test
   ```

## 1. EVM factory deployment (Base, Robinhood Chain, Ethereum)

| Network         | Chain id | Script                                         | RPC variable        |
| --------------- | -------- | ---------------------------------------------- | ------------------- |
| Base            | 8453     | `script/DeployBase.s.sol:DeployBase`           | `BASE_RPC_URL`      |
| Robinhood Chain | 4663     | `script/DeployRobinhood.s.sol:DeployRobinhood` | `ROBINHOOD_RPC_URL` |
| Ethereum        | 1        | `script/DeployEthereum.s.sol:DeployEthereum`   | `ETHEREUM_RPC_URL`  |

Each script rejects every other chain id and reverts when a required address
is missing. One factory serves every standard ERC-20 on its chain; the
project owner later creates its own vault per project, token and purpose.

### 1.1 Robinhood Chain only: opcode check

The compiled contracts use `MCOPY` (Cancun). Read the ArbOS version first:

```sh
cast chain-id --rpc-url "$ROBINHOOD_RPC_URL"                  # 4663
cast call 0x0000000000000000000000000000000000000064 \
  'arbOSVersion()(uint256)' --rpc-url "$ROBINHOOD_RPC_URL"    # must be >= 75
```

`arbOSVersion()` returns 55 plus the ArbOS version; ArbOS 20 added `MCOPY`.
Stop if the value is below 75. Record the value and block.

### 1.2 Simulate

```sh
cd contracts/evm
export ESCROW_REGISTRAR=0x...
export ESCROW_UPGRADE_AUTHORITY=0x...
export ESCROW_IDENTITY_AUTHORITY=0x...
export ESCROW_FEE_RECIPIENT=0x...      # optional on Base only
forge script script/DeployEthereum.s.sol:DeployEthereum \
  --rpc-url "$ETHEREUM_RPC_URL" --account slop-mainnet-deployer --sender 0xYourDeployer
```

Replace the script and RPC for Base or Robinhood Chain. Read the simulated
`FactoryDeployed` event: chain id, registrar, identity authority, fee
recipient, and `bindingDelay = 0`. A second person checks each address
against the recorded decision.

### 1.3 Broadcast

Run the same command with `--broadcast`. Keep the `broadcast/` artifacts out of
git. Record the factory address and the deployment transaction hash.

### 1.4 Verify the deployed factory

```sh
FACTORY=0x...
RPC="$ETHEREUM_RPC_URL"
BLOCK=$(cast block finalized --rpc-url "$RPC" --field number)
cast call "$FACTORY" 'registrar()(address)' --rpc-url "$RPC" --block "$BLOCK"
cast call "$FACTORY" 'identityAuthority()(address)' --rpc-url "$RPC" --block "$BLOCK"
cast call "$FACTORY" 'feeRecipient()(address)' --rpc-url "$RPC" --block "$BLOCK"
cast call "$FACTORY" 'upgradeAuthority()(address)' --rpc-url "$RPC" --block "$BLOCK"
cast call "$FACTORY" 'bindingDelay()(uint64)' --rpc-url "$RPC" --block "$BLOCK"
cast call "$FACTORY" 'AUTHORITY_ROTATION_DELAY()(uint64)' --rpc-url "$RPC" --block "$BLOCK"
cast code "$FACTORY" --rpc-url "$RPC" --block "$BLOCK" | xxd -r -p | shasum -a 256
```

Deploy the same build with the same constructor arguments on a local Anvil and
compare the runtime code SHA-256. The digest is the manifest's
`factoryCodeSha256`. Retain `BLOCK` with the evidence and use it for the
implementation-slot and implementation-code reads required above. Do not
resolve the moving `finalized` tag again between verification reads.

### 1.5 Source verification

```sh
forge verify-contract "$FACTORY_IMPLEMENTATION" src/ProjectEscrow.sol:EscrowFactory \
  --chain-id 1 --watch \
  --verifier etherscan --etherscan-api-key "$ETHERSCAN_API_KEY"
```

- Base: `--chain-id 8453`, Etherscan v2 API key (Basescan).
- Ethereum: `--chain-id 1`.
- Robinhood Chain: `--chain-id 4663 --verifier blockscout --verifier-url
https://robinhoodchain.blockscout.com/api/`.

`foundry.toml` pins solc 0.8.30, `evm_version = "cancun"`, optimizer 200 runs
and `bytecode_hash = "none"`; the verifier reads them from the project.

### 1.6 Each vault

Vault creation is permissionless. The project owner sends the transaction from
its own account and becomes the owner. `PURPOSE` is `0` for the ordinary vault
and `1` for a private bounty vault:

```sh
cast send "$FACTORY" 'create(bytes32,address,uint8)' \
  "$PROJECT_ID" "$TOKEN" "$PURPOSE" --rpc-url "$RPC" --account slop-mainnet-owner
KEY=$(cast call "$FACTORY" 'vaultKey(address,bytes32,address,uint8)(bytes32)' \
  "$OWNER" "$PROJECT_ID" "$TOKEN" "$PURPOSE" --rpc-url "$RPC")
VAULT=$(cast call "$FACTORY" 'vaults(bytes32)(address)' "$KEY" --rpc-url "$RPC")
```

> **The required upgrades are complete.** The finalized bundled upgrade above
> supplies `createWithMonthlyCommitment` on Base, Ethereum and Robinhood.
> `contracts/evm/factories.ts` records those reviewed implementations. Do not
> repeat the upgrade to enable project setup. The website also requires the
> network in `PAYMENT_NETWORKS`; a published factory review alone does not enable
> it. Complete the ordered activation and first-payment checks in section 3.

For a new ordinary vault under PRD decision D1, use the reviewed factory and
vault implementation that support atomic monthly setup. Replace the legacy
creation call above with:

```sh
cast send "$FACTORY" 'createWithMonthlyCommitment(bytes32,address,uint128,bool)' \
  "$PROJECT_ID" "$TOKEN" "$MONTHLY_CAP_BASE_UNITS" true \
  --rpc-url "$RPC" --account slop-mainnet-owner
```

The owner supplies `MONTHLY_CAP_BASE_UNITS`. The setting is true by default,
as on the website; pass false only when the owner opts out.
Read `monthlyCap()` and `monthlyEnabled()` from the created vault at the same
finalized block as its other acceptance reads. The legacy creation call is
for compatibility and private bounty vaults; it does not enable the default.

For a separately approved future factory upgrade, the operator first deploys
and verifies the reviewed replacement factory and vault implementations.
Prepare and simulate this unsigned factory upgrade, which also selects the
implementation for future vaults in the same transaction. This is not a step
to repeat for the current deployments:

```sh
SET_VAULT_DATA=$(cast calldata 'setVaultImplementation(address)' "$NEW_VAULT_IMPLEMENTATION")
UPGRADE_DATA=$(cast calldata 'upgradeToAndCall(address,bytes)' "$NEW_FACTORY_IMPLEMENTATION" "$SET_VAULT_DATA")
cast call "$FACTORY" "$UPGRADE_DATA" --from "$UPGRADE_AUTHORITY" --rpc-url "$RPC"
```

Only the operator signs and submits the reviewed payload. After finality,
verify the implementation slots, code hashes, selected vault implementation,
roles and existing vault mapping. Append the new factory evidence to affected
registry records before resuming verification. This does not upgrade existing
vaults or change their caps, switches, balances, bindings or awards.

Before you create a vault, check that the token is a standard ERC-20 with
exact transfers: no fee on transfer, no rebasing. Read `decimals()` and record
it. After creation, verify the vault source like the factory (the constructor
arguments are the vault implementation and the encoded initializer used for
creation), record its runtime code SHA-256 as `codeSha256`, and run
`verifyEvmDeployment` from `contracts/evm/adapter.ts` against the manifest
before activation.

Every vault is the same `ERC1967Proxy` at a new address, so each new vault
needs its own source verification. Sourcify needs no key. From `contracts/evm`
at the deployed source commit:

```sh
forge verify-contract "$VAULT" \
  vendor/openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol:ERC1967Proxy \
  --chain-id "$CHAIN_ID" --verifier sourcify --watch
```

Nothing runs this automatically when an owner creates a vault.

### 1.7 EVM evidence

Record: source SHA, Foundry version, chain id, ArbOS version (Robinhood
Chain), deployer, registrar and custody, identity authority and custody, fee
recipient, factory address, deployment transaction, `factoryCodeSha256`, local
Anvil digest, explorer verification link, and for each vault its project ID,
token, decimals, creation transaction and `codeSha256`.

## 2. Solana program deployment, upgrade and verification

Program: `slop-escrow`, ID `7E5ZRh5y6Xgg7k3kdS75CMiTE2efoq9PqNWR5fCVDavQ`
(upgradeable). It exists on devnet and on mainnet; see "Current mainnet
deployments" below. Read the target cluster again before deciding between
initial deployment and upgrade.

Use the owner-controlled operator process described above. The application
services do not receive the payer or upgrade key. The plan builders in
`contracts/solana/scripts/` read chain state and produce unsigned transactions.

Since 20 November 2026 the same Cargo workspace also holds
`slop-submission-deposits`, a separate program with its own runbook
(`docs/submission-deposits-solana-deploy-runbook.md`), deployed on 26 November
2026 ("Submission fee deposit program on Solana" above). This section
concerns `slop-escrow` only. `anchor build --verifiable` without a program name
builds every program of the workspace; the reviewed file is still
`target/verifiable/slop_escrow.so`. The step 2 command has not been rerun since
the second program was added; the `solana-verifiable` job, which names
`programs/slop-escrow/Cargo.toml`, is unchanged for the escrow, and a local build
of the escrow gives the same bytes with and without the second program
(SHA-256 compared on 20 November 2026).

Placeholders:

- `$PROGRAM` = `7E5ZRh5y6Xgg7k3kdS75CMiTE2efoq9PqNWR5fCVDavQ`
- `$PROGRAM_KEYPAIR` = the private keypair whose public key equals `$PROGRAM`;
  required only for initial deployment
- `$RPC` = a private mainnet RPC URL (`-u $RPC` below; never commit it)
- `$UPGRADE_AUTHORITY` = the current upgrade authority signer (keypair path or
  `usb://ledger?key=N`)
- `$PAYER` = the fee payer keypair for the buffer
- `$IDENTITY` = the published Slop identity authority (attester) public key
- `$FEES` = the published Slop fee recipient public key

### 1. Preconditions

1. The change is merged to `main` through a reviewed PR. CI is green on the
   exact commit. Record the commit SHA as `$COMMIT`.
2. Record the owner waiver of external reviews and the actual validation
   results for this version. A waiver is not review evidence.
3. `$IDENTITY` and `$FEES` are published and approved by the repository owner.
   They must be distinct. They cannot change after step 6.
4. Use the production build. The lifecycle suite uses the same build; zero
   mandatory delays no longer need a separate short-delay test build.

### 2. Verifiable build with the pinned toolchain

Use the official Solana 4.3.0 verifiable-build image for linux/amd64,
`cargo-build-sbf` 4.3.0, platform tools v1.57 and the locked `Cargo.lock`.
Anchor 0.32.3 provides the static syscall compatibility required by sBPFv3.

```bash
git checkout "$COMMIT"
IMAGE=solanafoundation/solana-verifiable-build@sha256:12fd4c0a0790f0fc41ef74b0cdb6bccc167ba6137eb1adb749bac649481c86bd
docker pull --platform linux/amd64 "$IMAGE"
docker run --rm --platform linux/amd64 \
  --mount "type=bind,source=$PWD/packages/contracts/solana,target=/workdir" \
  --workdir /workdir --env CARGO_TARGET_DIR=/workdir/docker-target "$IMAGE" \
  cargo build-sbf --manifest-path programs/slop-escrow/Cargo.toml --arch v3 --tools-version v1.57 -- --locked
SO=packages/contracts/solana/docker-target/deploy/slop_escrow.so
readelf --file-header "$SO"                # e_flags must be 0x3
sha256sum "$SO"                            # REVIEWED_SO_SHA256
solana-verify get-executable-hash "$SO"    # REVIEWED_EXECUTABLE_HASH
```

Record the source commit, tool versions, image digest and both hashes in the
release issue. A second operator or different machine is not required (owner
decision, 25 October 2026, PRD section 11). Qualify these exact bytes on the
test network before the authorized mainnet upgrade. Steps 3 to 9 verify the
deployed bytes, executable hash and authority.

The `solana-verifiable` job in `contracts.yml` retains
`solana-verifiable-<source SHA>` with each ELF, SHA-256 checksum, tool versions
and a manifest bound to the checked-out commit, Solana source tree, and
sBPFv3 build. Use the artifact from the exact reviewed main commit for a
production upgrade. Download and verify its checksum before qualification.

The `solana-runtime` job downloads the immutable artifact ID from its producer
and verifies the original build attempt even on a failed-job rerun. It
validates the source, architecture, size and hash, then loads the exact
escrow bytes on an owned loopback Agave validator. It uses the committed IDL to
exercise Config initialization, payout and the 332-to-340-byte migration, and
compares the ELF after testing. Neither job uses a production signing key or
deploys to a public network.

### 3. Record the current deployed program

If the program account is absent, verify the target cluster and that
`solana-keygen pubkey "$PROGRAM_KEYPAIR"` equals `$PROGRAM`. Record initial
deployment and skip the existing-program dump, hash and extension checks below.
An RPC failure is not evidence that the account is absent.

```bash
solana program show "$PROGRAM" -u "$RPC"           # record Authority and Data Length
solana program dump "$PROGRAM" current.so -u "$RPC"
sha256sum current.so                               # PREVIOUS_DEPLOYED_SHA256
solana-verify get-program-hash "$PROGRAM" -u "$RPC"
```

The previous hash must equal the hash recorded at the last reviewed release.
If it differs, stop: the program changed outside the runbook.

Before you write the buffer in step 4, compare the size of `$SO` with the
`Data Length`. If `$SO` is larger, extend the program account by at least the
difference. The loader refuses an extension below 10,240 bytes, unless it extends
the account to its maximum size, so extend by the larger of the difference and 10,240.
Do this before you write the buffer: an upgrade into a program
account that is too small fails after the buffer is paid for.

```bash
DATA_LENGTH=<Data Length from solana program show>
ADDITIONAL_BYTES=$(( $(wc -c < "$SO") - DATA_LENGTH ))
if [ "$ADDITIONAL_BYTES" -gt 0 ]; then
  if [ "$ADDITIONAL_BYTES" -lt 10240 ]; then
    ADDITIONAL_BYTES=10240   # loader minimum
  fi
  solana program extend "$PROGRAM" "$ADDITIONAL_BYTES" -u "$RPC" --keypair "$PAYER"
fi
solana program show "$PROGRAM" -u "$RPC"   # Data Length must now be >= the size of $SO
```

Example: the first-operator verifiable build for the next upgrade (#901,
source `edf3b341`) was 672,560 bytes. That build and its hash are superseded by
the bundled monthly-reserve release; rebuild from the final merged source and
repeat this size check. The bundled build at `83827c04` is 685,664 bytes,
4,272 bytes more than the mainnet program's 681,392-byte `Data Length`, so this
upgrade extends the account by the 10,240-byte minimum. The same extension and
upgrade passed on devnet on 25 October 2026 (devnet slot 515,170,272).

### 4. Write and check the buffer

```bash
solana program write-buffer "$SO" -u "$RPC" --keypair "$PAYER"   # prints BUFFER
solana program set-buffer-authority "$BUFFER" \
  --new-buffer-authority <UPGRADE_AUTHORITY_PUBKEY> -u "$RPC" --keypair "$PAYER"
solana program dump "$BUFFER" buffer.so -u "$RPC"
```

The prefix of `buffer.so` must equal `$SO` byte for byte, and any trailing
bytes must be zero:

```bash
python3 - "$SO" buffer.so <<'PY'
import sys, hashlib
local = open(sys.argv[1], 'rb').read(); remote = open(sys.argv[2], 'rb').read()
assert remote[:len(local)] == local, 'buffer differs'
assert not any(remote[len(local):]), 'nonzero trailing bytes'
print('ok', hashlib.sha256(local).hexdigest())
PY
```

### 5. Deploy or upgrade

For an initial deployment, use the program keypair as the program signer:

```bash
solana program deploy --program-id "$PROGRAM_KEYPAIR" --buffer "$BUFFER" \
  --upgrade-authority "$UPGRADE_AUTHORITY" --keypair "$PAYER" -u "$RPC"
solana program dump "$PROGRAM" upgraded.so -u "$RPC"
```

For an existing program, use its current upgrade authority:

```bash
solana program upgrade "$BUFFER" "$PROGRAM" \
  --upgrade-authority "$UPGRADE_AUTHORITY" -u "$RPC"
# equivalent: solana program deploy --program-id "$PROGRAM" --buffer "$BUFFER" \
#   --upgrade-authority "$UPGRADE_AUTHORITY" -u "$RPC"
solana program dump "$PROGRAM" upgraded.so -u "$RPC"
```

Run the same prefix check on `upgraded.so` against `$SO`. Then:

```bash
sha256sum upgraded.so                                # DEPLOYED_CODE_SHA256
solana-verify get-program-hash "$PROGRAM" -u "$RPC"  # must equal REVIEWED_EXECUTABLE_HASH
```

`DEPLOYED_CODE_SHA256` hashes every ProgramData byte after the 45-byte header,
including zero padding. It is the `codeSha256` value for every project manifest.

Optionally submit the verification to the public registry:
`solana-verify verify-from-repo -u "$RPC" --program-id "$PROGRAM" --library-name slop_escrow --mount-path contracts/solana --commit-hash "$COMMIT" https://github.com/SlopDotCash/slopdotcash`.

### 6. Create the Config once with the upgrade authority

Write `config-input.json`:

```json
{
  "programId": "7E5ZRh5y6Xgg7k3kdS75CMiTE2efoq9PqNWR5fCVDavQ",
  "upgradeAuthority": "<UPGRADE_AUTHORITY_PUBKEY>",
  "codeSha256": "<DEPLOYED_CODE_SHA256>",
  "identityAuthority": "<IDENTITY>",
  "feeRecipient": "<FEES>",
  "rotationAuthority": "<ROTATION_AUTHORITY>"
}
```

Build the unsigned transaction. The script checks the cluster genesis, the
deployed bytes, the upgrade authority, and that no Config exists:

```bash
cd contracts/solana && npm ci --ignore-scripts --legacy-peer-deps
SLOP_SOLANA_RPC_URL="$RPC" \
SLOP_SOLANA_GENESIS=5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d \
SLOP_SOLANA_RECENT_BLOCKHASH="$(solana -u "$RPC" block --output json | jq -r .blockhash)" \
node scripts/config-plan.mjs plan config-input.json > config-plan.json
```

Check `config-plan.json`: `requiredSigner` is the upgrade authority,
`identityAuthority` is `$IDENTITY`, `feeRecipient` is `$FEES`. The upgrade
authority signs `transactionBase64` with its own wallet tooling and sends it,
within the blockhash lifetime (about 60 seconds; rebuild if it expires). The
transaction is an ordinary unsigned legacy transaction, the same format as
`owner-plan.mjs` output.

Confirm the result:

```bash
node scripts/config-plan.mjs projects config-input.json   # "config" shows $IDENTITY and $FEES
```

The Config has no update or close instruction. A mistake here requires a new
program deployment, so check both keys twice before signing.

### 7. List existing Project accounts

```bash
SLOP_SOLANA_RPC_URL="$RPC" SLOP_SOLANA_GENESIS=5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d \
node scripts/config-plan.mjs projects config-input.json > projects.json
```

This is a `getProgramAccounts` query on the Project discriminator
(`cda8bdcab5f78e13`). Every entry with `"pinned": false` was created before the
Config, or with another fee recipient. Record each one in the release issue
with its owner, fee recipient, identity authority and size. The adapter refuses
every unpinned project, so its manifest cannot activate payments. Tell its owner
to create a new project under the Config and move unused funds with
`withdraw` (2% fee).

### 8. Retain the owner's upgrade authority

The owner approved continuing Solana upgradeability without a timelock on 24 October 2026.
Keep the separate owner-controlled upgrade key. Do not use `--final` and do not
transfer this authority to the identity attester or fee converter. Record its
public key in the reviewed manifest. The authority can replace fund-controlling
code; this trust remains explicit after activation.

### 9. Final checks

```bash
solana program show "$PROGRAM" -u "$RPC"   # Authority: the approved owner upgrade public key
solana program dump "$PROGRAM" final.so -u "$RPC"
sha256sum final.so                         # must equal DEPLOYED_CODE_SHA256
solana-verify get-program-hash "$PROGRAM" -u "$RPC"   # must equal REVIEWED_EXECUTABLE_HASH
node scripts/config-plan.mjs projects config-input.json   # Config unchanged
```

Every project manifest then uses `codeSha256 = DEPLOYED_CODE_SHA256`,
`upgradeAuthority = $UPGRADE_AUTHORITY_PUBKEY`, `identityAuthority = $IDENTITY` and
`feeRecipient = $FEES`. The adapter (`verifySolanaDeployment`) refuses any
other value. Attach the commands, outputs and hashes from every step to the
release issue. An upgrade is not proof of payment availability: run the funded
lifecycle on each activated project separately.

## 3. Payout activation, one network at a time

Do this section for one network. Finish it, reconcile the first payout, and
record the evidence before you start the next network. A human or an
owner-authorized agent may run these steps within the approved financial scope.

The code enables Base mainnet (section 3.6), Robinhood Chain and Solana
mainnet (section 3.7). The Ethereum value in
`workers/payment-executor/mainnet-execution.mjs` is `false`, and the
executor and the attester refuse that mainnet before they read a signer
secret. `workers/payment-executor/configure.mjs --stack production`
generates the production stack for one mainnet. It is the identity attester
Worker only (PAY-05). Slop holds no relayer key and runs no dispatcher or
other scheduled job that starts a payment (PAY-04). The project or a
permissionless executor holds the relayer key and submits the approved
payments.

### 3.1 Preconditions

1. Sections 0 to 2 are complete for this network. Record the required testnet
   acceptance evidence and the owner's waiver of the independent contract
   audit and signer/attester legal review. The waived reviews are not completed.
2. The owner creates the vault through project funding. The server verifies
   the finalized creation and records it in a permanent project revision
   (`escrow.deployments`). No per-project admin approval is required. For the
   first vault, complete the factory or program review below before owner creation.
3. The identity authority address in each factory (EVM) or Config (Solana) is
   the address of the attester key that the attester Worker will use. Read it
   back from the chain at the finalized block and record it.

### First EVM vault: reviewed factory infrastructure

`contracts/evm/factories.ts` holds only public network infrastructure reviews.
Its Base, Ethereum and Robinhood reviews derive from the finalized bundled
upgrade above. Other networks remain unavailable until their own finalized
evidence is reviewed.
An unsigned kit, a planned address or a local fork must not become a live pin.
Reuse the network definitions in `ESCROW_NETWORKS`; do not add a project,
owner, asset or vault as a bootstrap placeholder.

After the approved upgrade is signed, verify the finalized factory
proxy, its implementation and selected new-vault implementation, runtime
hashes, upgrade authority, registrar, identity authority, fee recipient and
delays. Record those reviewed fields, the source commit and expected vault
proxy runtime hash once in `REVIEWED_EVM_FACTORIES`, with the public chain
proof in the PR. Publish the review through the normal main release. Owner
setup also requires that network in `PAYMENT_NETWORKS`; its activation and
first reconciled payout remain separate section 3 gates. No secret belongs
in this file.

The owner saves the project reward policy, confirms the wallet in Earnings,
reviews creation and signs with that wallet. The server checks the actual
transaction, project, owner, asset, purpose, code and finality, then appends
the first real D1 deployment. It also accepts reviewed factory infrastructure
from an existing D1 deployment. D1 remains the only project inventory.

Only then derive the attester pins from the registered vault. A missing
attester does not block wallet confirmation or vault creation. Existing
unpaid awards and prior deployment reviews remain unchanged.
The normal main release can first install an inactive Base attester with
an empty allowlist and no cron. This lets the owner install its secrets
before creating a vault; it does not establish vault or payment readiness.

### First Solana vault: reviewed program infrastructure

`packages/platform/src/chain/reviewed.ts` holds the program review. It contains no
project, owner, mint or vault inventory. The [December upgrade](https://solscan.io/tx/2tAdHkHVXAGkyDQrfciqtxmUHXHgTfiGnkXq33mvu5q29YDSdaWgKbxqXVikusMJTApkgV6HWNg9Q9awCVfFp8xe)
finalized at slot 480394377. The 743,088 ProgramData bytes after the 45-byte
header match the [verified sBPFv3 build](https://github.com/SlopDotCash/slopdotcash/actions/runs/48786626095)
from `f489a679aea1ece4b54a5ed1154774b73cae06d8` with SHA-256
`acbf80a759a3ee33794e0fc51d4cd5cddaa72a040da2849555761044550084e3`.
The program address and upgrade authority stayed the same. The
[project migration](https://solscan.io/tx/5zzWiYPFm4VDcBp9vAjVLZX2dUWtSXMRRThQh9P4hDaV5S5nJHP5A66EeY356Sg6ZhM34uoG6f8YpgaPCbmMwxvY)
finalized at slot 480394393. All six existing project accounts retained their
332-byte prefixes and gained eight zero bytes for the open pledge total.
The migration preserved the token vaults and existing monthly accounts.

New mainnet projects use the reviewed replay domain
`SHA256("slop-escrow:solana-mainnet")`. This first-vault infrastructure choice
does not change any existing project's recorded domain. Each signed message
also binds the program and project PDA.

Owner setup verifies the cluster, executable program, exact code, upgrade
key and singleton Config before it prepares a transaction. It does not need
an existing project account. The confirmed owner wallet, registry project
digest, asset, purpose and monthly choice determine the new vault. The server
registers it only after the exact owner-signed transaction is finalized and
the created project matches those fields. Recovery uses that same transaction.
Existing D1 deployments can still supply a reviewed program configuration.

A program pin does not enable the network, attester, keeper or automatic
payments. Keep their release and first-payment gates separate. The new public
devnet lifecycle runs reported in #902 still need independent raw-receipt
reconciliation; the local bootstrap workflow is not that evidence.

### 3.2 Configure the stack

1. For a network with registered vaults, pin the signer deployments from the
   registry snapshot. For the first Base vault, use the empty-capable setup
   in section 3.6 instead:
   `bun run projects:sync`, then
   `bun run payments:deployments mainnet <network> > pinned.json`.
2. Generate the stack:
   `node workers/payment-executor/configure.mjs --stack production --network <network> --deployments pinned.json --output workers/payment-executor/.generated`.
   It writes the attester configuration only, with
   `SIGNER_STACK=production`. Review the configuration and
   `apply-production-stack.sh`.
3. Put the attester key in the managed secret store of the attester Worker
   only, as `SIGNER_PRIVATE_KEY` (EVM) or `SOLANA_SIGNER_SEED` (Solana, 64 hex
   digits). The key must match the network's reviewed identity-authority
   address. The current reviewed EVM factories use the same identity address
   on Base, Ethereum and Robinhood; each network still has its own attester
   Worker and nonce journal. Never reuse the registrar, owner, fee-wallet or
   a test key. Do not create or store a relayer key: the project or a
   permissionless executor holds it (PAY-04). The hosted signer refuses the
   relayer role on a production stack.
4. Set `PAYMENT_RPC_URLS` on the attester Worker to a private endpoint for
   this network that serves the finalized tag (EVM) or finalized commitment
   (Solana).
5. To let contributors sign the destination binding on the site, add this
   network to the Pages variable `PAYMENT_NETWORKS` in `wrangler.toml`
   through a reviewed pull request. Until then `/wallets/bind-challenge`
   refuses this network.

### 3.3 Readiness report

Run the report with the stack configurations and the private RPC map in your
local shell. The report never prints an RPC URL.

```sh
PAYMENT_RPC_URLS="$PRIVATE_RPC_JSON" \
PAYMENT_SOLANA_GENESIS="$GENESIS_JSON" \
bun run payments:readiness \
  --registry-origin https://slop.cash \
  --config "$ATTESTER_CONFIG" \
  --probe
```

For each network the report states `factory`, `attester`, `rpc` and
`executor`. `--probe` reads the chain id or genesis hash and the finalized
head; `rpc=finalized` is the only passing probe result. For this network
`factory`, `attester` and `rpc` must pass. `executor` reports `missing`,
because Slop runs no relayer or dispatcher on a mainnet (PAY-04); the
executor of the project or the permissionless executor is verified
separately. Attach the report to the release issue.

### 3.4 Enable the executor for this network

1. Open a pull request that changes only this network's value in
   `mainnet-execution.mjs` to `true` and updates
   `mainnet-execution.test.ts` to match. Link the owner's audit waiver (PRD
   section 11, "External reviews"), the testnet evidence and the readiness
   report from step 3.3.
2. The repository owner reviews and merges it (PAY-05). Deploy the attester
   Worker from that reviewed commit only.
3. Run the readiness report again. `factory`, `attester` and `rpc` must
   pass for this network.

### 3.5 First payout and reconciliation

1. Approve one small award on one project of this network through the normal
   review flow. Wait for the contributor's wallet binding. It activates
   immediately; the binding delay is zero (PRD section 11, "Contract
   timelocks").
2. The executor of the project, or a permissionless executor, submits the
   payment with its own relayer key. Slop does not submit it, and does not
   send a manual transfer with any key.
3. Confirm the finalized `Paid` event, the obligation `state=paid`, the
   contributor net amount and the fee in the explorer, and the new
   `vault_snapshots` row (block, `total_paid`, `total_payout_fees`).
4. Confirm that the funding page shows the same totals and the observed time.
5. Record the transaction, the snapshot row and the page screenshot on the
   release issue. Then start the next network at step 3.1.

### 3.6 Base mainnet activation: owner steps

The owner approved Base mainnet execution on 24 October 2026. The owner or
an authorized agent installs the secrets under PRD section 11.
`base-mainnet` is `true` in `mainnet-execution.mjs`, and the Pages
`PAYMENT_NETWORKS` in `wrangler.toml` is `["base-mainnet"]`. The production
release (`.github/workflows/deploy.yml`, job `deploy`, `main` only, environment
`slop-production`) generates the attester configuration with
`configure.mjs --stack production` from the checked registry artifact of the
verified build. The release verifies both registry-file digests first. Then:

- If the snapshot pins no Base mainnet vault and the Worker is proved absent,
  the release installs the private attester with an empty allowlist and no
  cron. No secret is required. Every signing request is refused. An existing
  Worker stays unchanged, so an empty snapshot cannot remove earlier pins or
  interrupt its journal. An ambiguous provider lookup stops the release.
- If the snapshot pins a vault, the release reads the secret names of
  `slop-payments-base-mainnet-attester` (never the values). The names must be
  exactly `PAYMENT_RPC_URLS` and `SIGNER_PRIVATE_KEY`. A missing or extra
  name stops the release before it changes the identity Worker, D1 or
  Pages. The release then deploys the attester with the commit SHA as its
  version tag and checks that the active version has that tag.

After the reviewed main release installs the inactive Worker, install its
secrets before the first snapshot that pins a Base vault reaches `main`.
A nonempty release stops if either required secret is missing. A vault is
not a prerequisite for this key setup. The empty service remains unable to
sign, even after keys are installed. Do these steps from a clean reviewed
checkout; the attester is not needed for owner wallet confirmation or creation:

1. Generate the configuration. The secrets belong to the Worker name, so this
   configuration also serves the later `main` release:

   ```sh
   bun install --frozen-lockfile --ignore-scripts
   bun run projects:sync
   bun --eval 'import { HISTORICAL_PROJECTS } from "./src/lib/projects.mjs"; import { paymentDeployments } from "./scripts/prepare-payment-deployments.ts"; console.log(JSON.stringify(paymentDeployments(HISTORICAL_PROJECTS, "mainnet", "base-mainnet")));' > /tmp/base-mainnet-pinned.json
   node workers/payment-executor/configure.mjs --stack production \
     --network base-mainnet \
     --deployments /tmp/base-mainnet-pinned.json \
     --output workers/payment-executor/.generated
   CONFIG=workers/payment-executor/.generated/slop-payments-base-mainnet-attester.json
   ```

   `.generated/` is ignored by git.

2. Install the two secrets on the attester Worker only. Wrangler reads each
   value at its prompt; do not put a value in the command, a file in the
   repository, or the shell history. The normal reviewed main release must
   have installed the Worker first. Do not create or deploy it locally.

   ```sh
   ./node_modules/.bin/wrangler secret put SIGNER_PRIVATE_KEY --config "$CONFIG"
   ./node_modules/.bin/wrangler secret put PAYMENT_RPC_URLS --config "$CONFIG"
   ```

   - `SIGNER_PRIVATE_KEY`: the `0x`-prefixed hex private key of the identity
     authority `0x31B87d13f9091bC3b8A5cb6F45C8b3cB99Ed6d70`. No other key.
   - `PAYMENT_RPC_URLS`: one line of JSON,
     `{"base-mainnet":"https://<private Base endpoint>"}`. The endpoint must
     serve the `finalized` block tag.

   Do not install a relayer key, a test key or a Solana seed. The release
   refuses any other secret name.

3. Check the names (Wrangler prints names, not values):

   ```sh
   ./node_modules/.bin/wrangler secret list --config "$CONFIG"
   ```

   The list must contain exactly `PAYMENT_RPC_URLS` and `SIGNER_PRIVATE_KEY`.

4. Fund `0x31B87d13f9091bC3b8A5cb6F45C8b3cB99Ed6d70` with a small Base ETH
   balance. The attester signs and pays gas for each destination binding
   transaction. It never pays out an award.

5. Optional: run the readiness report of section 3.3. Enter the RPC map at a
   silent prompt so that it is not in the command or the shell history:

   ```sh
   read -rs PAYMENT_RPC_URLS && export PAYMENT_RPC_URLS
   bun run payments:readiness --registry-origin https://slop.cash \
     --config "$CONFIG" --probe
   unset PAYMENT_RPC_URLS
   ```

   Before a vault is registered, the report remains not ready. After
   registration, regenerate the pins and configuration. For `base-mainnet`,
   `factory` and `attester` must be `configured` and `rpc` must be
   `finalized`. `executor` reports `missing`.

6. After vault registration, approve the normal production release: merge
   the reviewed promotion pull request from `development` to `main`. The
   `deploy` job checks the pins and secrets and installs the scheduled
   attester. Check the job log for the attester deploy, then
   check the Worker with
   `./node_modules/.bin/wrangler deployments status --config "$CONFIG"`.

Monitoring: the attester's five-minute cron run throws on any indexing or
monthly authorization failure, which shows in the Cloudflare Workers logs of
`slop-payments-base-mainnet-attester`
(`./node_modules/.bin/wrangler tail --config "$CONFIG"`). No alerting service
watches those Worker logs. The hourly
[production watch](../../.github/workflows/scheduled.yml)
(`node apps/operations/dist/programs/main.js watch production`, on `main` only)
detects one consequence from outside: it reads every vault in the public
registry and fails when its cached finalized snapshot from
`GET /api/v1/payments/projects/<id>/vault` is missing, older than the
`staleAfterMs` that the response publishes, or observed more than five
minutes in the future (beyond the allowed clock skew). It also
fails when `https://slop.cash/`, `GET /api/v1/projects` or
`https://slopbot.slop.cash/health` returns a non-2xx status or does not answer
within 20 seconds. It does not retry, uses no credentials, reads no chain RPC
and does not see attester signing, binding, indexing or monthly authorization
failures that leave the snapshot fresh. A failed run relies on GitHub's
failed-workflow email. Cloudflare Worker error notifications and a confirmed
delivery of that email to the responder remain owner steps.

Destination bindings: the attester's five-minute cron run binds them. After
it indexes the finalized vault events, it finds each reserved award on a
pinned vault whose contributor has a current signed wallet authorization and
a stored destination binding signature that is valid for at least 10 more
minutes. For each one it checks the award, the GitHub actor, the claim
digest and the wallet signature again, then submits `bindDestination` with
the identity key. It journals the signed transaction before the first
broadcast. When a broadcast result is unknown, the next run reads its receipt
and broadcasts the same bytes only while the exact claim and wallet consent
remain authorized. Obsolete or unprovable attempts stay held without a new
signature. A held nonce can still block later transactions; this safeguard
alone does not complete failure-isolation acceptance. It
checks at most 10 contributors per run. A failed binding makes the cron run
fail in the Worker logs. The attester refuses `/v1/pay`; the cron run is its
only binding path. Slop does not submit the payout: `pay` is permissionless
(step 8 below).

#### Base test payout, owner sequence

This is the sequence for the one first Base qualification transfer that the
owner approved. The row "First Base qualification transfer" in
[PRD section 11](../../docs/slop-product-requirements.md#11-source-delivery-and-acceptance)
sets its recipient, amounts, vault policy and gas ceiling. Recheck each step
against that row before you sign, and stop if eligibility, simulation or
reconciliation fails. The owner must authorize each transaction before a
human or agent sends it.

Slop's Base vault already exists (#904). Do not create a second vault, and do
not append an escrow revision on `/admin`. Owner registration accepts only the
exact reviewed creation request, so it refuses a vault made by a manual
factory call. `$RPC` is your Base RPC URL, and `--account owner` is your
Foundry keystore for the owner wallet that created the vault. Run the
commands from a clean checkout of `development`.

```sh
USDC=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
VAULT=0x6c1297c3b96a00347cb501f572cb5811c2a8ed36
ACTOR=18633264
```

1. Install the attester secrets (steps 1 to 3 above) before you register the
   vault. Each `main` release snapshots the live registry. The first release
   after registration pins the vault and stops at the secret check if a
   secret is missing.

2. Register the existing vault:
   1. Sign in with GitHub as the project steward. In **Account → Wallets**,
      confirm the owner wallet that created the vault. It must be your only
      confirmed Base wallet.
   2. On `/projects/slopdotcash/funding`, select Base and set
      **Automatic monthly payment** to Off. This is the setting that the
      creation used.
   3. Do not connect a wallet. Select **Recover existing vault**.
   4. Check the review: Base, your owner wallet, USDC, a monthly cap of
      1,000 USDC and automatic payment Off.
   5. Enter the creation transaction hash
      `0x3e9776e0598fed367611286e45ffc4c4726629dad9d1bc81261de559eb75cf63`
      and select **Check vault registration**.

   Registration appends the project revision. If the review or the check
   refuses the vault, stop and record the message on #904.

3. Merge the next promotion pull request to `main`, or run the release
   workflow by hand on `main` (step 6 above). The release pins the vault and
   deploys the attester and its cron.

4. Fund the attester for gas (step 4 above). About 0.001 ETH on Base pays
   for many bindings. The gas of every qualification wallet counts toward
   the ceiling in the PRD row.

5. Deposit 10 USDC into the vault. Use the "Fund or withdraw" panel on the
   project funding page, or approve and deposit:

   ```sh
   cast send "$USDC" 'approve(address,uint256)' "$VAULT" 10000000 --rpc-url "$RPC" --account owner
   cast send "$VAULT" 'deposit(uint128)' 10000000 --rpc-url "$RPC" --account owner
   ```

6. Commit the 1 USDC gross award. The monthly flow starts with the period
   `2026-11` and automatic monthly payment is Off, so the owner commits the
   award directly. `SOURCE` is the SHA-256 of the published
   [qualification source](https://github.com/SlopDotCash/slopdotcash/releases/tag/pr-evidence-base-qualification-ee37fc86).
   It is separate from every earned-reward cycle and evaluation, and the
   vault accepts each source only once:

   ```sh
   SOURCE=0x991cdcc980c86dee602eccb30c79290a51a67f4569b2292efad7211d62086ee3
   AWARD=$(cast call "$VAULT" 'awardId(bytes32)(bytes32)' "$SOURCE" --rpc-url "$RPC")
   cast send "$VAULT" 'commitAward(bytes32,uint64,uint128,bytes32)' \
     "$AWARD" "$ACTOR" 1000000 "$SOURCE" --rpc-url "$RPC" --account owner
   ```

   After the block is finalized (about 15 minutes on Base), the next
   attester run records the award as reserved.

7. The contributor authorizes the vault destination from **Payouts**:
   1. Confirm the payout address in **Account → Wallets**. This is an
      account-wallet proof, separate from vault consent.
   2. On `/earnings`, find the reserved award and select **Authorize payout
      wallet**. Review its exact network, vault and confirmed address.
   3. Select the wallet and sign. For EVM, switch to the named network first;
      the challenge reads the current finalized binding version from the
      reviewed registry vault. The EIP-712 signature is valid for 90 days.
      For Solana, a Wallet Standard wallet with transaction signing co-signs
      the attester's exact prepared binding; the attester pays its gas.
   4. Refresh payments. Saved consent or a submitted binding is not paid.
      Payment remains unverified until finalized reconciliation. A changed
      wallet, rejected signature or unavailable attester preserves the award.

   Within five minutes the attester submits `bindDestination`. Check it:

   ```sh
   cast call "$VAULT" 'payableBinding(uint64)(address,uint64)' "$ACTOR" --rpc-url "$RPC"
   ```

   The result is the contributor's wallet and version `1`. If it stays
   `0x0…0 0`, read the attester log with `wrangler tail` (step 6 above).

8. Pay. Any wallet may send this transaction; Slop holds no relayer key:

   ```sh
   cast send "$VAULT" 'pay(bytes32,uint64)' "$AWARD" 1 --rpc-url "$RPC" --account owner
   ```

   The contributor receives 0.98 USDC. After finality the attester run marks
   the award paid, and `/earnings` shows it.

9. Move the 2% fee (0.02 USDC) to the fee recipient
   `0x8f77C37D8650776bFe73c9b12B15209eE15D9b86`. Anyone may call it:

   ```sh
   cast send "$VAULT" 'claimFees()' --rpc-url "$RPC" --account owner
   cast call "$USDC" 'balanceOf(address)(uint256)' 0x8f77C37D8650776bFe73c9b12B15209eE15D9b86 --rpc-url "$RPC"
   ```

10. Optional: withdraw the unused 9 USDC. The vault keeps the 2% withdrawal
    fee (0.18 USDC). Use "Fund or withdraw" on the funding page, or:

    ```sh
    cast send "$VAULT" 'withdrawUnused(uint128)' 9000000 --rpc-url "$RPC" --account owner
    ```

    You receive 8.82 USDC. Run step 9 again to move the withdrawal fee.

Record the transactions on the release issue (section 3.5).

To stop new Slop attestations on a network, change its
`mainnet-execution.mjs` value back to `false` through a reviewed pull request
and release the attester Worker. The release updates an existing disabled
network's attester only while the snapshot retains a vault pin. It removes
the cron, retains the pins and journal, and grants no Pages entrypoints.
Stop the attester before a snapshot removes its last vault pin; an empty
snapshot leaves an existing attester unchanged. Do not delete the signing
secret as a stop procedure: enabling that network later requires it. Do
not delete the Worker: that deletes its signing journal. Slop cannot stop a payment that the project
or a permissionless executor submits for an approved and funded obligation.

### 3.7 Robinhood Chain and Solana mainnet activation

Operator decision of 14 November 2026: `robinhood-mainnet` and
`solana-mainnet` are `true` in `mainnet-execution.mjs`. The release derives
the Pages `PAYMENT_NETWORKS` and the attester bindings from that file, as for
Base (section 3.6). Both attester Workers already existed with their vault
pins and their secrets installed (`PAYMENT_RPC_URLS` and
`SIGNER_PRIVATE_KEY` for Robinhood Chain, `PAYMENT_RPC_URLS` and
`SOLANA_SIGNER_SEED` for Solana); the release checks the names and deploys
each with its cron. The readiness report (section 3.3) and the first payout
reconciliation (section 3.5) on each network were not run before the switch.
The Robinhood Chain `PAYMENT_RPC_URLS` endpoint must serve the finalized
tag; if it does not, the attester refuses to sign and its run fails in the
Worker logs. Ethereum stays off.

## 4. EVM monthly reserve V2 upgrade

This kit was executed on Base, Ethereum and Robinhood on 26 October 2026; see
"Bundled monthly reserve V2 upgrade" above for the finalized record. Its
rehearsal pins the pre-upgrade starting reviews, so it now refuses these
networks. A later upgrade needs a new kit.

This kit targets the contract source of PR #1271 (`SOURCE_COMMIT` below), which
bundles the owner's signed release of an unsettleable monthly reserve into V2
(owner decision, 25 October 2026). It replaces the `dd1af34d` kit and the
earlier `239d0235`, `e55a804a` and `2a4e80b3` kits.

`SOURCE_COMMIT` is the merged `development` commit that contains PR #1271:
`7fdedd3507c3f79217ccc896ace0e0b7472ca092`.
Commit identities change on rebase, so the kit pins the contract file itself:
`contracts/evm/src/ProjectEscrow.sol` has git blob
`ecccaa8ba4ada0100aa643278b45d03c22c0c5b1` and SHA-256
`21378ff6e3ac1c9b5868c7b4672d78d757fc3a6b259507cb445775abebb4856e`. Check both
at `SOURCE_COMMIT` before use; any other contract file needs a new kit.

Base already received the previous V2 kit from `main` `208fbf5b` (contract
source `dd1af34d`): [owner record](https://github.com/SlopDotCash/slopdotcash/issues/904#issuecomment-6405728213).
The zero-value factory upgrade `0x4cc82cf7f353dae6b473c8ea4844f10c4a597f69875968a3c8139d2f9cd00dd8`
finalized in block `53093023`. Its factory implementation is `0x9f27aec70559D8f4CA1A62398e673A25B1cE3e2f`
and its vault template is `0x6A79B8970E980159c362d11F37dC8BFFbF2da027`, with
runtime SHA-256 `112ea2575a1d699cb128105bf5ba7ec78a0e22f8b83051bc2114d60567a5b1e3`.
That earlier upgrade did not install the bundled release target `0x90C46e3E…` below.
The rehearsal uses that recorded Base starting review; other networks retain
the `bce5b0df` starting review. It refuses any different runtime or role.

Recheck the exact starting review before use. Rehearse this kit on a local
fork before mainnet execution. Follow the approved execution authority, launch
order and acceptance checks in section 0.

### 4.1 What changes

The new vault keeps round-up fees and atomic owner-selected monthly setup.
Existing awards keep their stored fee, including the old rounded-down fee.
Legacy methods and EIP-712 version 5 signatures keep their meaning.

V2 reserves the entire unfunded part of one signed month in a bounded call.
Anyone can then create each award from its Merkle proof. A leaf moves funds
from the monthly reserve to the award reserve; it does not debit free funds
again. Funded leaves remain executable after opt-out or the admission window.
While leaves remain, new manual awards wait. Later signed monthly admissions
can use free funds within their own caps. Funded payments and withdrawals of
free funds remain available.

The first 27 vault storage fields are unchanged, including `Award`, `Binding`
and existing mappings. New fields follow them:

| Field | Slot | Byte offset |
| --- | --- | --- |
| `pendingMonthlyGross` (`uint128`) | 18 | 1, after the existing `entered` flag |
| `ordinarySourceSequence` (`uint256`) | 19 | 0 |
| `monthlyReserves` (mapping) | 20 | 0 |
| `monthlyReleased` (mapping) | 21 | 0 |

The factory's 10 fields are unchanged. No initializer or migration call is
needed. Old source-use mappings remain authoritative; the new source sequence
starts at zero and tracks subsequent ordinary awards. Both implementation
constructors disable initialization. Existing proxies cannot initialize again.
Proxy runtime digests do not change. These are storage-compatibility findings,
not permission to roll back after V2 use (section 4.10).

### 4.2 Accepted risk: one upgrade key

The authority is `0x2Ad20Afa352Ec70E43A6d0E7794cf305c9Cbe35D` on all three
EVM chains. The owner retained this single key without a timelock. It can
replace logic that governs deposited funds. Identity, fee and keeper keys
have no upgrade power. The independent reviews were waived, not completed.

### 4.3 Reviewed implementations

Foundry 1.7.1, solc 0.8.30, Cancun, optimizer 200 runs and
`bytecode_hash = "none"` produce the following implementations. The CREATE2
deployer is `0x4e59b44847b379578588920cA78FbF26c0B4956C`; the salt is
`keccak256("slop.escrow.implementation")`. Addresses are the same on each chain.
Runtime SHA-256 includes the implementation address in the UUPS self-reference.

| Role | Address | Runtime SHA-256 | Bytes |
| --- | --- | --- | --- |
| Vault | `0x90C46e3E5be35B1048cD69403d1402Feed1240D8` | `155c7ea2fdeeaeccfd6daac64b6105e968c1927092f8761f34090a8b42e15bfc` | 22,752 |
| Factory | `0x9f27aec70559D8f4CA1A62398e673A25B1cE3e2f` | `976208154ce5e58f59d826e58273d917adc226109bf95ab4894b9cf144e4a1dd` | 6,879 |

The factory matches the earlier kits. The vault differs from the `dd1af34d`
kit (`0x6A79B897…`, `112ea257…`, 21,548 bytes), which is superseded. Reproduce addresses
from the reviewed source:

```sh
cd contracts/evm
forge build --sizes
DEPLOYER=0x4e59b44847b379578588920cA78FbF26c0B4956C
SALT=$(cast keccak "slop.escrow.implementation")
for CONTRACT in ProjectEscrow EscrowFactory; do
  HASH=$(cast keccak "$(cast concat-hex 0xff "$DEPLOYER" "$SALT" "$(cast keccak "$(forge inspect "$CONTRACT" bytecode)")")")
  echo "$CONTRACT 0x${HASH:26}"
done
```

The fork rehearsal deploys these exact creation bytes and compares decoded
`eth_getCode` SHA-256 with the address-patched compiled runtime. A raw
`forge inspect deployedBytecode` digest still has unfilled immutable values.

### 4.4 Before signing, on each chain

1. Verify the finalized factory proxy, both old implementations, roles and
   pending rotations against the current review in section 0. Do not treat a
   previous read or fork as current mainnet evidence.
2. List every vault from `VaultCreated` logs through the same block. Read from
   the factory deployment block: Base `53020390`, Ethereum `26261441`,
   Robinhood `96643004`. Split ranges to meet the provider's limit. Check
   each vault's implementation and retain its stored awards and counters.
3. Check Robinhood opcode support as in section 1.1.
4. Run the local fork rehearsal below. Retain its source SHA, fork block,
   runtime hashes, storage comparison and result. A provider error leaves the
   rehearsal incomplete; it is not an empty vault inventory.
5. Obtain current gas estimates and native balances. V2 deploys more code
   than the old kit. Old price and balance estimates do not qualify this kit.

### 4.5 Order and transactions

Use these values only after the exact build and current-state checks pass:

```sh
FACTORY=0xe51AbF8c6Dbb3Ca6E9AD09F2dc6EF141d7364aAb
AUTHORITY=0x2Ad20Afa352Ec70E43A6d0E7794cf305c9Cbe35D
NEW_VAULT=0x90C46e3E5be35B1048cD69403d1402Feed1240D8
NEW_FACTORY=0x9f27aec70559D8f4CA1A62398e673A25B1cE3e2f
```

1. Deploy the implementations. This changes no proxy. Any funded account may
   deploy them; only the upgrade authority may change the proxies.

   ```sh
   # From contracts/evm; simulation only, no --broadcast.
   forge script script/DeployUpgradeImplementations.s.sol:DeployUpgradeImplementations \
     --rpc-url "$RPC" --account slop-mainnet-deployer --sender "$AUTHORITY"
   ```

   The authorized operator adds `--broadcast` only for the approved network and
   after reviewing the simulation. The script sends salt plus creation bytes
   to the CREATE2 deployer and skips implementations already present.
   After finality, compare both runtimes with section 4.3. Verify their source
   on the explorer as in section 1.5.
2. Upgrade each existing vault with empty initialization data.
3. Upgrade the factory, then select the new vault logic. These two calls may
   be combined with `upgradeToAndCall(NEW_FACTORY, SELECT_VAULT)`.
4. Read the creation logs again and upgrade any old-logic vault created before
   the new template was selected. Creation is permissionless.

Build the unsigned calldata:

```sh
UPGRADE_VAULT=$(cast calldata 'upgradeToAndCall(address,bytes)' "$NEW_VAULT" 0x)
UPGRADE_FACTORY=$(cast calldata 'upgradeToAndCall(address,bytes)' "$NEW_FACTORY" 0x)
SELECT_VAULT=$(cast calldata 'setVaultImplementation(address)' "$NEW_VAULT")
ATOMIC_FACTORY=$(cast calldata 'upgradeToAndCall(address,bytes)' "$NEW_FACTORY" "$SELECT_VAULT")
```

All proxy changes have value zero and use the upgrade authority. Simulate
against the correct preceding state before signing. The rehearsal covers the
separate factory calls. The owner chooses the transaction order only within
these requirements; a new factory with an old vault template cannot create
an atomic monthly vault. Do not install the new review in D1 before its
implementation changes are final.

### 4.6 Fork rehearsal

```sh
cd contracts/evm && forge build && cd ../..
bun contracts/evm/integration/mainnet-upgrade-rehearsal.ts "$FORK_RPC" [LOGS_RPC] [PORT]
```

Every write goes to the loopback Anvil fork. The script generates local test
actors and impersonates the public authority there; it uses no live key.
`LOGS_RPC` is an optional read-only provider for the complete vault inventory.

The rehearsal checks recorded starting runtime pins and roles, authority-only
upgrades, initializer refusal, unchanged storage and awards, original
historic fees (already rounded up on Base V2), rounded-up new fees, atomic monthly creation and exact
pre-/post-upgrade receipt verification. It then reserves V2 funds on the
upgraded vault, keeps an old funded award unchanged, turns monthly
payment off, closes the admission window and completes both leaves and a
payment. The totals adapter must include the pending reserve and prove that
leaf creation does not debit free funds twice. Next it admits a canonical
two-leaf tree with a stored total that contradicts its authenticated sum.
The read-only finalized inspection must positively classify that exact fault,
and both genuine proofs must fail. Missing tree data never qualifies release.
The fixture confirms that a manual award waits, checks the
`MonthlyRelease` digest against an independent EIP-712 hash, refuses a
non-owner sender, another signing key and a replay, and releases the reserve
with the owner's call and the authority's signature. The released gross must
return to free balance, the period must stay committed, and a manual award
must then succeed.

The script advances time on its local fork only to exercise the monthly
window. Its blocks and receipts are local evidence. It does not qualify
mainnet finality, actual fees, provider availability or the first live payout.
Use the result for this exact contract source; earlier `dd1af34d`, `239d0235`, `e55a804a` and `2a4e80b3` results do
not qualify this revision.

Earlier primitive-only local rehearsal for this kit: Base fork block `53092393` (hash
`0xcf8d9ccde2e77b0fe78b8f0202269dcbde5c42b765f7b3510e3cea7cf68b2773`),
result "all checks passed". It upgraded one local vault, reserved and completed
a V2 month, released a faulty month and found no existing
mainnet vault in the factory inventory at that block. That arbitrary-root
fixture did not establish the release classifier. Repeat the corrected
canonical-tree rehearsal from the current recorded V2 start at a current block
before signing. Retain failed attempts, including starting-review refusals.

### 4.7 Choose `supersededAtBlock`

For each deployment, use the block of the **last** vault or factory proxy
upgrade that leaves its old review. A first-upgrade bound can reject valid
receipts from a proxy that had not yet upgraded. Template selection alone
changes no existing proxy. Keep transaction identities and block hashes.

### 4.8 Registry revision and executor

After finality, append a reviewed deployment revision through the existing
registry operation. Use the addresses and digests in section 4.3 as current
`evmUpgrade`; retain each previous review in `history` with its verified
`supersededAtBlock`. Never rewrite old history. A new deployment has no
invented prior history. Proxy digests stay unchanged. Set `sourceCommit` to
the merged commit that contains PR #1271 (`SOURCE_COMMIT`), and record the upgrade transaction
where the registry contract requires it.

Regenerate pinned `PAYMENT_DEPLOYMENTS` from D1 and deploy the reviewed
attester, public monthly authorization path, scanner and keeper-compatible
application release. Their V2 support and the new contract review must agree.
Do not enable V2 admission with old executors or scanners. Preserve signed
legacy authorizations, pending sends and payment journals across the release.
Keep the old fee-verification branch for already funded awards indefinitely.

```sh
bun run projects:sync
node workers/payment-executor/configure.mjs --stack production \
  --network <base-mainnet|ethereum|robinhood-mainnet> \
  --deployments <reviewed deployments JSON from the synced registry> --output <dir>
```

The separate keeper uses operator-selected gas budgets and its durable local
journal (`scripts/payment-keeper/README.md`). This upgrade does not select a
budget, install a signing key or authorize live execution. Until review and
configuration agree, signing and verification fail closed.

### 4.9 After the upgrade: read-only verification

Prove unchanged storage at the canonical finalized completion block of the
upgrade, including template selection and stragglers. Separately pin the current
finalized block and verify proxy implementations, runtime, template, roles,
pending rotations and the complete vault inventory. Later payments do not
rewrite the preservation snapshot: verify their canonical receipts, stored fees,
exact token movement and allowed accounting changes. Refuse every unexplained
storage change or unsupported later activity.

Run `verifyEvmDeployment` with the new review and history. Verify historic
receipts at their own blocks. Confirm V2 availability and that cached totals
include pending monthly funds. Record both block numbers and hashes on the
network release issue. Then complete section 3's separate first-payout and
reconciliation gates.

For the remaining live vaults on any network, `qualify upgrade plan
<target.json> <pool-funding.json> <plan.json>` in `apps/operations` writes the
unsigned steps, and `qualify upgrade verify <plan.json> <pool-funding.json>
<report.json>` checks every vault after the owner signs. Both only read. The
target file, the checks and the Solana order are in
[upgradeVerification.md](../../spec/operations/upgradeVerification.md).

### 4.10 Recovery

Do not use the earlier kit's generic rollback calls. The old implementation
cannot finish V2 monthly reserves and does not maintain the new source
sequence. Storage layout compatibility alone does not make rollback safe.
Keep every funded monthly and award obligation reserved, including walletless
awards. Opt-out stops new admission; it does not cancel an admitted reserve.

Use a separately reviewed forward repair if a defect prevents completion.
Preserve pending reserve data, stored award fees, source-use maps and signed
attempt journals. Rehearse recovery against the affected state before
signing. Append its implementation review and history as another revision.

## 5. Raised project pool fee upgrade (January 2027)

Operator decision, 14 December 2026: every project pool pays Slop 10% from
reward month 2027-01 (`spec/settlement/money.md`, "The project pool fee
follows the reward month"). The vault contracts compute the fee themselves,
so the rate changes only when the live vaults run the new logic. Until then
every vault charges 2%, and the off-chain readers refuse a January monthly
award charged 2% (they hold a monthly award to its period's rate), which
stalls that vault's January payouts. Upgrade every live ordinary vault, EVM
and Solana, before the first January monthly commitment: the January window
opens 72 hours after January ends, 00:00 UTC on 4 February 2027. Upgrading
before 1 January also makes January withdrawals and hand awards 10% from the
first day; the site accepts a 2027 withdrawal or hand award at either rate.

### 5.1 What changes

- Monthly awards (`commitMonthly`, `commitMonthlyLeaf`, `commit_monthly_award`)
  charge `ceil(gross / 10)` when the allocation's period is 202701 or later,
  else `ceil(gross / 50)` (`EscrowMath.poolFee`, `pool_fee`).
- An owner's hand award (`commitAward`, `commit`) and an ordinary vault's
  withdrawal (`withdrawUnused`, `withdraw`, `withdraw_native`) charge the rate
  of the UTC month of their block, so self-awarding is never cheaper than
  withdrawing (#907). Bounty and sponsored-bounty vaults keep their rates and
  a 2% withdrawal fee. Prize vaults are separate contracts and are untouched.
- `commitMonthly` counts an award already recorded for an entry's source as
  the same obligation when its fee is anywhere from `floor(gross / 50)` to
  `ceil(gross / 10)`.
- EVM: the public `payoutFee(uint128)` and `withdrawalFee(uint128)` getters are
  removed (no service calls them; the vault was at the 24,576-byte limit).
- Existing awards keep their stored fee. No storage field changes: the EVM
  layout only appends to the `7fdedd35` layout (slots 22 to 24 were added by
  the month-lock change); Solana accounts are unchanged. No initializer and no
  migration call.

### 5.2 Upgrade keys (read on chain 14 December 2026)

| Network | Key | Holder |
| --- | --- | --- |
| Base, Robinhood Chain, Ethereum | factory `0xe51A...4aAb` `upgradeAuthority()` = `0x2Ad20Afa352Ec70E43A6d0E7794cf305c9Cbe35D` | recorded as Shaw's (deployer and upgrade authority, section 4.2) |
| Solana | program `7E5ZRh5y6Xgg7k3kdS75CMiTE2efoq9PqNWR5fCVDavQ` upgrade authority `EmMRRFhjZmr2SN5RdhV98WPnUhgJxKMoE1itSwUsU8tr` | recorded as Shaw's |

### 5.3 EVM: what the upgrade authority signs

1. Anyone deploys the implementation on Base (8453), Robinhood Chain (4663)
   and Ethereum (1) with `script/DeployUpgradeImplementations.s.sol` from the
   merged source. CREATE2 makes the address the same everywhere; from the
   source of this change it is `0xa4e69ed6E0D174f2792dB7611EFEBDF70Dd1154c`
   (creation-code keccak `0xe411ff04...10d9da`). Recompute it from the merged
   commit before signing; any later contract change moves it.
2. The upgrade authority `0x2Ad2...e35D` sends, value zero, one transaction
   per live ordinary vault to the vault itself:
   `upgradeToAndCall(0xa4e69ed6E0D174f2792dB7611EFEBDF70Dd1154c, 0x)`, calldata
   `0x4f1ef286000000000000000000000000a4e69ed6e0d174f2792db7611efebdf70dd1154c00000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000000`.
   Live vaults on 14 December 2026: Base slopdotcash
   `0x6c1297c3b96a00347cb501f572cb5811c2a8ed36`, charter
   `0xe5a5f112da6e128c2cd304762449c58d12007b71`, toon-plugins (retired, still
   holding fees) `0x4f891b8c3d3fab9150fcdc94176b96863cd02899`; Robinhood Chain
   thenetwork `0xff77d3f1ca375b03fe12536c8d8111bb6a08805f` (now on an
   unrecorded implementation `0x69da8f8e...c321` with month locks), fly-ai
   `0x6fab5c484af57ab54dfe0d7ec628e05f2a813c89`, asi
   `0x333fe4657bcd7aa348f3452299606f091575c609`. Re-read the registry for
   vaults created after this date.
3. On each network the same key calls the factory
   `setVaultImplementation(0xa4e69ed6E0D174f2792dB7611EFEBDF70Dd1154c)`, so new
   vaults start on the new logic.
4. Read back at a finalized block: each vault's ERC-1967 slot names the new
   implementation, `currentPeriod()` answers, and a test withdrawal is not
   needed. Then record the upgrade: append the new implementation to each
   project's `evmUpgrade` review with the outgoing one in `history`
   (`supersededAtBlock` = that vault's upgrade block) by an admin revision,
   update `packages/platform/src/chain/reviewed.ts`, and copy the same
   `evmUpgrade` into the executor's `PAYMENT_DEPLOYMENTS` (section 4.7).

### 5.4 Solana: what the upgrade authority signs

1. Build the program in the pinned image from the merged commit (the
   `contracts` workflow artifact) and compare its SHA-256 with a local build.
2. Write it to a buffer (anyone pays), set the buffer authority to
   `EmMR...U8tr`, and if the artifact is longer than the 743,088-byte program
   data, extend the program first (`solana program extend`, anyone pays).
3. `EmMR...U8tr` signs `solana program upgrade <buffer>
   7E5ZRh5y6Xgg7k3kdS75CMiTE2efoq9PqNWR5fCVDavQ`. No account migration.
4. The same hour, replace `codeSha256` and `sourceCommit` of the
   `solana-mainnet` entry in `REVIEWED_SOLANA_PROGRAMS` and release: the
   attesters, keeper and owner setup verify the exact code and refuse it
   until the review names it.
