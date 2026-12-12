lemma LedgerWellFormedFilter(s: IdentityHoldLedger)
  ensures alwaysLedgerWellFormed(s) == (((((((((s.now > 0) && (s.thresholds.ordinaryMonthly >= 0)) && (s.thresholds.prizeProgramme >= 0)) && (s.thresholds.securityBounty >= 0)) && (s.thresholds.sponsorProgramme >= 0)) && !((exists d :: d in s.thresholdHistory && !((((d.thresholdMicro >= 0) && (d.decidedAt > 0)) && (d.decidedAt <= s.now)))))) && !((exists d :: d in s.payerHistory && !((((!d.payer.PayerUnassigned?) && (d.decidedAt > 0)) && (d.decidedAt <= s.now)))))) && !((exists v :: v in s.verifications && !(((((((((v.actor > 0) && (!v.formKind.NoTaxForm?)) && (!v.status.Unverified?)) && (v.verifiedAt > 0)) && (v.verifiedAt <= s.now)) && (!(v.status.Verified?) || (v.revokedAt == 0))) && (!(v.status.Revoked?) || ((v.revokedAt >= v.verifiedAt) && (v.revokedAt <= s.now)))) && (|ProofLib.Filter((o: VerificationRecord) => (o.actor == v.actor), s.verifications)| == 1)))))) && !((exists p :: p in s.payouts && !(((((((((p.obligation > 0) && (p.actor > 0)) && (p.amountMicro > 0)) && (p.evaluatedAt > 0)) && (p.evaluatedAt <= s.now)) && (!(p.status.Held?) || (p.resolvedAt == 0))) && (!(isResolved(p.status)) || ((p.resolvedAt >= p.evaluatedAt) && (p.resolvedAt <= s.now)))) && (|ProofLib.Filter((o: PayoutGateRecord) => (o.obligation == p.obligation), s.payouts)| == 1))))))
{
}

lemma recordVerification_ensures(s: IdentityHoldLedger, actor: int, formKind: TaxFormKind, formRef: string, by_: HoldSender)
  ensures (inv(s) ==> canRecordVerification(s, actor, formKind, formRef, by_) ==> alwaysLedgerWellFormed(recordVerification(s, actor, formKind, formRef, by_)))
  ensures (inv(s) ==> canRecordVerification(s, actor, formKind, formRef, by_) ==> stepNoUnverifiedRelease(s, recordVerification(s, actor, formKind, formRef, by_)))
  ensures (inv(s) ==> canRecordVerification(s, actor, formKind, formRef, by_) ==> stepHistoryPermanent(s, recordVerification(s, actor, formKind, formRef, by_)))
{
  if inv(s) && canRecordVerification(s, actor, formKind, formRef, by_) {
    var after := recordVerification(s, actor, formKind, formRef, by_);
    var entry := VerificationRecord(actor, VerificationStatus.Verified, formKind, formRef, s.now, 0);
    LedgerWellFormedFilter(s);
    LedgerWellFormedFilter(after);
    if (exists v :: v in s.verifications && (v.actor == actor)) {
      forall v | v in after.verifications
        ensures |ProofLib.Filter((o: VerificationRecord) => (o.actor == v.actor), after.verifications)| == 1
      {
        var i :| 0 <= i < |after.verifications| && after.verifications[i] == v;
        assert s.verifications[i] in s.verifications;
        assert after.verifications[i].actor == s.verifications[i].actor;
        ProofLib.FilterLengthPointwise((o: VerificationRecord) => (o.actor == v.actor), (o: VerificationRecord) => (o.actor == s.verifications[i].actor), after.verifications, s.verifications);
      }
    } else {
      forall v | v in after.verifications
        ensures |ProofLib.Filter((o: VerificationRecord) => (o.actor == v.actor), after.verifications)| == 1
      {
        var pred := (o: VerificationRecord) => (o.actor == v.actor);
        ProofLib.FilterAppend(pred, s.verifications, entry);
        if v == entry {
          ProofLib.FilterNone(pred, s.verifications);
        } else {
          assert v in s.verifications;
          assert v.actor != entry.actor;
        }
      }
    }
  }
}

lemma revokeVerification_ensures(s: IdentityHoldLedger, actor: int, by_: HoldSender)
  ensures (inv(s) ==> canRevokeVerification(s, actor, by_) ==> alwaysLedgerWellFormed(revokeVerification(s, actor, by_)))
  ensures (inv(s) ==> canRevokeVerification(s, actor, by_) ==> stepNoUnverifiedRelease(s, revokeVerification(s, actor, by_)))
  ensures (inv(s) ==> canRevokeVerification(s, actor, by_) ==> stepHistoryPermanent(s, revokeVerification(s, actor, by_)))
{
  if inv(s) && canRevokeVerification(s, actor, by_) {
    var after := revokeVerification(s, actor, by_);
    LedgerWellFormedFilter(s);
    LedgerWellFormedFilter(after);
    forall v | v in after.verifications
      ensures |ProofLib.Filter((o: VerificationRecord) => (o.actor == v.actor), after.verifications)| == 1
    {
      var i :| 0 <= i < |after.verifications| && after.verifications[i] == v;
      assert s.verifications[i] in s.verifications;
      assert after.verifications[i].actor == s.verifications[i].actor;
      ProofLib.FilterLengthPointwise((o: VerificationRecord) => (o.actor == v.actor), (o: VerificationRecord) => (o.actor == s.verifications[i].actor), after.verifications, s.verifications);
    }
  }
}

lemma evaluatePayout_ensures(s: IdentityHoldLedger, obligation: int, actor: int, programme: ProgrammeKind, amountMicro: int, by_: HoldSender)
  ensures (inv(s) ==> canEvaluatePayout(s, obligation, actor, programme, amountMicro, by_) ==> alwaysLedgerWellFormed(evaluatePayout(s, obligation, actor, programme, amountMicro, by_)))
  ensures (inv(s) ==> canEvaluatePayout(s, obligation, actor, programme, amountMicro, by_) ==> stepNoUnverifiedRelease(s, evaluatePayout(s, obligation, actor, programme, amountMicro, by_)))
  ensures (inv(s) ==> canEvaluatePayout(s, obligation, actor, programme, amountMicro, by_) ==> stepHistoryPermanent(s, evaluatePayout(s, obligation, actor, programme, amountMicro, by_)))
{
  if inv(s) && canEvaluatePayout(s, obligation, actor, programme, amountMicro, by_) {
    var after := evaluatePayout(s, obligation, actor, programme, amountMicro, by_);
    var held := requiresHold(s, actor, programme, amountMicro);
    var added := PayoutGateRecord(obligation, actor, programme, amountMicro, (if held then HoldStatus.Held else HoldStatus.Cleared), s.now, (if held then 0 else s.now));
    LedgerWellFormedFilter(s);
    LedgerWellFormedFilter(after);
    forall p | p in after.payouts
      ensures |ProofLib.Filter((o: PayoutGateRecord) => (o.obligation == p.obligation), after.payouts)| == 1
    {
      var pred := (o: PayoutGateRecord) => (o.obligation == p.obligation);
      ProofLib.FilterAppend(pred, s.payouts, added);
      if p == added {
        ProofLib.FilterNone(pred, s.payouts);
      } else {
        assert p in s.payouts;
        assert p.obligation != added.obligation;
      }
    }
  }
}

lemma releaseHold_ensures(s: IdentityHoldLedger, obligation: int, by_: HoldSender)
  ensures (inv(s) ==> canReleaseHold(s, obligation, by_) ==> alwaysLedgerWellFormed(releaseHold(s, obligation, by_)))
  ensures (inv(s) ==> canReleaseHold(s, obligation, by_) ==> stepNoUnverifiedRelease(s, releaseHold(s, obligation, by_)))
  ensures (inv(s) ==> canReleaseHold(s, obligation, by_) ==> stepHistoryPermanent(s, releaseHold(s, obligation, by_)))
{
  if inv(s) && canReleaseHold(s, obligation, by_) {
    var after := releaseHold(s, obligation, by_);
    LedgerWellFormedFilter(s);
    LedgerWellFormedFilter(after);
    var u :| 0 <= u < |s.payouts| && s.payouts[u].obligation == obligation && s.payouts[u].status.Held? && !(requiresHold(s, s.payouts[u].actor, s.payouts[u].programme, s.payouts[u].amountMicro));
    forall i | 0 <= i < |s.payouts| && s.payouts[i].obligation == obligation
      ensures i == u
    {
      if i != u {
        assert s.payouts[u] in s.payouts;
        ProofLib.FilterTwo((o: PayoutGateRecord) => (o.obligation == s.payouts[u].obligation), s.payouts, u, i);
      }
    }
    forall p | p in s.payouts
      ensures exists n :: n in after.payouts && n.obligation == p.obligation && n.actor == p.actor && n.programme == p.programme && n.amountMicro == p.amountMicro && n.evaluatedAt == p.evaluatedAt && (!(isResolved(p.status)) || (n == p))
    {
      var i :| 0 <= i < |s.payouts| && s.payouts[i] == p;
      assert after.payouts[i] in after.payouts;
    }
    forall p | p in after.payouts
      ensures |ProofLib.Filter((o: PayoutGateRecord) => (o.obligation == p.obligation), after.payouts)| == 1
    {
      var i :| 0 <= i < |after.payouts| && after.payouts[i] == p;
      assert s.payouts[i] in s.payouts;
      assert after.payouts[i].obligation == s.payouts[i].obligation;
      ProofLib.FilterLengthPointwise((o: PayoutGateRecord) => (o.obligation == p.obligation), (o: PayoutGateRecord) => (o.obligation == s.payouts[i].obligation), after.payouts, s.payouts);
    }
    forall p | p in after.payouts
      ensures !(((p.status.Cleared? || p.status.Released?) && !((exists b :: b in s.payouts && ((b.obligation == p.obligation) && (b.status.Cleared? || b.status.Released?)))))) || !(requiresHold(s, p.actor, p.programme, p.amountMicro))
    {
      var i :| 0 <= i < |after.payouts| && after.payouts[i] == p;
      if i == u {
        assert !(requiresHold(s, p.actor, p.programme, p.amountMicro));
      } else {
        assert s.payouts[i] in s.payouts;
        assert p == s.payouts[i];
      }
    }
  }
}

lemma cancelHold_ensures(s: IdentityHoldLedger, obligation: int, by_: HoldSender)
  ensures (inv(s) ==> canCancelHold(s, obligation, by_) ==> alwaysLedgerWellFormed(cancelHold(s, obligation, by_)))
  ensures (inv(s) ==> canCancelHold(s, obligation, by_) ==> stepNoUnverifiedRelease(s, cancelHold(s, obligation, by_)))
  ensures (inv(s) ==> canCancelHold(s, obligation, by_) ==> stepHistoryPermanent(s, cancelHold(s, obligation, by_)))
{
  if inv(s) && canCancelHold(s, obligation, by_) {
    var after := cancelHold(s, obligation, by_);
    LedgerWellFormedFilter(s);
    LedgerWellFormedFilter(after);
    var u :| 0 <= u < |s.payouts| && s.payouts[u].obligation == obligation && s.payouts[u].status.Held?;
    forall i | 0 <= i < |s.payouts| && s.payouts[i].obligation == obligation
      ensures i == u
    {
      if i != u {
        assert s.payouts[u] in s.payouts;
        ProofLib.FilterTwo((o: PayoutGateRecord) => (o.obligation == s.payouts[u].obligation), s.payouts, u, i);
      }
    }
    forall p | p in s.payouts
      ensures exists n :: n in after.payouts && n.obligation == p.obligation && n.actor == p.actor && n.programme == p.programme && n.amountMicro == p.amountMicro && n.evaluatedAt == p.evaluatedAt && (!(isResolved(p.status)) || (n == p))
    {
      var i :| 0 <= i < |s.payouts| && s.payouts[i] == p;
      assert after.payouts[i] in after.payouts;
    }
    forall p | p in after.payouts
      ensures |ProofLib.Filter((o: PayoutGateRecord) => (o.obligation == p.obligation), after.payouts)| == 1
    {
      var i :| 0 <= i < |after.payouts| && after.payouts[i] == p;
      assert s.payouts[i] in s.payouts;
      assert after.payouts[i].obligation == s.payouts[i].obligation;
      ProofLib.FilterLengthPointwise((o: PayoutGateRecord) => (o.obligation == p.obligation), (o: PayoutGateRecord) => (o.obligation == s.payouts[i].obligation), after.payouts, s.payouts);
    }
  }
}
