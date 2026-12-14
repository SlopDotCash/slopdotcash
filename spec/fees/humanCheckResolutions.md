# Human check dispute resolutions

PRD section 5, "Paid human checks", and section 11 (owner decision, 11
December 2026): one narrowly scoped dispute-resolver key
(`HUMAN_CHECK_RESOLVER_KEY`) resolves a disputed `HumanCheckDeposits`
deposit to one of two fixed outcomes, a whole refund to the requester or the
fixed split to the assigned checker and the immutable fee wallet. The
published contract of each tier is the one the human-check terms name. It signs
only after a decision is recorded, either Slopbot's obvious-case decision with
its model, provider, evidence digest and confidence, or a moderator's
decision ([human checks](../slopbot/humanChecks.md), [signer
boundaries](../settlement/signer.md)). The key is held by the
submission-fee Worker, never by the Slopbot Worker that reads the chain and
calls the models.

## Story: Sign only the recorded outcome of a disputed deposit

> As Slop, I want the dispute resolver to move a disputed check fee only the
> way its recorded decision says, once, and never anything else.

### The resolver signs resolve only for a recorded decision on a deposit the contract still holds as disputed

`HUMAN_CHECKS_MODE` decides the resolver as it decides the rest of the paid
checks: `off` reads nothing, `dry_run` reads and records nothing it would
sign, and only `live` with a published contract and the key loaded signs. A
run reads the contract's own record of the deposit first and signs only
while it is `Disputed`. The key signs only `resolve(id, refund)` to the
published contract on its chain id, where `id` is the decided deposit and
`refund` is the decision's outcome (an upheld dispute refunds). A decision
is recorded when it names its deposit, network and contract, and is
Slopbot's by rule (an upheld chain-only or mismatched delivery with its
on-chain digest as evidence, no model and no moderator), Slopbot's from two
agreeing model readings (model, provider, evidence digest and a confidence of
at least 90 hundredths, no moderator) or a moderator's (a positive account ID
and no bot fields). The signed bytes are recorded before broadcast, one send
per check, inside the [native ceilings](./submissionFeeSends.md) of the
network. Each check is settled on its own: a refused preflight, a malformed
contract answer or a receipt naming other parties records a refusal for that
check and the run goes on to the next. A send whose finalized receipt failed,
or whose nonce another transaction used, is never signed again automatically;
the check waits for a person, who may rotate the resolver on the contract. A run reconciles the least recently checked signed sends first and records each check, so signed sends that cannot settle yet never keep later signed sends from being reconciled.

```quint
import runtime as R from "./runtime"
import humanChecks as H from "../slopbot/humanChecks"
import distributionFilings as DF from "./distributionFilings"
type DepositRecord = NotHeld | HeldOpen | HeldDisputed | HeldSettled
type RecordedDecision = { depositId: str, chainId: int, contract: str, uphold: bool, byBot: bool, byRule: bool,
  model: str, provider: str, evidenceDigest: str, confidenceHundredths: int, moderator: int }
type ResolutionIntent = { chainId: int, contract: str, depositId: str, refund: bool }
type PublishedDeposits = { chainId: int, contract: str, resolver: str, feeWallet: str, attester: str }
pure val botConfidenceHundredths = H::botConfidenceHundredths
pure def publishedOf(t: H::CheckTerms, attester: str): PublishedDeposits =
  { chainId: t.chainId, contract: t.contract, resolver: t.resolver, feeWallet: t.feeWallet, attester: attester }
pure val productionDeposits: PublishedDeposits = publishedOf(H::baseMainnetTerms, DF::mainnetAttester)
pure val stagingDeposits: PublishedDeposits = publishedOf(H::baseSepoliaTerms, "")
type SendHistory = NoSend | SendOpen | SendFinalized | SendFailed
pure def decisionRecorded(d: RecordedDecision): bool = d.depositId != "" and d.chainId > 0 and d.contract != ""
  and (if (d.byRule) d.byBot and d.uphold and d.model == "" and d.provider == "" and d.evidenceDigest != ""
      and d.moderator == 0
    else if (d.byBot) d.model != "" and d.provider != "" and d.evidenceDigest != ""
      and d.confidenceHundredths >= botConfidenceHundredths and d.confidenceHundredths <= 100 and d.moderator == 0
    else d.moderator > 0 and d.model == "" and d.provider == "" and d.evidenceDigest == "" and d.confidenceHundredths == 0)
pure def mayAttempt(history: SendHistory): bool = history == NoSend
pure def lawFailedSendIsNeverResignedAutomatically(history: SendHistory): bool =
  (history == SendFailed or history == SendOpen or history == SendFinalized) implies not(mayAttempt(history))
pure def resolverSigns(mode: R::Mode, published: PublishedDeposits, key: bool): bool =
  mode == R::Live and published.contract != "" and published.chainId > 0 and key
pure def resolutionMaySign(intent: ResolutionIntent, decision: RecordedDecision, published: PublishedDeposits,
  record: DepositRecord): bool =
  published.contract != "" and intent.chainId == published.chainId and intent.contract == published.contract
    and decisionRecorded(decision) and decision.depositId == intent.depositId and decision.chainId == intent.chainId
    and decision.contract == intent.contract and intent.refund == decision.uphold and record == HeldDisputed
pure def lawSignsOnlyTheRecordedOutcome(intent: ResolutionIntent, decision: RecordedDecision,
  published: PublishedDeposits, record: DepositRecord): bool =
  resolutionMaySign(intent, decision, published, record) implies
    (intent.refund == decision.uphold and record == HeldDisputed and intent.contract == published.contract
      and intent.depositId == decision.depositId)
pure def lawNoUndecidedOrUndisputedResolution(intent: ResolutionIntent, decision: RecordedDecision,
  published: PublishedDeposits, record: DepositRecord): bool =
  (not(decisionRecorded(decision)) or record != HeldDisputed) implies not(resolutionMaySign(intent, decision, published, record))
pure def lawOnlyLiveWithTheKeySigns(mode: R::Mode, published: PublishedDeposits, key: bool): bool =
  resolverSigns(mode, published, key) implies (mode == R::Live and key and published.contract != "")
pure val historyValues = Set(NoSend, SendOpen, SendFinalized, SendFailed)
pure val modeValues = Set(R::Off, R::DryRun, R::Live)
pure val keyValues = Set(true, false)
pure val recordValues = Set(NotHeld, HeldOpen, HeldDisputed, HeldSettled)
pure val publishedValues = Set({ chainId: 84532, contract: "0x00000000000000000000000000000000000000c1",
  resolver: "0xr", feeWallet: "0xf", attester: "0xa" }, { chainId: 8453, contract: "", resolver: "", feeWallet: "", attester: "" })
pure val intentValues = Set(
  { chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", depositId: "0x01", refund: true },
  { chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", depositId: "0x01", refund: false },
  { chainId: 84532, contract: "0x00000000000000000000000000000000000000c2", depositId: "0x01", refund: true },
  { chainId: 8453, contract: "0x00000000000000000000000000000000000000c1", depositId: "0x02", refund: true })
pure val decisionValues = Set(
  { depositId: "0x01", chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", uphold: true, byBot: true, byRule: false,
    model: "claude-sonnet-4-5", provider: "surplus", evidenceDigest: "e1", confidenceHundredths: 95, moderator: 0 },
  { depositId: "0x01", chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", uphold: false, byBot: false, byRule: false,
    model: "", provider: "", evidenceDigest: "", confidenceHundredths: 0, moderator: 18633264 },
  { depositId: "0x01", chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", uphold: true, byBot: true, byRule: false,
    model: "claude-sonnet-4-5", provider: "surplus", evidenceDigest: "e1", confidenceHundredths: 80, moderator: 0 },
  { depositId: "0x01", chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", uphold: true, byBot: false, byRule: false,
    model: "", provider: "", evidenceDigest: "", confidenceHundredths: 0, moderator: 0 },
  { depositId: "0x01", chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", uphold: true, byBot: true,
    byRule: true, model: "", provider: "", evidenceDigest: "0xchain", confidenceHundredths: 100, moderator: 0 })
```

### The resolver key is the published resolver and apart from every other key the Worker or the fee wallets hold

Before it signs, the Worker derives the key's address and refuses unless it
equals the resolver the published terms name, and differs from the
submission-fee resolver key's address in the same Worker, from both the
published fee wallet and the shared Base fee wallet, from the identity
attester, from the [distribution root poster](./distributionFilings.md) and
from the referral root poster, compared in lowercase. The attester is always
in use: production takes the reviewed escrow factories' identity authority,
a local environment's terms name it, and staging, whose Base Sepolia
attester's address is not recorded, refuses to sign until it is. The
distribution poster comes from the recorded distributor binding and the
referral poster from the referral program's recorded poster address; a
Worker given neither has that key not in use, and the distributor binding
itself refuses a poster equal to the published resolver, so the pair is
checked wherever the binding is recorded. A release in `live` checks only
that the contract's resolver is not the submission-fee resolver (see the
[release](../operations/release.md)); the other separations are the
Worker's and the binding's.

```quint
type KeyAddresses = { resolver: str, published: str, submissionResolver: str, feeWallet: str, sharedFeeWallet: str,
  attester: str, distributionPoster: str, referralPoster: str }
pure def keyApart(k: KeyAddresses): bool =
  k.resolver != "" and k.resolver == k.published and k.resolver != k.submissionResolver
    and k.resolver != k.feeWallet and k.resolver != k.sharedFeeWallet
    and k.attester != "" and k.resolver != k.attester and k.resolver != k.distributionPoster
    and k.resolver != k.referralPoster
pure def lawResolverKeyNeverDoublesAsAnotherKey(k: KeyAddresses): bool =
  keyApart(k) implies (k.resolver != k.submissionResolver and k.resolver != k.feeWallet
    and k.resolver != k.sharedFeeWallet and k.resolver == k.published and k.resolver != k.attester
    and k.resolver != k.distributionPoster and k.resolver != k.referralPoster)
pure val keyedSample: KeyAddresses = { resolver: "0xr", published: "0xr", submissionResolver: "0xs", feeWallet: "0xf",
  sharedFeeWallet: "0xg", attester: "0xa", distributionPoster: "0xd", referralPoster: "0xp" }
pure val kValues = Set(
  keyedSample,
  { ...keyedSample, resolver: "0xs", published: "0xs" },
  { ...keyedSample, published: "0xp" },
  { ...keyedSample, resolver: "0xg", published: "0xg" },
  { ...keyedSample, resolver: "0xf", published: "0xf" },
  { ...keyedSample, resolver: "0xa", published: "0xa" },
  { ...keyedSample, resolver: "0xd", published: "0xd" },
  { ...keyedSample, resolver: "0xp", published: "0xp", referralPoster: "0xp" },
  { ...keyedSample, attester: "" },
  { ...keyedSample, distributionPoster: "", referralPoster: "" })
```
