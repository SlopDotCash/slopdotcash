// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { ExternalLink } from "@repo/ui";
import type { TermsPage } from "./terms.ts";

export const buyback: TermsPage = {
  title: "SLOP buyback",
  stamp: "Live since 12 November 2026. Purchase minimum approved 6 December 2026. Contributor distribution approved 11 December 2026",
  body: (
    <>
      <h2>What it is</h2>
      <p>
        Since 5 December 2026, all verified fee income is allocated to SLOP on
        Robinhood Chain. The buyback runs automatically. The treasury keeps
        three quarters of the SLOP acquired. The buyback no longer burns SLOP:
        the other quarter is the contributor share. From December 2026, which
        also takes the quarter set aside since 12 November 2026, each month is
        filed once after its allocations freeze, and each member sees their
        part on Payouts as computed, not yet claimable. Claims open only after
        the owner activates a separate distributor contract; until then the
        share stays in the fee wallet.
      </p>

      <h2>Where the money comes from</h2>
      <ul>
        <li>
          The pool fee on contributor rewards and returned unused funds
          (2% through December 2026 and 10% from January 2027) goes to the
          buyback.
        </li>
        <li>
          The 25% share from private security bounties with that published
          split goes to the buyback.
        </li>
        <li>Only fees received from 12 November 2026 00:00 UTC count.</li>
      </ul>

      <h2>How it works</h2>
      <ul>
        <li>
          Fees arrive in Slop's fee wallet on each network: Base, Ethereum,
          Solana and Robinhood Chain.
        </li>
        <li>
          Eligible USDC fee income on Base, Ethereum and Solana moves to
          Robinhood Chain as USDG through deBridge.
        </li>
        <li>
          On Robinhood Chain, the USDG and eligible fees buy SLOP through
          KyberSwap. Fees received in SLOP count directly.
        </li>
        <li>
          All SLOP acquired stays in the Robinhood Chain fee wallet: three
          quarters for the treasury and a quarter for contributors. Once claims
          open, the fee wallet sends the distributor exactly what the next
          monthly claim root needs, and members claim from their Robinhood
          Chain payout wallet.
        </li>
        <li>
          Every amount is worked out from a running total of what has come in
          and what has already been bought, so a retry can never buy the same
          share twice.
        </li>
      </ul>

      <h2>Limits</h2>
      <p>
        Small fees add up until they reach these sizes, so purchases come in
        batches, not with every fee.
      </p>
      <ul>
        <li>
          A transfer to Robinhood Chain starts at 25 USDC. A purchase starts at
          22.5 USDG.
        </li>
        <li>At most 1,000 USDG of purchases per run and 5,000 per day.</li>
        <li>
          A purchase is refused if the price would move more than 3% or the
          result could come in more than 1% below the quote.
        </li>
      </ul>

      <h2>Addresses</h2>
      <ul>
        <li>
          SLOP token on Robinhood Chain:{" "}
          <ExternalLink
            className="font-mono text-xs break-all"
            href="https://robin.etherscan.io/token/0xfeb4E36FA4a2A494FF25ae4a63491e4c584A67AE"
          >
            0xfeb4E36FA4a2A494FF25ae4a63491e4c584A67AE
          </ExternalLink>
        </li>
        <li>
          Burn address:{" "}
          <ExternalLink
            className="font-mono text-xs break-all"
            href="https://robin.etherscan.io/token/0xfeb4E36FA4a2A494FF25ae4a63491e4c584A67AE?a=0x000000000000000000000000000000000000dEaD"
          >
            0x000000000000000000000000000000000000dEaD
          </ExternalLink>
          . Its SLOP balance is the public record of every burn.
        </li>
        <li>
          Fee wallet on Robinhood Chain, Base and Ethereum:{" "}
          <ExternalLink
            className="font-mono text-xs break-all"
            href="https://robin.etherscan.io/address/0x8f77C37D8650776bFe73c9b12B15209eE15D9b86"
          >
            0x8f77C37D8650776bFe73c9b12B15209eE15D9b86
          </ExternalLink>
        </li>
        <li>
          Fee wallet on Solana:{" "}
          <span className="font-mono text-xs break-all">
            9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY
          </span>
        </li>
      </ul>

      <h2>What to know</h2>
      <ul>
        <li>
          Nothing about the buyback is guaranteed. It buys only when fees come
          in, and there is no fixed amount or schedule.
        </li>
        <li>
          The SLOP token has no burn function for holders, so a burn is a
          transfer to an address nobody controls. The token's reported total
          supply stays at 100,000,000; the burn address balance shows what is
          out of circulation.
        </li>
        <li>
          Slop Cash holds the fee wallet keys. Software places each order within
          the limits above.
        </li>
        <li>
          The token's owner can pause the token. A pause stops purchases
          until it ends.
        </li>
        <li>
          The three quarters of acquired SLOP reserved for the treasury stay
          in Slop's fee wallet. If that changes, this page says so first.
        </li>
      </ul>

      <h2>Details</h2>
      <p>
        The full design, the contract review and the test evidence are in{" "}
        <ExternalLink href="https://github.com/SlopDotCash/slopdotcash/blob/main/docs/slop-buyback.md">
          docs/slop-buyback.md
        </ExternalLink>
        . Questions: <a href="mailto:hello@slop.cash">hello@slop.cash</a>.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/">slop.cash</a> ·{" "}
      <a href="/record">Slop Cash live record</a> ·{" "}
      <a href="/receipts">Receipts</a> ·{" "}
      <a href="/referrals">Referral program</a> ·{" "}
      <ExternalLink href="https://app.umia.finance/p/slop-cash">
        SLOP on Umia
      </ExternalLink>
    </>
  ),
};
