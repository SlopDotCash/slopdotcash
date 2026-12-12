# USD invoice ledger and funded-by attribution

Issue #4059 lets a funder pay an off-chain USD invoice and have an operator fund
the project vault on their behalf, linking the finalized on-chain deposit to the
real funder in the public "Funded by" receipts. This specification owns the
off-chain invoice ledger, the funding-gap window between USD receipt and vault
deposit, the mutual exclusion between vault funding and refunds, and the public
attribution projection. No transition here signs a blockchain transaction,
alters a contract, holds bank credentials or sends email: the operator funds the
vault externally and links the finalized deposit record.

## Story: Record off-chain USD invoices, funding gaps, vault links and refunds

> As an operator, I want to record a USD invoice, mark when off-chain payment
> arrives, link the finalized on-chain vault deposit within the funding window,
> or refund the payment if the vault is not funded, so the public "Funded by"
> list attributes the deposit to the real funder without double-spending.

### Each invoice moves strictly forward across Issued, PaidAwaitingFunding, VaultFunded, RefundRequested, Refunded or Voided

An operator issues an invoice with a unique positive identifier, target project,
programme, public funder name, positive USD amount in cents and a positive
funding-gap window (`gapLimit`). An unpaid `Issued` invoice may be voided
(`Voided`) or marked paid (`PaidAwaitingFunding`) with a secret off-chain
payment reference (`SecretPaymentRef`). While `PaidAwaitingFunding`, the funds
sit in the funding gap: they are not publicly attributed and are not counted as
vault balance. Within the gap window (`now <= paidAt + gapLimit`), the operator
may link a unique finalized vault deposit `(network, vault, txId, eventIndex,
project, amountCents)` whose target project and USD amount match the invoice
exactly to move the invoice to `VaultFunded`. One finalized deposit may be
linked to at most one invoice. At any point while `PaidAwaitingFunding` — and
exclusively after the gap window expires (`now > paidAt + gapLimit`) — the
operator may initiate a refund (`RefundRequested`), which freezes vault funding
permanently, and complete it (`Refunded`) with a secret off-chain refund
reference. `Voided`, `VaultFunded` and `Refunded` are terminal and never change.

```quint
type InvoiceSender = OperatorSender | PublicSender
type InvoiceStatus = Issued | Voided | PaidAwaitingFunding | VaultFunded | RefundRequested | Refunded
type SecretPaymentRef = str
type DepositLink = { network: str, vault: str, txId: str, eventIndex: int, project: str, amountCents: int }
type UsdInvoice = { id: int, project: str, programme: str, funderName: str, amountCents: int, gapLimit: int,
  status: InvoiceStatus, issuedAt: int, paidAt: int, resolvedAt: int,
  paymentRef: SecretPaymentRef, refundRef: SecretPaymentRef, deposit: DepositLink }
type InvoiceLedger = { now: int, invoices: List[UsdInvoice] }
type PublicAttribution = { invoiceId: int, project: str, programme: str, funderName: str, amountCents: int,
  deposit: DepositLink, fundedAt: int }

pure val noDeposit: DepositLink = { network: "", vault: "", txId: "", eventIndex: -1, project: "", amountCents: 0 }
pure val emptyRef: SecretPaymentRef = ""
pure val initial: InvoiceLedger = { now: 1, invoices: List() }

pure def validDeposit(d: DepositLink): bool =
  d.network != "" and d.vault != "" and d.txId != "" and d.eventIndex >= 0 and d.project != "" and d.amountCents > 0

pure def sameDeposit(a: DepositLink, b: DepositLink): bool =
  a.network == b.network and a.txId == b.txId and a.eventIndex == b.eventIndex

pure def depositMatchesInvoice(o: UsdInvoice, d: DepositLink): bool =
  d.project == o.project and d.amountCents == o.amountCents

pure def isTerminal(st: InvoiceStatus): bool =
  st == Voided or st == VaultFunded or st == Refunded

pure def withinFundingGap(invRec: UsdInvoice, now: int): bool =
  invRec.status == PaidAwaitingFunding and now <= invRec.paidAt + invRec.gapLimit

pure def isGapOverdue(invRec: UsdInvoice, now: int): bool =
  invRec.status == PaidAwaitingFunding and now > invRec.paidAt + invRec.gapLimit

pure def depositAlreadyLinked(l: InvoiceLedger, d: DepositLink): bool =
  l.invoices.some(o => o.status == VaultFunded and sameDeposit(o.deposit, d))

pure def canObserveClock(l: InvoiceLedger, now: int): bool = now > l.now
pure def observeClock(l: InvoiceLedger, now: int): InvoiceLedger = { ...l, now: now }

pure def canIssueInvoice(l: InvoiceLedger, id: int, project: str, programme: str, funderName: str,
  amountCents: int, gapLimit: int, by: InvoiceSender): bool =
  by == OperatorSender and id > 0 and project != "" and programme != "" and funderName != ""
    and amountCents > 0 and gapLimit > 0 and not(l.invoices.some(o => o.id == id))

pure def issueInvoice(l: InvoiceLedger, id: int, project: str, programme: str, funderName: str,
  amountCents: int, gapLimit: int, by: InvoiceSender): InvoiceLedger =
  { ...l, invoices: l.invoices.append({ id: id, project: project, programme: programme, funderName: funderName,
    amountCents: amountCents, gapLimit: gapLimit, status: Issued, issuedAt: l.now, paidAt: 0, resolvedAt: 0,
    paymentRef: emptyRef, refundRef: emptyRef, deposit: noDeposit }) }

pure def canVoidInvoice(l: InvoiceLedger, id: int, by: InvoiceSender): bool =
  by == OperatorSender and l.invoices.some(o => o.id == id and o.status == Issued)

pure def voidInvoice(l: InvoiceLedger, id: int, by: InvoiceSender): InvoiceLedger =
  { ...l, invoices: l.invoices.listMap(o =>
    if (o.id == id) { ...o, status: Voided, resolvedAt: l.now } else o) }

pure def canRecordPayment(l: InvoiceLedger, id: int, paymentRef: SecretPaymentRef, by: InvoiceSender): bool =
  by == OperatorSender and l.invoices.some(o => o.id == id and o.status == Issued)

pure def recordPayment(l: InvoiceLedger, id: int, paymentRef: SecretPaymentRef, by: InvoiceSender): InvoiceLedger =
  { ...l, invoices: l.invoices.listMap(o =>
    if (o.id == id) { ...o, status: PaidAwaitingFunding, paidAt: l.now, paymentRef: paymentRef } else o) }

pure def canRecordVaultFunding(l: InvoiceLedger, id: int, deposit: DepositLink, by: InvoiceSender): bool =
  by == OperatorSender and validDeposit(deposit) and not(depositAlreadyLinked(l, deposit))
    and l.invoices.some(o => o.id == id and withinFundingGap(o, l.now) and depositMatchesInvoice(o, deposit))

pure def recordVaultFunding(l: InvoiceLedger, id: int, deposit: DepositLink, by: InvoiceSender): InvoiceLedger =
  { ...l, invoices: l.invoices.listMap(o =>
    if (o.id == id) { ...o, status: VaultFunded, deposit: deposit, resolvedAt: l.now } else o) }

pure def canRequestRefund(l: InvoiceLedger, id: int, by: InvoiceSender): bool =
  by == OperatorSender and l.invoices.some(o => o.id == id and o.status == PaidAwaitingFunding)

pure def requestRefund(l: InvoiceLedger, id: int, by: InvoiceSender): InvoiceLedger =
  { ...l, invoices: l.invoices.listMap(o =>
    if (o.id == id) { ...o, status: RefundRequested } else o) }

pure def canCompleteRefund(l: InvoiceLedger, id: int, refundRef: SecretPaymentRef, by: InvoiceSender): bool =
  by == OperatorSender and l.invoices.some(o => o.id == id and o.status == RefundRequested)

pure def completeRefund(l: InvoiceLedger, id: int, refundRef: SecretPaymentRef, by: InvoiceSender): InvoiceLedger =
  { ...l, invoices: l.invoices.listMap(o =>
    if (o.id == id) { ...o, status: Refunded, resolvedAt: l.now, refundRef: refundRef } else o) }
```

## Story: Expose only vault-funded invoices in public "Funded by" receipts

> As a visitor, I want the public "Funded by" list to attribute each
> operator-funded vault deposit to the real funder only once the deposit is
> linked, and never expose internal wire references or unfunded invoices.

### Public attribution lists only VaultFunded invoices and omits all secret payment references

`publicAttributions` projects only `VaultFunded` invoices onto their public
attribution fields (`invoiceId`, `project`, `programme`, `funderName`,
`amountCents`, `deposit`, `fundedAt`). Unpaid, voided, gap-waiting, and refunded
invoices never appear. Off-chain payment and refund references are typed as
`SecretPaymentRef` and never flow into public attribution records.

```quint
pure def publicAttributions(l: InvoiceLedger): List[PublicAttribution] =
  l.invoices.select(o => o.status == VaultFunded).listMap(o =>
    { invoiceId: o.id, project: o.project, programme: o.programme, funderName: o.funderName,
      amountCents: o.amountCents, deposit: o.deposit, fundedAt: o.resolvedAt })

pure def lawOverdueGapCannotFund(invRec: UsdInvoice, now: int): bool =
  isGapOverdue(invRec, now) implies not(withinFundingGap(invRec, now))

pure def lawVaultFundingRequiresExactProjectAndAmount(invRec: UsdInvoice, deposit: DepositLink): bool =
  (invRec.status == VaultFunded and invRec.deposit == deposit and depositMatchesInvoice(invRec, invRec.deposit))
    implies (deposit.project == invRec.project and deposit.amountCents == invRec.amountCents)
```

### Invariants and reachability

Every invoice keeps a unique positive identifier, valid positive amount and gap
window, exact status-dependent timestamps and deposit fields, and unique deposit
links across all `VaultFunded` invoices. Terminal states (`Voided`,
`VaultFunded`, `Refunded`) are final forever, guaranteeing that a funded invoice
is never refunded and a refund-requested or refunded invoice is never linked to
a vault deposit.

```quint
pure def invoiceWellFormed(o: UsdInvoice, now: int): bool =
  o.id > 0 and o.project != "" and o.programme != "" and o.funderName != ""
    and o.amountCents > 0 and o.gapLimit > 0 and o.issuedAt > 0 and o.issuedAt <= now
    and (o.status == Issued implies o.paidAt == 0 and o.resolvedAt == 0 and o.deposit == noDeposit)
    and (o.status == Voided implies o.paidAt == 0 and o.resolvedAt >= o.issuedAt and o.resolvedAt <= now and o.deposit == noDeposit)
    and (o.status == PaidAwaitingFunding implies o.paidAt >= o.issuedAt and o.paidAt <= now and o.resolvedAt == 0 and o.deposit == noDeposit)
    and (o.status == VaultFunded implies o.paidAt >= o.issuedAt and o.resolvedAt >= o.paidAt
      and o.resolvedAt <= o.paidAt + o.gapLimit and o.resolvedAt <= now
      and validDeposit(o.deposit) and depositMatchesInvoice(o, o.deposit))
    and (o.status == RefundRequested implies o.paidAt >= o.issuedAt and o.paidAt <= now and o.resolvedAt == 0 and o.deposit == noDeposit)
    and (o.status == Refunded implies o.paidAt >= o.issuedAt and o.resolvedAt >= o.paidAt and o.resolvedAt <= now and o.deposit == noDeposit)

pure def alwaysInvoicesWellFormed(l: InvoiceLedger): bool =
  l.now > 0 and l.invoices.every(o =>
    invoiceWellFormed(o, l.now)
      and l.invoices.select(x => x.id == o.id).length() == 1
      and (o.status == VaultFunded implies
        l.invoices.select(x => x.status == VaultFunded and sameDeposit(x.deposit, o.deposit)).length() == 1))

pure def stepInvoicesMonotonicAndFinal(before: InvoiceLedger, after: InvoiceLedger): bool =
  after.now >= before.now and before.invoices.every(r => after.invoices.some(n =>
    n.id == r.id and n.project == r.project and n.programme == r.programme
      and n.funderName == r.funderName and n.amountCents == r.amountCents
      and n.gapLimit == r.gapLimit and n.issuedAt == r.issuedAt
      and (isTerminal(r.status) implies n == r)
      and (r.status == PaidAwaitingFunding implies
        (n.status == PaidAwaitingFunding or n.status == VaultFunded or n.status == RefundRequested)
          and n.paidAt == r.paidAt)
      and (r.status == RefundRequested implies
        (n.status == RefundRequested or n.status == Refunded) and n.paidAt == r.paidAt)))

pure def sometimesVaultFunded(l: InvoiceLedger): bool =
  publicAttributions(l).length() > 0

pure def sometimesGapOverdueAndRefunded(l: InvoiceLedger): bool =
  l.invoices.some(o => o.status == Refunded and o.resolvedAt > o.paidAt + o.gapLimit)

pure def sometimesVoided(l: InvoiceLedger): bool =
  l.invoices.some(o => o.status == Voided)
```

### Simulation samples

```quint
pure val byValues = Set(OperatorSender, PublicSender)
pure val nowValues = Set(2, 5, 10)
pure val idValues = Set(1, 2)
pure val projectValues = Set("eliza")
pure val programmeValues = Set("prize-pilot")
pure val funderNameValues = Set("Acme Foundation")
pure val amountCentsValues = Set(0, 100000)
pure val gapLimitValues = Set(3)
pure val paymentRefValues = Set("wire-001")
pure val refundRefValues = Set("refund-001")
pure val depositValues = Set(
  noDeposit,
  { network: "base-mainnet", vault: "0x1111", txId: "0xaaa", eventIndex: 0, project: "eliza", amountCents: 100000 },
  { network: "base-mainnet", vault: "0x1111", txId: "0xbbb", eventIndex: 1, project: "eliza", amountCents: 100000 },
  { network: "base-mainnet", vault: "0x1111", txId: "0xccc", eventIndex: 2, project: "eliza", amountCents: 50000 },
  { network: "base-mainnet", vault: "0x1111", txId: "0xddd", eventIndex: 3, project: "other", amountCents: 100000 }
)
pure val invRecValues = Set(
  { id: 1, project: "eliza", programme: "prize-pilot", funderName: "Acme Foundation", amountCents: 100000, gapLimit: 3,
    status: PaidAwaitingFunding, issuedAt: 1, paidAt: 2, resolvedAt: 0,
    paymentRef: "wire-001", refundRef: emptyRef, deposit: noDeposit }
)
pure val weight_issueInvoice = 6
pure val weight_recordPayment = 5
pure val weight_recordVaultFunding = 4
pure val weight_requestRefund = 4
pure val weight_completeRefund = 4
pure val weight_voidInvoice = 4
pure val eval_refuse_canIssueInvoice = { id: 1, project: "eliza", programme: "prize-pilot", funderName: "Acme Foundation",
  amountCents: 100000, gapLimit: 3, by: PublicSender }
pure val eval_witness_sometimesVaultFunded = (
  ("issueInvoice", 1, "eliza", "prize-pilot", "Acme Foundation", 100000, 3, OperatorSender),
  ("recordPayment", 1, "wire-001", OperatorSender),
  ("recordVaultFunding", 1, { network: "base-mainnet", vault: "0x1111", txId: "0xaaa", eventIndex: 0, project: "eliza", amountCents: 100000 }, OperatorSender)
)
pure val eval_witness_sometimesGapOverdueAndRefunded = (
  ("issueInvoice", 1, "eliza", "prize-pilot", "Acme Foundation", 100000, 3, OperatorSender),
  ("recordPayment", 1, "wire-001", OperatorSender),
  ("observeClock", 10, OperatorSender),
  ("requestRefund", 1, OperatorSender),
  ("completeRefund", 1, "refund-001", OperatorSender)
)
pure val eval_witness_sometimesVoided = (
  ("issueInvoice", 1, "eliza", "prize-pilot", "Acme Foundation", 100000, 3, OperatorSender),
  ("voidInvoice", 1, OperatorSender)
)
```
