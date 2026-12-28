# Reporting a vulnerability

Report suspected Slop vulnerabilities privately. Sign in at
[slop.cash/projects/slopdotcash/security](https://slop.cash/projects/slopdotcash/security)
and submit a private report; Slop retains it privately and shows its status in
your [Inbox](https://slop.cash/inbox). Unless you are exempt (for example a
maintainer of this repository), a report filed on Slop waits for a refundable
deposit of SLOP on Robinhood Chain worth 5 US dollars before it is screened or
shown to the maintainers; the form shows the amount and the deposit page. It
is sent back unless the report is closed as spam, a duplicate or out of scope
and that close stands for seven days. You may also use
[GitHub private vulnerability reporting](https://github.com/SlopDotCash/slopdotcash/security/advisories/new),
which asks for no deposit; Slop imports those reports into its private cases
automatically. Reports are shared privately with the repository's security
maintainers. Do not open a public issue or pull request containing an
unpatched vulnerability.

Include the affected component or URL, revision if known, reproduction steps,
expected and observed behavior, and the potential impact. Use a minimal example
with synthetic data. Never include credentials, signing material, private traces,
or another person's private data.

Maintainers will assess the report and coordinate remediation and disclosure
privately. A report does not establish reward eligibility or payment approval.
Only owners and maintainers open issues. For an ordinary bug, open a pull
request that fixes and proves the defect.

## Closed: Slop's own security program

**This program closed on 28 December 2026.** Both of its awards have been
approved, so new reports about Slop's own code carry no paid award. Reports are
still welcome: send them privately as described above. The terms below are kept
as the record of the program while it was open.

Operator decision, 20 November 2026: Slop's own security program is funded by
its holders. The Slop Cash decision market of 24 November 2026 passed the
option "Fund the pool and a Slop security program", and the program opened on
26 November 2026. Its published terms, which record the transfer of
10,000 USDG from the treasury to the Slop Cash S.P. on Robinhood Chain, are at
[slop.cash/projects/slopdotcash/terms.json](https://slop.cash/projects/slopdotcash/terms.json).
This replaces the $10,000 contract offer of 28 October 2026.

- **In scope:** a loss of funds from a Slop vault, from a contributor payout,
  or from Slop's other payout contracts (project escrow on Base, Ethereum,
  Robinhood Chain and Solana; submission deposits; the referral distributor),
  including the off-chain Slop services that compute, record or send those
  payouts.
- **Severity:** a distinct critical vulnerability with a reproducible path to
  loss of funds, reachable without privileged keys. Loss of funds means theft
  or permanent freezing of user, contributor, project-owner or vault funds, or
  a payout sent to someone not entitled to it.
- **Out of scope:** third-party contracts and protocols (including USDC),
  website and frontend-only defects, testnet-only or local deployments,
  already-known or previously reported issues, reports filed before the
  program opened on 26 November 2026, and losses that need a compromised owner, upgrade, identity
  or fee authority key or an intended owner action. Report those privately
  anyway; they carry no paid award.
- **Award:** $5,000 to the first qualifying reporter of each distinct finding,
  in full; slop.cash takes no share. At most two awards. The program closes
  on 1 December 2027 or after its second award, whichever comes first, and
  unawarded funds go back to the Slop treasury. The Slop Cash S.P. confirms each finding and its
  severity, pays an approved award directly and publishes the transaction
  after the fix is released.
- **Rules:** test only on local chains, forks or isolated deployments with
  synthetic funds. Never exploit a mainnet deployment, move or freeze anyone's
  funds, or publish exploit details. Disclosure needs the maintainer's
  approval in the private case.
