# Tax forms for people we pay

Operator decision, 26 December 2026: nobody is asked for a tax form until their
payments for the year would reach US$2,000. US tax rules count what one person
was paid in a calendar year, however it was sent. This spec is that one line.
[Bank payouts](../cards/payouts.md) and [stablecoin
payments](../fees/projectPayments.md) both ask it before every payment.

## Story: Ask for a tax form only from a person whose payments reach the line

> As a maintainer, I want to be paid without paperwork while the amounts are
> small, and to know why a payment waits once a form is needed.

### A payment that would bring a person's year to US$2,000 waits until their tax form is recorded

The line is US$2,000 in a calendar year (UTC). Three amounts count together:
what the person [was paid](../fees/projectPayments.md) this year by bank and in
stablecoins, less what came back; payments to them that are open, which means
written down or sent by bank, or signed on a chain; and the payment itself. Below
the line it goes out with no form, and neither the person nor the project is told
of one. The payment that would reach the line waits, on either rail, and so does
every later one that year. It goes out once a [form is
recorded](../cards/payouts.md) for that person. A smaller payment that stays
below the line still goes out.

A payment waits as well when the total cannot be read. The database looks at the
line again in the same write that makes a payment open, so two payments made at
the same moment cannot pass it together.

```quint
import payouts as P from "../cards/payouts"
type TaxRead = TaxNotNeeded | TaxFormOnFile | TaxFormMissing | TaxTotalUnread
pure val taxFormFromMicro = 2000000000
pure def underTaxLine(countedMicro: int, amountMicro: int): bool = countedMicro + amountMicro < taxFormFromMicro
pure def taxRead(totalRead: bool, countedMicro: int, amountMicro: int, form: P::Check): TaxRead =
  if (not(totalRead)) TaxTotalUnread
  else if (underTaxLine(countedMicro, amountMicro)) TaxNotNeeded
  else if (form == P::CheckClear) TaxFormOnFile
  else TaxFormMissing
pure def taxLetsPay(tax: TaxRead): bool = tax == TaxNotNeeded or tax == TaxFormOnFile
pure def lawAnUnreadTotalNeverPays(countedMicro: int, amountMicro: int, form: P::Check): bool =
  not(taxLetsPay(taxRead(false, countedMicro, amountMicro, form)))
pure def lawTheLineIsNotReachedWithoutAForm(countedMicro: int, amountMicro: int, form: P::Check): bool =
  (countedMicro + amountMicro >= taxFormFromMicro and form != P::CheckClear) implies not(taxLetsPay(taxRead(true, countedMicro, amountMicro, form)))
pure def lawNoFormIsNeededBelowTheLine(countedMicro: int, amountMicro: int, form: P::Check): bool =
  countedMicro + amountMicro < taxFormFromMicro implies taxLetsPay(taxRead(true, countedMicro, amountMicro, form))
pure val countedMicroValues = Set(0, 1996249999, 1996250000, 2000000000)
pure val amountMicroValues = Set(0, 3750000, 30000000)
pure val formValues = Set(P::CheckClear, P::CheckHeld, P::CheckUnread)
```

### An administrator is told once a day that a payment waits for a tax form

One email a day at most covers both rails. It names no person. The operator's
list of payees and the reason stored with a stablecoin payment say whose form is
missing. An email that could not be delivered is tried again on the next run.

```quint
pure def tellsTaxForm(tax: TaxRead, toldToday: bool): bool = tax == TaxFormMissing and not(toldToday)
pure def lawNobodyIsToldOfAFormThatIsNotNeeded(totalRead: bool, countedMicro: int, amountMicro: int, form: P::Check, toldToday: bool): bool =
  tellsTaxForm(taxRead(totalRead, countedMicro, amountMicro, form), toldToday) implies countedMicro + amountMicro >= taxFormFromMicro
```
