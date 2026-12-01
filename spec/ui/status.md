# Status presentation

Every state the interface shows a person maps to one presentation: a tone, an
icon and a word. The tone is a color role of the design system; the icon and
the word carry the same meaning for a person who cannot tell the colors apart,
and the word is the accessible name. The owning specs decide the state and
whether a page shows its notice at all (a contributor profile shows no stale
notice, [views](../frontend/views.md#story-read-a-contributors-profile)); this
library only decides how it looks. The award, funding and payment
presentations belong to [the projections](../frontend/projections.md#payment-states-keep-award-funding-and-settlement-apart)
that decide those states.

## Story: Read a state without relying on color

### A presentation is a tone, an icon and a word

The tone is a role of [the design system](../designSystem/). `Emphasis` marks
the one thing that is current or selected and is never a status. `Negative` is
reserved for refusals and failures. A status presentation fits its tone when
its tone is not `Emphasis`, and is `Negative` only if its state is a refusal or
a failure.

```quint
import designSystem.* from "../designSystem"
type Icon = Check | Clock | Wallet | Send | Pause | Alert | Ban | Spinner | Placeholder | Lock | Eye | Dot | Slash | Refresh
type Presentation = { tone: Tone, icon: Icon, label: str }
pure def shown(tone: Tone, icon: Icon, label: str): Presentation = { tone: tone, icon: icon, label: label }
pure def distinguishable(a: Presentation, b: Presentation): bool =
  a.label != b.label and (a.tone != b.tone or a.icon != b.icon)
pure def fitsStatusTone(p: Presentation, refusalOrFailure: bool): bool =
  p.tone != Emphasis and (p.tone == Negative implies refusalOrFailure)
```

### Read states show loading, emptiness, staleness and failure differently

Loading and stale reads are announced politely; denied, invalid, unavailable
and failed reads interrupt. A loading read takes the `Placeholder` icon, never
the `Spinner`: it is drawn as a placeholder in the shape of the content it
waits for, with no visible word, and its word is read to assistive technology
only. The `Spinner` marks only work a person started, such as a submit or a
wallet wait. A stale read keeps its retained rows beside the notice, and only
a failure that can be retried offers Retry. No read state takes the
`Emphasis` tone, and only a denied, invalid or failed read takes the
`Negative` tone.

```quint
import requests as R from "../frontend/requests"
type Announcement = Silent | Polite | Assertive
pure def readPresentation(status: R::ReadStatus): Presentation =
  if (status == R::Idle) shown(Neutral, Dot, "Not loaded")
  else if (status == R::Loading) shown(Neutral, Placeholder, "Loading")
  else if (status == R::Current) shown(Neutral, Check, "Current")
  else if (status == R::Empty) shown(Neutral, Slash, "Nothing yet")
  else if (status == R::Stale) shown(Caution, Clock, "Data last updated")
  else if (status == R::Denied) shown(Negative, Lock, "Not allowed")
  else if (status == R::Invalid) shown(Negative, Alert, "Could not be read")
  else if (status == R::Unavailable) shown(Caution, Slash, "Unavailable")
  else if (status == R::Failed) shown(Negative, Refresh, "Could not load")
  else shown(Neutral, Ban, "Cancelled")
pure def readAnnouncement(status: R::ReadStatus): Announcement =
  if (status == R::Loading or status == R::Stale or status == R::Empty or status == R::Cancelled) Polite
  else if (status == R::Idle or status == R::Current) Silent
  else Assertive
pure def readOffersRetry(status: R::ReadStatus): bool =
  status == R::Stale or status == R::Unavailable or status == R::Failed or status == R::Cancelled
pure def readShowsRows(status: R::ReadStatus): bool = status == R::Current or status == R::Stale
pure def lawReadStatesAreDistinguishable(a: R::ReadStatus, b: R::ReadStatus): bool =
  a != b implies distinguishable(readPresentation(a), readPresentation(b))
pure def lawFailuresInterrupt(status: R::ReadStatus): bool =
  readPresentation(status).tone == Negative implies readAnnouncement(status) == Assertive
pure def lawOnlyCurrentAndStaleShowRows(status: R::ReadStatus): bool =
  readShowsRows(status) implies (status == R::Current or status == R::Stale)
pure def lawDeniedNeverRetries(status: R::ReadStatus): bool =
  status == R::Denied implies not(readOffersRetry(status))
pure def lawReadToneFitsStatus(status: R::ReadStatus): bool =
  fitsStatusTone(readPresentation(status), status == R::Denied or status == R::Invalid or status == R::Failed)
```

### Setup checks never look ready unless they are

A ready check, and only a ready one, takes the `Positive` tone. Each setup
state differs from every other by its word and by its tone or icon, so no two
read alike without color. No setup state takes the `Emphasis` tone, and only a
refused check takes the `Negative` tone.

```quint
import presentation as S from "../frontend/presentation"
pure def setupPresentation(status: S::SetupStatus): Presentation =
  if (status == S::SetupMissing) shown(Neutral, Dot, "Missing")
  else if (status == S::SetupChecking) shown(Neutral, Spinner, "Checking")
  else if (status == S::SetupReady) shown(Positive, Check, "Ready")
  else if (status == S::SetupRefused) shown(Negative, Ban, "Refused")
  else shown(Caution, Slash, "Unavailable")
pure def lawOnlyReadyLooksReady(status: S::SetupStatus): bool =
  setupPresentation(status).tone == Positive iff status == S::SetupReady
pure def lawSetupStatesAreDistinguishable(a: S::SetupStatus, b: S::SetupStatus): bool =
  a != b implies distinguishable(setupPresentation(a), setupPresentation(b))
pure def lawSetupToneFitsStatus(status: S::SetupStatus): bool =
  fitsStatusTone(setupPresentation(status), status == S::SetupRefused)
```
