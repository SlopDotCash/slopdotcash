// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { ExternalLink } from "@repo/ui";
import type { TermsPage } from "./terms.ts";

export const buyback: TermsPage = {
  title: "SLOP buyback",
  stamp: "On since 22 December 2026, for fees on Robinhood Chain, Base and Solana. A purchase waits until enough fees have come in. Counts fees received since 12 November 2026. Purchase minimum approved 6 December 2026. Half of fee income and half burned, reaffirmed 14 December 2026",
  body: (
    <>
      <h2>What it is</h2>
      <p>
        Half of the verified fee income Slop Cash collects buys SLOP on
        Robinhood Chain, and half of the SLOP bought is burned. The other half
        stays in Slop's fee wallet. The half of fee income that buys nothing is
        kept by Slop Cash. No SLOP the buyback buys goes to contributors. The
        ledger on this page lists every finalized purchase and burn.
      </p>

      <h2>Where the money comes from</h2>
      <ul>
        <li>
          Half of the fee on contributor rewards and returned unused funds goes
          to the buyback.
        </li>
        <li>
          Half of the 25% share from private security bounties with that
          published split goes to the buyback.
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
          Half of the eligible USDC fee income on Base, Ethereum and Solana
          moves to Robinhood Chain as USDG through deBridge.
        </li>
        <li>
          On Robinhood Chain, that USDG and half of the fees received there
          buy SLOP through KyberSwap. Half of a fee received in SLOP counts as
          bought.
        </li>
        <li>
          Half of the SLOP bought is sent to the burn address below. The other
          half stays in the Robinhood Chain fee wallet.
        </li>
        <li>
          Every amount is worked out from a running total of what has come in
          and what has already been bought or burned, so a retry can never buy
          or burn the same share twice.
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
          22.5 USDG. A burn starts at 5 USDG worth of SLOP.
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
          . Kept SLOP deposits are sent there too, so its balance is more than
          the buyback has burned.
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
          The half of the SLOP bought that is not burned stays in Slop's fee
          wallet. If that changes, this page says so first.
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
