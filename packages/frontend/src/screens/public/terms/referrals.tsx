// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"
import { ExternalLink } from "@repo/ui";
import type { TermsPage } from "./terms.ts";

export const referrals: TermsPage = {
  title: "Referral program",
  stamp: "Terms set 11 November 2026. Terms updated 31 December 2026.",
  status: (
    <>
      <p>
        <strong>Slopbot referrals are open.</strong> You get $10 for each repo
        that adds Slopbot through your link, for the first 50 repos.{" "}
        <a href="/referral">Get your link</a>.
      </p>
      <p>
        <strong>Project referrals are funded and recording.</strong> SLOP holders approved
        funding this program in a{" "}
        <ExternalLink href="https://app.umia.finance/p/slop-cash/market/referral-program-funding">
          decision market on Umia
        </ExternalLink>{" "}
        that closed on 12 November 2026 at 15:00 UTC. The funding outcome
        finished 15.3% above the do-nothing outcome; it needed 2%.
      </p>
      <p>
        The 2,000,000 SLOP moved from the Slop Cash treasury to the referral
        contract the same day. Referrals can be named today, and Slop Cash
        keeps the{" "}
        <a href="/api/v1/referrals/accruals">monthly record of accruals</a>,
        starting with November 2026. No
        referred project has paid its contributors yet, so nothing has accrued.
      </p>
      <p>
        <strong>Payments start in January 2027.</strong> On 4 December 2026 the
        owner decided to turn on monthly posting in January 2027. From the
        first posted month, referrers can claim what they have accrued. Until
        then each month is recorded but not posted, and nothing can be claimed.
      </p>
    </>
  ),
  body: (
    <>
      <h2>$10 for each repo that adds Slopbot</h2>
      <p>
        <a href="/slopbot">Slopbot</a> gets a project help from outside
        contributors, and the project earns when one of their pull requests is
        rejected. It is free to add. If you know a maintainer who would want
        it, send them your link.
      </p>
      <ol>
        <li>
          Open <a href="/referral">slop.cash/referral</a>, and sign in. Your link
          is{" "}
          <code>slop.cash/referral/&lt;your GitHub name&gt;/slopbot</code>. You
          can choose another name there.
        </li>
        <li>
          Send it to a maintainer. They turn Slopbot on in the same browser tab
          they opened your link in, so your name stays with it.
        </li>
        <li>We pay you $10 for that repo.</li>
      </ol>

      <h3>What counts</h3>
      <ul>
        <li>
          A public repo that is at least 6 months old and has merged work from 3
          outside people.
        </li>
        <li>
          Slopbot is turned on through your link, and is still on when we pay.
        </li>
        <li>
          Each repo counts once. The first link used gets the credit.
        </li>
        <li>
          Not your own repo, one you help run, or one belonging to Slop Cash or
          its founders.
        </li>
        <li>
          The first 50 repos, $500 in all. When that is used up, or if we stop
          earlier, this page says so. A repo that already counted is still
          paid.
        </li>
      </ul>

      <h3>How you are paid</h3>
      <p>
        We check new repos and pay about once a week, by hand, in USDC on Base
        to the wallet registered on your Slop Cash account.{" "}
        <a href="/how-it-works#sanctions">Some places can't be paid</a>. The founders'
        accounts, administrators and moderators can't take part.
      </p>

      <h3>How to share it</h3>
      <ul>
        <li>Say that you earn from the link when you share it publicly.</li>
        <li>
          Do not post it in GitHub issues, pull requests or discussions, and do
          not send it in bulk. Repos that came from that don't count.
        </li>
      </ul>

      <h2>Project referrals, paid in SLOP</h2>
      <p>
        Slop Cash pays open-source contributors from pools that projects fund.
        The program sets aside 2,000,000 SLOP (2% of supply) from the treasury's
        ecosystem allocation for the people who bring funded projects to Slop
        Cash. A referrer receives tokens only when a project they referred
        actually pays its contributors. A listing, a pledge or a funded vault
        that never pays produces nothing.
      </p>

      <h2>How a project referral is recorded</h2>
      <ul>
        <li>
          When a maintainer lists a project on{" "}
          <a href="/projects/new">slop.cash</a>, they may name the account
          that referred it. A referral link fills this in for them.
        </li>
        <li>
          You can choose your own link name: open{" "}
          <a href="/referral">slop.cash/referral</a>, sign in and pick a name.
          Your link is then <code>slop.cash/referral/&lt;your name&gt;</code>.
        </li>
        <li>
          A link of the form <code>slop.cash/r/&lt;GitHub login&gt;</code> works
          too, with no setup.
        </li>
        <li>
          A chosen name only points to your GitHub account, and the referral is
          recorded against that account. Saving a new name stops your old link,
          and a name one account has used is never given to another.
        </li>
        <li>The referrer must be a signed-in slop.cash member.</li>
        <li>
          The record is fixed once the project is submitted and cannot be
          changed later.
        </li>
        <li>
          A project cannot refer itself, and its steward, Slop administrators
          and moderators cannot be named.
        </li>
      </ul>

      <h2>When tokens accrue</h2>
      <ul>
        <li>
          Only on a finalized contributor payout from the referred project,
          recorded as paid and confirmed on chain.
        </li>
        <li>
          Only payouts in the 12 months after that project's first paid payout
          count.
        </li>
        <li>The first month that can count is November 2026.</li>
      </ul>

      <h2>How much</h2>
      <ul>
        <li>
          3 SLOP for every 1 USDC of gross contributor payout, counted on
          stablecoin payouts only. This is a fixed token rate, not a dollar
          value.
        </li>
        <li>At most 250,000 SLOP per referred project, over its lifetime.</li>
        <li>
          At most 2,000,000 SLOP for the whole program. At this rate the full
          pool corresponds to about 666,667 USDC paid to contributors by
          referred projects.
        </li>
        <li>
          A rate change applies only to later payouts. Filed months are never
          changed.
        </li>
      </ul>

      <h2>What does not count</h2>
      <ul>
        <li>
          Payouts in a project's own token or any other non-stablecoin asset.
        </li>
        <li>
          Payouts from a treasury-funded pool: a vault that had received a
          deposit from the Slop Cash treasury or operating wallet by the time
          it paid. Payouts made before the first such deposit still count.
        </li>
        <li>Projects under a public hold.</li>
        <li>Accounts under a participation ban.</li>
        <li>
          The founders' accounts (<code>lalalune</code>,{" "}
          <code>drew-dot-com</code>), administrators and moderators. They can
          never receive referral tokens.
        </li>
      </ul>

      <h2>How tokens are distributed</h2>
      <ul>
        <li>
          After each closed UTC month, Slop Cash publishes a public file with
          every referrer's running total. Anyone can recompute it from the
          public payment record.
        </li>
        <li>
          A fingerprint of that file (a Merkle root) is posted to the referral
          contract.
        </li>
        <li>
          Referrers claim their own tokens from the contract with the Robinhood
          Chain wallet registered on their slop.cash account. Slop Cash sends no
          tokens to anyone.
        </li>
        <li>
          A referrer without a registered wallet keeps their total, and it
          carries into later files.
        </li>
        <li>Claimed tokens cannot be taken back.</li>
      </ul>

      <h2>The contract</h2>
      <ul>
        <li>
          Address on Robinhood Chain:{" "}
          <ExternalLink
            className="font-mono text-xs break-all"
            href="https://robin.etherscan.io/address/0x6A24E993E59cbA950C6F91A964BEF2A5F91227CC"
          >
            0x6A24E993E59cbA950C6F91A964BEF2A5F91227CC
          </ExternalLink>
          . Source:{" "}
          <ExternalLink href="https://github.com/SlopDotCash/slopdotcash/blob/main/packages/contracts/evm/src/ReferralDistributor.sol">
            ReferralDistributor.sol
          </ExternalLink>
          . It is not upgradeable and can hold and pay out only SLOP.
        </li>
        <li>
          It has had an AI-assisted internal review. It has not had an
          independent audit.
        </li>
        <li>
          Owner:{" "}
          <span className="font-mono text-xs break-all">
            0xbCA4736F59d03F07cFac9415A5936fECb06b2eA7
          </span>
          , the Slop Cash S.P. operating wallet. The owner can pause the
          contract, replace the address allowed to post monthly files, cancel
          the most recent file before anyone has claimed from it, and, only
          after 365 days with no active file, withdraw the remaining balance. If
          that withdrawal is ever used, the balance goes back to the treasury at{" "}
          <span className="font-mono text-xs break-all">
            0x96028De971a9D37404F5030F6284b40640E2D1a2
          </span>
          .
        </li>
        <li>
          Posting address: none usable today. It is set to the unusable address{" "}
          <span className="font-mono text-xs break-all">
            0x000000000000000000000000000000000000dEaD
          </span>{" "}
          until the program is activated.
        </li>
      </ul>

      <h2>Risks</h2>
      <ul>
        <li>
          Whoever controls the posting address could post a false file and claim
          up to the contract's balance before the owner reacts. There is no
          built-in waiting period. The defences are an independent watcher on
          the contract, the owner's pause, and keeping the posting key separate
          from the owner key.
        </li>
        <li>
          The owner can replace the poster, so the owner key is the root of
          trust for these tokens.
        </li>
        <li>
          If referred projects pay out less than the pool covers, the remainder
          stays in the contract until the owner's 365-day withdrawal becomes
          available.
        </li>
      </ul>

      <h2>Changes</h2>
      <p>
        If the terms change, this page is updated first and the date at the top
        changes. Changes apply only to later payouts and later Slopbot repos.
      </p>

      <h2>Contact</h2>
      <p>
        Questions: <a href="mailto:hello@slop.cash">hello@slop.cash</a>.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/">slop.cash</a> ·{" "}
      <a href="/record">Slop Cash live record</a> ·{" "}
      <a href="/receipts">Receipts</a> ·{" "}
      <ExternalLink href="https://app.umia.finance/p/slop-cash">
        SLOP on Umia
      </ExternalLink>
    </>
  ),
};
