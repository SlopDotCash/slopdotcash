lemma InvoicesWellFormedFilter(l: InvoiceLedger)
  ensures alwaysInvoicesWellFormed(l) == ((l.now > 0) && !((exists o :: o in l.invoices && !(((invoiceWellFormed(o, l.now) && (|ProofLib.Filter((x: UsdInvoice) => (x.id == o.id), l.invoices)| == 1)) && (!(o.status.VaultFunded?) || (|ProofLib.Filter((x: UsdInvoice) => (x.status.VaultFunded? && sameDeposit(x.deposit, o.deposit)), l.invoices)| == 1)))))))
{
}

lemma UniqueIdIndex(l: InvoiceLedger, id: int, u: int)
  requires inv(l)
  requires 0 <= u < |l.invoices| && l.invoices[u].id == id
  ensures forall i :: 0 <= i < |l.invoices| && l.invoices[i].id == id ==> i == u
{
  InvoicesWellFormedFilter(l);
  forall i | 0 <= i < |l.invoices| && l.invoices[i].id == id
    ensures i == u
  {
    if i != u {
      assert l.invoices[u] in l.invoices;
      ProofLib.FilterTwo((x: UsdInvoice) => (x.id == l.invoices[u].id), l.invoices, u, i);
    }
  }
}

lemma NonFundedUpdatePreservesFilters(before: InvoiceLedger, after: InvoiceLedger, u: int)
  requires inv(before)
  requires after.now == before.now
  requires |after.invoices| == |before.invoices|
  requires 0 <= u < |before.invoices|
  requires forall i :: 0 <= i < |before.invoices| && i != u ==> after.invoices[i] == before.invoices[i]
  requires after.invoices[u].id == before.invoices[u].id
  requires !before.invoices[u].status.VaultFunded? && !after.invoices[u].status.VaultFunded?
  requires invoiceWellFormed(after.invoices[u], after.now)
  ensures alwaysInvoicesWellFormed(after)
{
  InvoicesWellFormedFilter(before);
  InvoicesWellFormedFilter(after);
  forall o | o in after.invoices
    ensures invoiceWellFormed(o, after.now)
    ensures |ProofLib.Filter((x: UsdInvoice) => (x.id == o.id), after.invoices)| == 1
    ensures !(o.status.VaultFunded?) || (|ProofLib.Filter((x: UsdInvoice) => (x.status.VaultFunded? && sameDeposit(x.deposit, o.deposit)), after.invoices)| == 1)
  {
    var i :| 0 <= i < |after.invoices| && after.invoices[i] == o;
    assert before.invoices[i] in before.invoices;
    assert after.invoices[i].id == before.invoices[i].id;
    ProofLib.FilterLengthPointwise((x: UsdInvoice) => (x.id == o.id), (x: UsdInvoice) => (x.id == before.invoices[i].id), after.invoices, before.invoices);
    if o.status.VaultFunded? {
      assert i != u;
      assert o == before.invoices[i];
      ProofLib.FilterLengthPointwise(
        (x: UsdInvoice) => (x.status.VaultFunded? && sameDeposit(x.deposit, o.deposit)),
        (x: UsdInvoice) => (x.status.VaultFunded? && sameDeposit(x.deposit, before.invoices[i].deposit)),
        after.invoices,
        before.invoices
      );
    }
  }
}

lemma issueInvoice_ensures(l: InvoiceLedger, id: int, project: string, programme: string, funderName: string, amountCents: int, gapLimit: int, by_: InvoiceSender)
  ensures (inv(l) ==> canIssueInvoice(l, id, project, programme, funderName, amountCents, gapLimit, by_) ==> alwaysInvoicesWellFormed(issueInvoice(l, id, project, programme, funderName, amountCents, gapLimit, by_)))
  ensures (inv(l) ==> canIssueInvoice(l, id, project, programme, funderName, amountCents, gapLimit, by_) ==> stepInvoicesMonotonicAndFinal(l, issueInvoice(l, id, project, programme, funderName, amountCents, gapLimit, by_)))
{
  if inv(l) && canIssueInvoice(l, id, project, programme, funderName, amountCents, gapLimit, by_) {
    var after := issueInvoice(l, id, project, programme, funderName, amountCents, gapLimit, by_);
    var added := UsdInvoice(id, project, programme, funderName, amountCents, gapLimit, InvoiceStatus.Issued, l.now, 0, 0, emptyRef, emptyRef, noDeposit);
    InvoicesWellFormedFilter(l);
    InvoicesWellFormedFilter(after);
    forall o | o in after.invoices
      ensures |ProofLib.Filter((x: UsdInvoice) => (x.id == o.id), after.invoices)| == 1
      ensures !(o.status.VaultFunded?) || (|ProofLib.Filter((x: UsdInvoice) => (x.status.VaultFunded? && sameDeposit(x.deposit, o.deposit)), after.invoices)| == 1)
    {
      var idPred := (x: UsdInvoice) => (x.id == o.id);
      ProofLib.FilterAppend(idPred, l.invoices, added);
      if o == added {
        ProofLib.FilterNone(idPred, l.invoices);
      } else {
        assert o in l.invoices;
        assert o.id != added.id;
        if o.status.VaultFunded? {
          var depPred := (x: UsdInvoice) => (x.status.VaultFunded? && sameDeposit(x.deposit, o.deposit));
          ProofLib.FilterAppend(depPred, l.invoices, added);
        }
      }
    }
  }
}

lemma voidInvoice_ensures(l: InvoiceLedger, id: int, by_: InvoiceSender)
  ensures (inv(l) ==> canVoidInvoice(l, id, by_) ==> alwaysInvoicesWellFormed(voidInvoice(l, id, by_)))
  ensures (inv(l) ==> canVoidInvoice(l, id, by_) ==> stepInvoicesMonotonicAndFinal(l, voidInvoice(l, id, by_)))
{
  if inv(l) && canVoidInvoice(l, id, by_) {
    var after := voidInvoice(l, id, by_);
    var u :| 0 <= u < |l.invoices| && l.invoices[u].id == id && l.invoices[u].status.Issued?;
    UniqueIdIndex(l, id, u);
    assert l.invoices[u] in l.invoices;
    NonFundedUpdatePreservesFilters(l, after, u);
    forall r | r in l.invoices
      ensures exists n :: n in after.invoices && n.id == r.id && n.project == r.project && n.programme == r.programme && n.funderName == r.funderName && n.amountCents == r.amountCents && n.gapLimit == r.gapLimit && n.issuedAt == r.issuedAt && (!(isTerminal(r.status)) || (n == r)) && (!(r.status.PaidAwaitingFunding?) || (((n.status.PaidAwaitingFunding? || n.status.VaultFunded?) || n.status.RefundRequested?) && (n.paidAt == r.paidAt))) && (!(r.status.RefundRequested?) || ((n.status.RefundRequested? || n.status.Refunded?) && (n.paidAt == r.paidAt)))
    {
      var i :| 0 <= i < |l.invoices| && l.invoices[i] == r;
      assert after.invoices[i] in after.invoices;
    }
  }
}

lemma recordPayment_ensures(l: InvoiceLedger, id: int, paymentRef: string, by_: InvoiceSender)
  ensures (inv(l) ==> canRecordPayment(l, id, paymentRef, by_) ==> alwaysInvoicesWellFormed(recordPayment(l, id, paymentRef, by_)))
  ensures (inv(l) ==> canRecordPayment(l, id, paymentRef, by_) ==> stepInvoicesMonotonicAndFinal(l, recordPayment(l, id, paymentRef, by_)))
{
  if inv(l) && canRecordPayment(l, id, paymentRef, by_) {
    var after := recordPayment(l, id, paymentRef, by_);
    var u :| 0 <= u < |l.invoices| && l.invoices[u].id == id && l.invoices[u].status.Issued?;
    UniqueIdIndex(l, id, u);
    assert l.invoices[u] in l.invoices;
    NonFundedUpdatePreservesFilters(l, after, u);
    forall r | r in l.invoices
      ensures exists n :: n in after.invoices && n.id == r.id && n.project == r.project && n.programme == r.programme && n.funderName == r.funderName && n.amountCents == r.amountCents && n.gapLimit == r.gapLimit && n.issuedAt == r.issuedAt && (!(isTerminal(r.status)) || (n == r)) && (!(r.status.PaidAwaitingFunding?) || (((n.status.PaidAwaitingFunding? || n.status.VaultFunded?) || n.status.RefundRequested?) && (n.paidAt == r.paidAt))) && (!(r.status.RefundRequested?) || ((n.status.RefundRequested? || n.status.Refunded?) && (n.paidAt == r.paidAt)))
    {
      var i :| 0 <= i < |l.invoices| && l.invoices[i] == r;
      assert after.invoices[i] in after.invoices;
    }
  }
}

lemma requestRefund_ensures(l: InvoiceLedger, id: int, by_: InvoiceSender)
  ensures (inv(l) ==> canRequestRefund(l, id, by_) ==> alwaysInvoicesWellFormed(requestRefund(l, id, by_)))
  ensures (inv(l) ==> canRequestRefund(l, id, by_) ==> stepInvoicesMonotonicAndFinal(l, requestRefund(l, id, by_)))
{
  if inv(l) && canRequestRefund(l, id, by_) {
    var after := requestRefund(l, id, by_);
    var u :| 0 <= u < |l.invoices| && l.invoices[u].id == id && l.invoices[u].status.PaidAwaitingFunding?;
    UniqueIdIndex(l, id, u);
    assert l.invoices[u] in l.invoices;
    NonFundedUpdatePreservesFilters(l, after, u);
    forall r | r in l.invoices
      ensures exists n :: n in after.invoices && n.id == r.id && n.project == r.project && n.programme == r.programme && n.funderName == r.funderName && n.amountCents == r.amountCents && n.gapLimit == r.gapLimit && n.issuedAt == r.issuedAt && (!(isTerminal(r.status)) || (n == r)) && (!(r.status.PaidAwaitingFunding?) || (((n.status.PaidAwaitingFunding? || n.status.VaultFunded?) || n.status.RefundRequested?) && (n.paidAt == r.paidAt))) && (!(r.status.RefundRequested?) || ((n.status.RefundRequested? || n.status.Refunded?) && (n.paidAt == r.paidAt)))
    {
      var i :| 0 <= i < |l.invoices| && l.invoices[i] == r;
      assert after.invoices[i] in after.invoices;
    }
  }
}

lemma completeRefund_ensures(l: InvoiceLedger, id: int, refundRef: string, by_: InvoiceSender)
  ensures (inv(l) ==> canCompleteRefund(l, id, refundRef, by_) ==> alwaysInvoicesWellFormed(completeRefund(l, id, refundRef, by_)))
  ensures (inv(l) ==> canCompleteRefund(l, id, refundRef, by_) ==> stepInvoicesMonotonicAndFinal(l, completeRefund(l, id, refundRef, by_)))
{
  if inv(l) && canCompleteRefund(l, id, refundRef, by_) {
    var after := completeRefund(l, id, refundRef, by_);
    var u :| 0 <= u < |l.invoices| && l.invoices[u].id == id && l.invoices[u].status.RefundRequested?;
    UniqueIdIndex(l, id, u);
    assert l.invoices[u] in l.invoices;
    NonFundedUpdatePreservesFilters(l, after, u);
    forall r | r in l.invoices
      ensures exists n :: n in after.invoices && n.id == r.id && n.project == r.project && n.programme == r.programme && n.funderName == r.funderName && n.amountCents == r.amountCents && n.gapLimit == r.gapLimit && n.issuedAt == r.issuedAt && (!(isTerminal(r.status)) || (n == r)) && (!(r.status.PaidAwaitingFunding?) || (((n.status.PaidAwaitingFunding? || n.status.VaultFunded?) || n.status.RefundRequested?) && (n.paidAt == r.paidAt))) && (!(r.status.RefundRequested?) || ((n.status.RefundRequested? || n.status.Refunded?) && (n.paidAt == r.paidAt)))
    {
      var i :| 0 <= i < |l.invoices| && l.invoices[i] == r;
      assert after.invoices[i] in after.invoices;
    }
  }
}

lemma recordVaultFunding_ensures(l: InvoiceLedger, id: int, deposit: DepositLink, by_: InvoiceSender)
  ensures (inv(l) ==> canRecordVaultFunding(l, id, deposit, by_) ==> alwaysInvoicesWellFormed(recordVaultFunding(l, id, deposit, by_)))
  ensures (inv(l) ==> canRecordVaultFunding(l, id, deposit, by_) ==> stepInvoicesMonotonicAndFinal(l, recordVaultFunding(l, id, deposit, by_)))
{
  if inv(l) && canRecordVaultFunding(l, id, deposit, by_) {
    var after := recordVaultFunding(l, id, deposit, by_);
    InvoicesWellFormedFilter(l);
    InvoicesWellFormedFilter(after);
    var u :| 0 <= u < |l.invoices| && l.invoices[u].id == id && withinFundingGap(l.invoices[u], l.now) && depositMatchesInvoice(l.invoices[u], deposit);
    UniqueIdIndex(l, id, u);
    assert l.invoices[u] in l.invoices;
    forall r | r in l.invoices
      ensures exists n :: n in after.invoices && n.id == r.id && n.project == r.project && n.programme == r.programme && n.funderName == r.funderName && n.amountCents == r.amountCents && n.gapLimit == r.gapLimit && n.issuedAt == r.issuedAt && (!(isTerminal(r.status)) || (n == r)) && (!(r.status.PaidAwaitingFunding?) || (((n.status.PaidAwaitingFunding? || n.status.VaultFunded?) || n.status.RefundRequested?) && (n.paidAt == r.paidAt))) && (!(r.status.RefundRequested?) || ((n.status.RefundRequested? || n.status.Refunded?) && (n.paidAt == r.paidAt)))
    {
      var i :| 0 <= i < |l.invoices| && l.invoices[i] == r;
      assert after.invoices[i] in after.invoices;
    }
    forall o | o in after.invoices
      ensures invoiceWellFormed(o, after.now)
      ensures |ProofLib.Filter((x: UsdInvoice) => (x.id == o.id), after.invoices)| == 1
      ensures !(o.status.VaultFunded?) || (|ProofLib.Filter((x: UsdInvoice) => (x.status.VaultFunded? && sameDeposit(x.deposit, o.deposit)), after.invoices)| == 1)
    {
      var i :| 0 <= i < |after.invoices| && after.invoices[i] == o;
      assert l.invoices[i] in l.invoices;
      assert after.invoices[i].id == l.invoices[i].id;
      ProofLib.FilterLengthPointwise((x: UsdInvoice) => (x.id == o.id), (x: UsdInvoice) => (x.id == l.invoices[i].id), after.invoices, l.invoices);
      if o.status.VaultFunded? {
        var depPred := (x: UsdInvoice) => (x.status.VaultFunded? && sameDeposit(x.deposit, o.deposit));
        if i == u {
          forall j | 0 <= j < |after.invoices| && j != u
            ensures !depPred(after.invoices[j])
          {
            assert after.invoices[j] == l.invoices[j];
            assert l.invoices[j] in l.invoices;
          }
          ProofLib.FilterOne(depPred, after.invoices, u);
        } else {
          assert o == l.invoices[i];
          assert !sameDeposit(deposit, o.deposit);
          ProofLib.FilterLengthPointwise(
            depPred,
            (x: UsdInvoice) => (x.status.VaultFunded? && sameDeposit(x.deposit, l.invoices[i].deposit)),
            after.invoices,
            l.invoices
          );
        }
      }
    }
  }
}
