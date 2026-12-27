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
recorded](../cards/payouts.md) for that person: the newest record, for the name
they have now, signed in the past and not expired. A smaller payment that stays
below the line still goes out.

A payment waits as well when the total cannot be read. The database looks at the
line again in the same write that makes a payment open, so two payments made at
the same moment cannot pass it together.

```quint
pure def taxFormCounts(recorded: bool, sameName: bool, signedInPast: bool, expires: bool, daysLeft: int): bool =
  recorded and sameName and signedInPast and (not(expires) or daysLeft > 0)
pure def lawNoRecordMeansNoForm(sameName: bool, signedInPast: bool, expires: bool, daysLeft: int): bool =
  not(taxFormCounts(false, sameName, signedInPast, expires, daysLeft))
pure def lawAnExpiredFormNeverCounts(recorded: bool, sameName: bool, signedInPast: bool, daysLeft: int): bool =
  daysLeft <= 0 implies not(taxFormCounts(recorded, sameName, signedInPast, true, daysLeft))
type TaxRead = TaxNotNeeded | TaxFormOnFile | TaxFormMissing | TaxTotalUnread
pure val taxFormFromMicro = 2000000000
pure def underTaxLine(countedMicro: int, amountMicro: int): bool = countedMicro + amountMicro < taxFormFromMicro
pure def taxRead(totalRead: bool, countedMicro: int, amountMicro: int, formOnFile: bool): TaxRead =
  if (not(totalRead)) TaxTotalUnread
  else if (underTaxLine(countedMicro, amountMicro)) TaxNotNeeded
  else if (formOnFile) TaxFormOnFile
  else TaxFormMissing
pure def taxLetsPay(tax: TaxRead): bool = tax == TaxNotNeeded or tax == TaxFormOnFile
pure def lawAnUnreadTotalNeverPays(countedMicro: int, amountMicro: int, formOnFile: bool): bool =
  not(taxLetsPay(taxRead(false, countedMicro, amountMicro, formOnFile)))
pure def lawTheLineIsNotReachedWithoutAForm(countedMicro: int, amountMicro: int, formOnFile: bool): bool =
  (countedMicro + amountMicro >= taxFormFromMicro and not(formOnFile)) implies not(taxLetsPay(taxRead(true, countedMicro, amountMicro, formOnFile)))
pure def lawNoFormIsNeededBelowTheLine(countedMicro: int, amountMicro: int, formOnFile: bool): bool =
  countedMicro + amountMicro < taxFormFromMicro implies taxLetsPay(taxRead(true, countedMicro, amountMicro, formOnFile))
pure val daysLeftValues = Set(-1, 0, 1)
pure val countedMicroValues = Set(0, 1996249999, 1996250000, 2000000000)
pure val amountMicroValues = Set(0, 3750000, 30000000)
```

### An administrator is told once a day that a payment waits for a tax form

One email a day at most covers both rails. It says how many people wait for a
form over bank transfers and stablecoins together, whichever of the two sends
it, and names no person. The operator's
list of payees and the reason stored with a stablecoin payment say whose form is
missing. A count that fails or an email that could not be delivered is logged,
stops no payment, and is tried again on the next run.

```quint
pure def tellsTaxForm(tax: TaxRead, toldToday: bool): bool = tax == TaxFormMissing and not(toldToday)
pure def lawNobodyIsToldOfAFormThatIsNotNeeded(totalRead: bool, countedMicro: int, amountMicro: int, formOnFile: bool, toldToday: bool): bool =
  tellsTaxForm(taxRead(totalRead, countedMicro, amountMicro, formOnFile), toldToday) implies countedMicro + amountMicro >= taxFormFromMicro
```
