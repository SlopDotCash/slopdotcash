# Slopbot finding categories and the published penalty table

PRD sections 5 and 7 publish one table of finding actions and Point debits.
Source `workers/slopbot/contracts.ts` (`CATEGORIES`, `UNIVERSAL_CATEGORIES`,
`NEVER_CLOSE`, `SECURITY_CATEGORIES`), `workers/slopbot/penalties.ts`
(`PENALTY_TABLE`, `slopbot-penalties-v1`) and `workers/verified-policy.ts`
(`penaltyDebit`) define the vocabulary that the model verdict schema
returns. The closure decision, the penalty journal, appeals and disputes
import this one library so the category, its permitted action and its debit
cannot disagree between areas.

## Story: One category vocabulary governs action, debit and escalation

### The verdict schema has ten categories and the PRD table names their actions

The PRD row "Clear violation of a quoted project rule" is the verdict
categories `busywork` and `gaming`; a quoted rule must be found verbatim in
the reviewed policy before either can act. `empty` closes without a debit,
like `duplicate`. `none` is the no-findings outcome. `out_of_scope` keeps its
published default of label only and zero debit. The owner requested a narrow
exception on 23 December 2026 for verified automated submissions. It can be
qualified for closure only under the separate [repository opt-in and
participation gates](./closure.md). This change grants no activation. Since table
`slopbot-penalties-v2` (development `bf73d46fa`, #3063) `missing_evidence`
may close, but only on the service's deterministic evidence finding
([closure](./closure.md)); a model's `missing_evidence` verdict stays a
label. Only
`scam` is a confirmed-malicious result that adds the moderator label, the
moderator account-review notice and mandatory appeal escalation. The four
universal categories (`spam`, `scam`, `empty`, `duplicate`) need no
repository guidance; every other finding needs a verbatim quoted rule.
Security-only review acts on `scam` alone.

```quint
type Category = NoFinding | Spam | Scam | EmptyItem | Duplicate | OutOfScope | Busywork |
  MissingEvidence | Gaming | LowQuality
type PermittedAction = NoAction | LabelOnly | CloseAllowed
pure def permittedAction(category: Category): PermittedAction =
  if (category == NoFinding) NoAction
  else if (category == OutOfScope) LabelOnly
  else CloseAllowed
pure def canQualifyForClose(category: Category): bool =
  permittedAction(category) == CloseAllowed or category == OutOfScope
pure def neverCloses(category: Category): bool = not(canQualifyForClose(category))
pure def universal(category: Category): bool =
  category == Spam or category == Scam or category == EmptyItem or category == Duplicate
pure def requiresQuotedRule(category: Category): bool = category != NoFinding and not(universal(category))
pure def requiresObjectiveVerifier(category: Category): bool = category == LowQuality
pure def confirmedMalicious(category: Category): bool = category == Scam
pure def securityCategory(category: Category): bool = category == Scam
pure def lawNoFindingTakesNoAction(category: Category): bool =
  category == NoFinding implies permittedAction(category) == NoAction
pure def lawLabelOnlyCategoriesNeverClose(category: Category): bool =
  (category == OutOfScope or category == NoFinding) implies permittedAction(category) != CloseAllowed
pure def lawScopeIsTheOnlyOptInException(category: Category): bool =
  (canQualifyForClose(category) and permittedAction(category) != CloseAllowed) iff category == OutOfScope
pure def lawOnlyScamIsMalicious(category: Category): bool = confirmedMalicious(category) iff category == Scam
pure def lawSecurityActsOnlyOnScam(category: Category): bool = securityCategory(category) implies category == Scam
```

### Debits are whole Points fixed by the table version in force when the debit is recorded

The table in force is `slopbot-penalties-v2` (`PENALTY_TABLE_VERSION` in
`penalties.ts`, `penaltyDebit` in `verified-policy.ts`): spam 30, scam or
malicious 240, quoted-rule violation 10, missing evidence 10, and 0 for every
other category. Version 1 (`slopbot-penalties-v1`) had the same debits but
none for missing evidence. Source units are thirds (3, 24, 1); one third is
ten Points. A debit row records its table version, so a later table applies
prospectively and never re-prices an existing row: a version-1 row keeps its
version-1 debit. Versions 1 and 2 exist; an unknown version has no debit and
the recording guard refuses it. A missing-evidence debit needs no moderator
review.

```quint
pure val currentTableVersion = 2
pure def knownTableVersion(version: int): bool = version == 1 or version == 2
pure def debitFor(version: int, category: Category): int =
  if (not(knownTableVersion(version))) 0
  else if (category == Spam) 30
  else if (category == Scam) 240
  else if (category == Busywork or category == Gaming or (category == MissingEvidence and version >= 2)) 10
  else 0
pure def lawMissingEvidenceDebitOnlyFromV2(version: int): bool =
  debitFor(version, MissingEvidence) > 0 iff version == 2
pure def moderatorReview(category: Category): bool = confirmedMalicious(category)
pure val escalationDebit = 240
pure def lawPublishedDebits(category: Category): bool = {
  val d = debitFor(currentTableVersion, category)
  d == 0 or d == 10 or d == 30 or d == 240
}
pure def lawLabelOnlyHasNoDebit(version: int, category: Category): bool =
  permittedAction(category) != CloseAllowed implies debitFor(version, category) == 0
pure def lawUnknownVersionHasNoDebit(version: int, category: Category): bool =
  not(knownTableVersion(version)) implies debitFor(version, category) == 0
pure def lawScamDebitEscalates(category: Category): bool =
  debitFor(currentTableVersion, category) >= escalationDebit iff category == Scam
```

### Confidence uses hundredths and closure requires at least ninety

Source `CLOSE_CONFIDENCE = 0.9`. Model confidences are carried as integer
hundredths from 0 to 100. The same threshold escalates an appeal or dispute
whose draft is below it.

```quint
pure val closeConfidence = 90
pure def validConfidence(confidenceHundredths: int): bool =
  confidenceHundredths >= 0 and confidenceHundredths <= 100
pure def confident(confidenceHundredths: int): bool =
  validConfidence(confidenceHundredths) and confidenceHundredths >= closeConfidence
pure def lawConfidenceBound(confidenceHundredths: int): bool =
  confident(confidenceHundredths) implies confidenceHundredths >= 90 and confidenceHundredths <= 100
```
