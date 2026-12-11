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
is recorded when it names its deposit, network and contract, and is either
Slopbot's (model, provider, evidence digest and a confidence of at least 90
hundredths, no moderator) or a moderator's (a positive account ID and no bot
fields). The signed bytes are recorded before broadcast, one live send per
check, inside the [native ceilings](./submissionFeeSends.md) of the network.

```quint
import runtime as R from "./runtime"
import humanChecks as H from "../slopbot/humanChecks"
type DepositRecord = NotHeld | HeldOpen | HeldDisputed | HeldSettled
type RecordedDecision = { depositId: str, chainId: int, contract: str, uphold: bool, byBot: bool, model: str,
  provider: str, evidenceDigest: str, confidenceHundredths: int, moderator: int }
type ResolutionIntent = { chainId: int, contract: str, depositId: str, refund: bool }
type PublishedDeposits = { chainId: int, contract: str }
pure val botConfidenceHundredths = H::botConfidenceHundredths
pure def publishedOf(t: H::CheckTerms): PublishedDeposits = { chainId: t.chainId, contract: t.contract }
pure val productionDeposits: PublishedDeposits = publishedOf(H::baseMainnetTerms)
pure val stagingDeposits: PublishedDeposits = publishedOf(H::baseSepoliaTerms)
pure def decisionRecorded(d: RecordedDecision): bool = d.depositId != "" and d.chainId > 0 and d.contract != ""
  and (if (d.byBot) d.model != "" and d.provider != "" and d.evidenceDigest != ""
      and d.confidenceHundredths >= botConfidenceHundredths and d.confidenceHundredths <= 100 and d.moderator == 0
    else d.moderator > 0 and d.model == "" and d.provider == "" and d.evidenceDigest == "" and d.confidenceHundredths == 0)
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
pure val modeValues = Set(R::Off, R::DryRun, R::Live)
pure val keyValues = Set(true, false)
pure val recordValues = Set(NotHeld, HeldOpen, HeldDisputed, HeldSettled)
pure val publishedValues = Set({ chainId: 84532, contract: "0x00000000000000000000000000000000000000c1" },
  { chainId: 8453, contract: "" })
pure val intentValues = Set(
  { chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", depositId: "0x01", refund: true },
  { chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", depositId: "0x01", refund: false },
  { chainId: 84532, contract: "0x00000000000000000000000000000000000000c2", depositId: "0x01", refund: true },
  { chainId: 8453, contract: "0x00000000000000000000000000000000000000c1", depositId: "0x02", refund: true })
pure val decisionValues = Set(
  { depositId: "0x01", chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", uphold: true, byBot: true,
    model: "claude-sonnet-4-5", provider: "surplus", evidenceDigest: "e1", confidenceHundredths: 95, moderator: 0 },
  { depositId: "0x01", chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", uphold: false, byBot: false,
    model: "", provider: "", evidenceDigest: "", confidenceHundredths: 0, moderator: 18633264 },
  { depositId: "0x01", chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", uphold: true, byBot: true,
    model: "claude-sonnet-4-5", provider: "surplus", evidenceDigest: "e1", confidenceHundredths: 80, moderator: 0 },
  { depositId: "0x01", chainId: 84532, contract: "0x00000000000000000000000000000000000000c1", uphold: true, byBot: false,
    model: "", provider: "", evidenceDigest: "", confidenceHundredths: 0, moderator: 0 })
```
