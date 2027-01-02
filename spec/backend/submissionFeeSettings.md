# Submission fee settings

A project owner may ask outside contributors for a refundable submission fee
before Slopbot reviews their pull requests (operator decision, 18 November
2026; PRD section 5, "Submission fee"). The setting is
`project.slopbot.submissionFee` of the project manifest, validated by the
registry (Slop development `8008b4617`, `src/lib/submission-fee-setting.mjs`,
`src/lib/submission-fee-setting.test.ts`, `src/lib/project-schema.mjs`,
`tests/e2e/submission-fee.spec.ts`, "the owner turns the submission fee on,
sets its amount and turns it off"). This library is the one model of the
setting: its shape, its bounds and what it means once stored. What Slopbot
does with it is the [submission fee gate](../slopbot/submissionFeeGate.md),
which reads the effective setting from here; the amounts and limits are the
published [terms](./submissionFeeTerms.md). `slopbot` is a presentation field
of the revision classifier, so the owner turns it on, changes the amount or
turns it off by an owner revision that publishes at once
([project registration](./projects.md), "Owner revisions publish at once
against the expected revision"); a change applies to pull requests first
asked after it.

## Story: Owners turn the submission fee on within fixed bounds

> As a project owner, I want to ask a refundable fee, choose who is asked,
> and turn it off again, without any stored value
> ever asking contributors for an amount I did not set.

### Submission fee settings are exact, bounded and off unless enabled with a valid amount

When present, `submissionFee` requires `enabled` and, unless it names the fixed
fee (below), allows only two optional fields, `amountMinor` and `standingDeposits` ("has unexpected or missing
fields"). The optional boolean `standingDeposits` defaults to true, so the
project accepts [standing deposits](../fees/submissionFeeStandingDeposits.md)
unless the owner refuses them (operator decision, 23 November 2026). `enabled` is
a boolean ("must be a boolean") and `amountMinor` a base-unit decimal string
of the six-decimal stablecoin amount, `[1-9][0-9]{0,15}`, from 1,000,000 to
10,000,000 ("project.slopbot.submissionFee.amountMinor must be a base-unit
amount from 1000000 to 10000000"); the registry refuses an owner revision
otherwise. The shell parses the text and supplies `exactShape` (the allowed
keys and boolean types above), `amountWellFormed` (a string of that digit
pattern) and the amount. A digit string beyond the safe integer range is not
well formed. An absent `submissionFee` means off. The effective setting is
on only while `enabled` is true and the amount, `amountMinor` or else the
default 2,000,000, is inside the limits; otherwise it is off, so a stored
amount outside the current range reads as off, never as another amount
(`submissionFeeSetting`). While the fixed fee is switched off, the settings form takes an amount of at
most four whole digits and two decimals, empty meaning the default, and says
"Enter an amount from 1 to 10, with at most two decimal places." otherwise
(`submissionFeeAmountDraft`). Once it is on, the form asks for no amount.

```quint
import submissionFeeTerms as T from "./submissionFeeTerms"
type FeeAudience = AudienceUnset | AskNew | AskEveryone
type StoredFeeSetting = { present: bool, exactShape: bool, enabled: bool, amountGiven: bool, amountWellFormed: bool,
  amountMinor: int, flat: bool, asks: FeeAudience }
pure val feeSettingAbsent: StoredFeeSetting = { present: false, exactShape: true, enabled: false, amountGiven: false,
  amountWellFormed: false, amountMinor: 0, flat: false, asks: AudienceUnset }
pure def amountUsable(feeSetting: StoredFeeSetting): bool =
  if (feeSetting.amountGiven) feeSetting.amountWellFormed and T::stableFeeInRange(feeSetting.amountMinor) else T::stableFeeInRange(T::defaultMinor)
pure def feeSettingValid(feeSetting: StoredFeeSetting): bool =
  not(feeSetting.present) or (feeSetting.exactShape and (feeSetting.amountGiven implies amountUsable(feeSetting))
    and (feeSetting.flat implies not(feeSetting.amountGiven)) and (feeSetting.asks != AudienceUnset implies feeSetting.flat))
pure def feeSettingAmount(feeSetting: StoredFeeSetting): int =
  if (feeSetting.present and feeSetting.enabled and amountUsable(feeSetting))
    (if (feeSetting.amountGiven) feeSetting.amountMinor else T::defaultMinor)
  else 0
pure def feeSettingOn(feeSetting: StoredFeeSetting): bool = feeSettingAmount(feeSetting) > 0
pure def lawAbsentOrDisabledIsOff(feeSetting: StoredFeeSetting): bool =
  (not(feeSetting.present) or not(feeSetting.enabled)) implies not(feeSettingOn(feeSetting))
pure def lawStoredOutOfRangeReadsOff(feeSetting: StoredFeeSetting): bool =
  (feeSetting.amountGiven and not(feeSetting.amountWellFormed and T::stableFeeInRange(feeSetting.amountMinor))) implies not(feeSettingOn(feeSetting))
pure def lawOnAsksTheSetAmountOrTheDefault(feeSetting: StoredFeeSetting): bool =
  feeSettingOn(feeSetting) implies (T::stableFeeInRange(feeSettingAmount(feeSetting)) and
    feeSettingAmount(feeSetting) == (if (feeSetting.amountGiven) feeSetting.amountMinor else T::defaultMinor))
pure def lawValidEnabledSettingIsOn(feeSetting: StoredFeeSetting): bool =
  (feeSetting.present and feeSettingValid(feeSetting) and feeSetting.enabled) implies feeSettingOn(feeSetting)
pure val enabledDefault: StoredFeeSetting = { present: true, exactShape: true, enabled: true, amountGiven: false,
  amountWellFormed: false, amountMinor: 0, flat: false, asks: AudienceUnset }
pure val feeSettingValues = Set(feeSettingAbsent, enabledDefault, { ...enabledDefault, enabled: false },
  { ...enabledDefault, amountGiven: true, amountWellFormed: true, amountMinor: 2500000 },
  { ...enabledDefault, amountGiven: true, amountWellFormed: true, amountMinor: 999999 },
  { ...enabledDefault, amountGiven: true, amountWellFormed: true, amountMinor: 10000001 },
  { ...enabledDefault, amountGiven: true, amountWellFormed: false, amountMinor: 2000000 },
  { ...enabledDefault, exactShape: false },
  { ...enabledDefault, enabled: false, amountGiven: true, amountWellFormed: true, amountMinor: 10000000 },
  { ...enabledDefault, flat: true }, { ...enabledDefault, enabled: false, flat: true }, { ...enabledDefault, flat: true, asks: AskNew },
  { ...enabledDefault, flat: true, asks: AskEveryone }, { ...enabledDefault, asks: AskNew },
  { ...enabledDefault, flat: true, amountGiven: true, amountWellFormed: true, amountMinor: 5000000 })
```

### The one fixed fee is asked only where the setting names it, and every other setting keeps its own amount

There is one fee of 5.00 for every project (operator decision, 28 December
2026). An owner turns it on or off and picks who is asked; nobody picks an
amount. The setting names it with `flat: true`, which allows one more optional
field, `asks`: `new` for new contributors, `everyone` for everyone outside the
team. A setting with `flat` names no `amountMinor` and no `standingDeposits`.
When `asks` is absent, everyone outside the team is asked while the project has
a monthly pool, and new contributors when it has none.

A setting without `flat` is an older one. It keeps the amount it stores, or 2.00
when it stores none, for as long as it is stored: a project moves to the fixed
fee only when a new revision of its manifest adds `flat`. So publishing the
fixed fee changes no project by itself.

The fixed fee was published switched off and is switched on from
2 January 2027 ([terms](./submissionFeeTerms.md)). While it is off, no owner or administrator
can save an enabled setting with `flat`: a revision that carries it is refused
like any other unknown field, while one that turns it off is accepted, so the fee
can always be turned off (operator decision, 29 December 2026). One already stored is
still read back, so a data run or an earlier release never stops at such a
project, and it asks the older 2.00 fee. Once it is on, such a project is asked for through the
[card gate](../slopbot/cardGate.md), and the older gate asks nothing new there.
The settings form offers the fixed fee once it is switched on, to a project whose
fee is off or already the fixed one. A project with an older fee on keeps its own
form until that fee is turned off, so saving another setting never moves it.
What the older gate asked before that stays as it was asked: its amount, where
its deposit goes and its deadlines.

```quint
pure def flatFeeOn(switched: bool, feeSetting: StoredFeeSetting): bool =
  switched and feeSetting.present and feeSetting.enabled and feeSetting.flat and feeSettingValid(feeSetting)
pure def olderFeeAsks(switched: bool, feeSetting: StoredFeeSetting): bool =
  feeSettingOn(feeSetting) and not(flatFeeOn(switched, feeSetting))
pure def asksEveryone(asks: FeeAudience, hasPool: bool): bool =
  asks == AskEveryone or (asks == AudienceUnset and hasPool)
pure def offersFixedFee(switched: bool, feeSetting: StoredFeeSetting): bool =
  feeSetting.flat or (switched and not(feeSetting.enabled))
pure def lawTheFormNeverMovesAnOlderFeeThatIsOn(switched: bool, feeSetting: StoredFeeSetting): bool =
  (feeSetting.enabled and not(feeSetting.flat)) implies not(offersFixedFee(switched, feeSetting))
pure def lawOneFeeAsksAtATime(switched: bool, feeSetting: StoredFeeSetting): bool =
  not(flatFeeOn(switched, feeSetting) and olderFeeAsks(switched, feeSetting))
pure def lawAnOlderSettingKeepsItsAmount(switched: bool, feeSetting: StoredFeeSetting): bool =
  not(feeSetting.flat) implies (not(flatFeeOn(switched, feeSetting)) and olderFeeAsks(switched, feeSetting) == feeSettingOn(feeSetting))
pure def lawSwitchedOffTheFixedFeeAsksNothing(feeSetting: StoredFeeSetting): bool = not(flatFeeOn(false, feeSetting))
pure def lawAnOwnersChoiceOfWhoIsAskedStands(asks: FeeAudience, hasPool: bool): bool =
  (asks == AskNew implies not(asksEveryone(asks, hasPool))) and (asks == AskEveryone implies asksEveryone(asks, hasPool))
pure val switchedValues = Set(true, false)
pure val asksValues = Set(AudienceUnset, AskNew, AskEveryone)
pure val hasPoolValues = Set(true, false)
```
