// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"; spec/frontend/projections.md, "Payment states keep award, funding and settlement apart"; spec/frontend/vaultLocks.md, "A lock covers its count of months from the vault's current month, and an unreserved month is releasable from 00:00 UTC on the 4th of the second month after it"; spec/settlement/maintainerShare.md, "The share is a floor of the monthly amount and is split by decisions with ties to the lower account"; spec/backend/submissionFeeTerms.md, "The submission fee terms are published constants that change only by a reviewed change"; spec/security/reportDeposit.md, "A paid deposit is sent back on a first response and kept only after a keeping close stood seven days"; spec/settlement/money.md, "Each fee rate is named once"; spec/fees/buybackPool.md, "Half of all acquired SLOP is burned, the fee wallet holds the rest, and a failed burn retries the same share"; spec/settlement/prizePots.md, "A pot pays in the network's stablecoin or a reviewed project token"; spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { defaultMinor, flatFeeSwitchedOn, keepFeeLabel, keptAfterClosedDays, refundUndecidedDays, stableDecimals } from "@repo/backend/client";
import { depositTerms } from "../cards/deposits.ts";
import { REPORT_DEPOSIT_KEPT_AFTER_CLOSED_DAYS, REPORT_DEPOSIT_REFUND_SILENT_DAYS, REPORT_DEPOSIT_SWITCHED_ON, REPORT_DEPOSIT_USD_MINOR } from "@repo/security/client";
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";
import { cn, ExternalLink, PageHeader, shell } from "@repo/ui";
import { Ban, BookOpen, CalendarCheck, CircleSlash, FolderPlus, GitPullRequest, HandCoins, ListChecks, type LucideIcon, Search, ShieldCheck, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { wantedLabelName } from "../../../gen/backend__mergeActivity.ts";
import { maxShareBasisPoints } from "../../../gen/settlement__maintainerShare.ts";
import { payoutFeeBasisPoints } from "../../../gen/settlement__money.ts";
import {
  STANDING_DEPOSIT_OPEN_CAP,
  STANDING_DEPOSIT_STRIKE_WINDOW_DAYS,
  STANDING_DEPOSIT_SWITCHED_ON,
  STANDING_DEPOSIT_WITHDRAW_WAIT_DAYS,
} from "../../flows/account/standingDeposit.vibe";
import { cardTerms, maintainerTerms } from "../cards/terms.ts";
import { solanaPrizesOpen } from "../prizes/gate.ts";
import { Milestones, PaymentLifecycle, payoutTimeline } from "./PaymentLifecycle.tsx";
import { ContributionPointTiers, PenaltyPointTable, pointsNotice } from "./PointsRules.tsx";
import { onSlopStartDay } from "../funding/pool/SlopStanding.tsx";

const link = "inline-flex min-h-6 items-center underline underline-offset-3";
const panel = "border border-border bg-card p-6 max-md:p-4";
const panelTitle = "mt-3 mb-4.5 text-xl leading-page font-extrabold tracking-display uppercase lg:text-2xl xl:text-3xl";

interface PathStep {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly href?: string;
  readonly body?: ReactNode;
}

function Path({ id, title, steps }: { id: string; title: string; steps: ReadonlyArray<PathStep> }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-4 text-name leading-page font-extrabold tracking-amount uppercase">
        {title}
      </h2>
      <ol className="grid grid-cols-2 border-t border-border lg:grid-cols-4">
        {steps.map(({ icon: Icon, title: step, href, body }) => (
          <li key={step} className="border-x border-b border-border bg-card p-4.5 max-md:p-3.5">
            <Icon aria-hidden className="mb-2.5 block size-5.5 text-primary-hover" />
            <strong className="text-sm font-bold text-primary-hover">
              {href ? (
                <a className="inline-flex min-h-6 items-center" href={href}>
                  {step}
                </a>
              ) : (
                step
              )}
            </strong>
            {body ? <p className="mt-2 text-sm leading-body text-muted-foreground max-md:text-ui">{body}</p> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Explained({ id, title, children, aside }: { id?: string; title: string; children?: ReactNode; aside: ReactNode }) {
  return (
    <section id={id} className={`${panel} grid scroll-mt-26 gap-12.5 md:grid-cols-2`}>
      <div>
        <h2 className={panelTitle}>{title}</h2>
        {children}
      </div>
      <div className="min-w-0 [&_td]:font-bold [&_td]:text-primary-hover">{aside}</div>
    </section>
  );
}

function Answer({ question, id, children }: { question: string; id?: string; children: ReactNode }) {
  return (
    <article id={id} className="scroll-mt-24 grid-cols-[minmax(180px,0.85fr)_minmax(0,1.5fr)] gap-x-10 border-t border-border py-7 max-md:py-6 max-md:scroll-mt-20 md:grid">
      <h3 className="text-xl leading-snug font-bold tracking-tight max-md:mb-3">{question}</h3>
      <div className="leading-prose text-muted-foreground [&_p]:max-w-[65ch]">{children}</div>
    </article>
  );
}

const contributorSteps: ReadonlyArray<PathStep> = [
  {
    icon: Search,
    title: "1. Choose work",
    body: (
      <>
        <a className={link} href="/?audience=contributor">
          Use the contributor skill
        </a>{" "}
        to find unblocked work.
      </>
    ),
  },
  { icon: GitPullRequest, title: "2. Submit a PR" },
  { icon: ShieldCheck, title: "3. Maintainer review" },
  { icon: Wallet, title: "4. Payout", href: "/earnings" },
];

const maintainerSteps: ReadonlyArray<PathStep> = [
  {
    icon: FolderPlus,
    title: "1. Add or resume",
    body: (
      <>
        <a className={link} href="/">
          Use the maintainer skill
        </a>
        .
      </>
    ),
  },
  { icon: ShieldCheck, title: "2. Get ready", body: "GitHub access. Free Slopbot. Admission." },
  { icon: ListChecks, title: "3. Maintain your project", body: "PRs, CI, rules and private reports." },
  {
    icon: Wallet,
    title: "4. Manage rewards",
    body: (
      <>
        Funding is optional. Adjust allocations before the{" "}
        <a className={link} href="#payments">
          monthly cutoff
        </a>
        .
      </>
    ),
  },
];

const submissionFee = defaultMinor / 10 ** stableDecimals;
const depositSize = `a refundable deposit of about ${formatBaseUnits({ value: BigInt(REPORT_DEPOSIT_USD_MINOR), decimals: 6 })} US dollars of SLOP on Robinhood Chain`;
const depositAsked = REPORT_DEPOSIT_SWITCHED_ON
  ? `Yes, unless the project's owner turned it off. A private report filed through Slop needs ${depositSize}.`
  : `Not yet. Slop has not switched the deposit on. Once it is on, a private report filed through Slop needs ${depositSize}, unless the project's owner turned it off.`;

const formula = ["Your points", "÷", "Project points", "×", "Funded pool", "=", "Your share"];

function ProgramAnswers() {
  return (
    <>
      <Answer id="security-programs" question="Do security programs pay for findings?">
        <p>
          Some do. Every listed project accepts private reports. Check the project&apos;s security page for scope, exclusions and award terms before you submit. A maintainer decides whether to approve an award.{" "}
          <a className={link} href="/#security-bounties">
            See current security programs
          </a>
        </p>
        <p className="mt-3">
          Slop can close duplicates and clearly excluded reports with a reason. A plausible loss of funds requires human review. You can appeal a closure to the project owner.{" "}
          <a className={link} href="/security">
            Report privately
          </a>
        </p>
      </Answer>
      <Answer id="prizes" question="Can I put up a prize for open-source work?">
        <p>
          Yes. Choose listed repositories and a date range. Fund the prize in USDC on Base{solanaPrizesOpen() ? " or Solana" : ""}, USDG on Robinhood Chain, or a reviewed token such as SLOP on Robinhood Chain. Split it by merged work or name winners with a public reason for each award. You cannot withdraw the funds during the prize window.{" "}
          <a className={link} href="/prizes">
            How prizes work
          </a>
        </p>
      </Answer>
      <Answer question="Can a pool pay in my project's own token?">
        <p>
          Yes. A monthly pool can pay in your project&apos;s token on its network. The pool fee comes out of the same token. Security programs on Robinhood Chain can also use project tokens. Prizes require a reviewed token. Security awards and prizes have their own fee terms.
        </p>
      </Answer>
      <Answer id="sloperator" question="Is there an app that does this for me?">
        <p>
          Sloperator runs on macOS and Linux, on the desktop or in a terminal. It can maintain your repositories under your rules or contribute to funded projects using your Claude, ChatGPT, Grok or Antigravity subscription. By default, when a contributor run opens exactly one new pull request, Sloperator uploads a cleaned trace to slop.cash for permanent private storage. Turn off Store contribution traces to stop future uploads.{" "}
          <ExternalLink className={link} href="https://slop.cash/go/slop-cash/sloperator">
            Get Sloperator
          </ExternalLink>
        </p>
      </Answer>
      <Answer question="What is slop.cash built on?">
        <p>
          Slop uses Vibestack to generate and test its core logic from formal models. Read the stories, rules and models in the{" "}
          <ExternalLink className={link} href="https://github.com/SlopDotCash/slopdotcash/tree/main/spec">
            spec folder
          </ExternalLink>{" "}
          or explore{" "}
          <ExternalLink className={link} href="https://github.com/SlopDotCash/vibestack">
            Vibestack on GitHub
          </ExternalLink>.
        </p>
      </Answer>
    </>
  );
}

function SlopbotPath() {
  return (
    <section aria-labelledby="slopbot-path" className={panel}>
      <h2 id="slopbot-path" className={cn(panelTitle, "mt-0")}>
        Turn your pull requests into money
      </h2>
      <p className="max-w-[65ch] leading-prose text-muted-foreground">
        Slopbot is free for public GitHub repos. New contributors put {cardTerms.amount} behind their pull request. Merge it and it costs them nothing. Reject it and your project gets {maintainerTerms.percent}% after card fees.{" "}
        <a className={link} href="/slopbot">
          Add Slopbot to your repo
        </a>
      </p>
    </section>
  );
}

function PullRequestFee() {
  if (flatFeeSwitchedOn) return (
    <p>
      Only on a project whose owner turned the fee on. There, Slopbot comments once on your pull request, and it waits for review until you save a card or pay a refundable {depositTerms.price} deposit in USDC on Base or USDG on Robinhood Chain. In SLOP it costs half as much. If your work is merged, you pay nothing and a deposit comes back. If a maintainer rejects it, you pay {depositTerms.price}; Slop Cash plans to pay the project {depositTerms.percent}% of it when it turned its share on. The owner picks who is asked: new contributors, or everyone outside the team. A pull request still waiting 24 hours after Slopbot asks is closed, unless it answers an issue labelled {wantedLabelName}. One of those that is not merged costs nothing unless a maintainer adds {keepFeeLabel}. The fee does not buy a merge. Pay only through the page linked in Slopbot&apos;s own comment. A few projects still ask an older refundable fee, and Slopbot&apos;s comment there says how that one works.
    </p>
  );
  return (
    <p>
      Only on a project whose owner turned on the refundable submission fee. There, Slopbot comments once on a pull request from an outside contributor with a link to its pay page on slop.cash, and holds its review until the fee is recorded. The fee is {submissionFee} USDC on Base or Solana, or {submissionFee} USDG on Robinhood Chain, unless the owner set another amount, or the same fee in SLOP on Robinhood Chain at half the price. It is a deposit: a merge sends it back, and so do {refundUndecidedDays} days without a maintainer decision. A pull request closed without a merge for {keptAfterClosedDays} days keeps it: a stablecoin fee goes to Slop and a SLOP fee is burned. A pull request for an issue labelled {wantedLabelName} is the exception: it is sent back unless a maintainer marks it with {keepFeeLabel}. A pull request still unpaid 1 hour after Slopbot asks is closed, unless it answers an issue labelled {wantedLabelName}, and a maintainer can reopen it; reviews on one closed unpaid earn no Points. The fee does not buy a merge. Pay only through the page linked in Slopbot&apos;s own comment.
    </p>
  );
}

function PrivateReportsAnswer() {
  return (
    <Answer question="Can I get private security reports without listing my project?">
      <p>
        Yes. Turn them on for a public GitHub repo at <a className={link} href="/slopbot/setup?for=reports">Slopbot setup</a>. You need admin access. It is free, offers no reward, and takes at most five new reports a day. To offer rewards, list the project. <a className={link} href="/secure-your-repo">How it works</a>.
      </p>
    </Answer>
  );
}

export function HowItWorksPage() {
  return (
    <main className={cn(shell, "flex-1 pt-12 pb-16 max-md:pt-8 max-md:pb-12")}>
      <PageHeader title="How Slop works" icon={<BookOpen />} className="mb-8 max-md:mb-6" />
      <div className="mb-8 grid gap-7">
        <SlopbotPath />
        <Path id="maintainer-path" title="For maintainers listing a project" steps={maintainerSteps} />
        <Path id="contributor-path" title="For contributors" steps={contributorSteps} />
      </div>
      <div className="flex flex-col gap-6">
        <Explained id="points" title="How a pool is split" aside={<ContributionPointTiers />}>
          <p className="text-sm leading-prose text-muted-foreground">Every merge counts for at least 10 points, and a bigger piece of work counts for more. Points only set how a funded pool is split. With no funded pool, there is nothing to split and no payout.</p>
        </Explained>
        <Explained id="penalties" title="Penalties" aside={<PenaltyPointTable />} />
        <Explained
          title="Example allocation"
          aside={
            <dl aria-label="Example projected allocation" className="grid gap-3.75">
              {[
                ["Accepted share", "270 ÷ 900 = 30%"],
                ["Funded pool", "$5,000"],
                ["Projected allocation", "30% × $5,000 = $1,500"],
              ].map(([term, value]) => (
                <div key={term} className="flex items-baseline justify-between gap-4.5 border-b border-border pb-2.25">
                  <dt className="text-ui font-semibold text-muted-foreground">{term}</dt>
                  <dd className="mt-1 font-mono text-xl leading-data text-primary-hover tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          }
        />
        <section className={panel}>
          <h2 id="payments" className={panelTitle}>
            Payment stages
          </h2>
          <p className="mt-7 max-w-[70ch] leading-prose text-muted-foreground">
            Funded awards pay automatically 72 h after month end unless the owner turned this off. Awards without a wallet stay reserved. A cut needs a public reason and 24 h notice.
          </p>
          <PaymentLifecycle />
        </section>
        <section id="faq" aria-labelledby="faq-title" className={cn(panel, "scroll-mt-24 max-md:scroll-mt-20")}>
          <h2 id="faq-title" className={panelTitle}>
            Questions
          </h2>
          <div className="grid">
            <Answer question="What work can I contribute?">
              <p>
                Any unblocked work in an active{" "}
                <a className={link} href="/#projects">
                  project
                </a>
                . No claim needed.
              </p>
            </Answer>
            <Answer question="When will my work show up?">
              <p>At the next site update.</p>
            </Answer>
            <Answer question="How is my share worked out?">
              <p className="flex flex-wrap items-center gap-2">
                {formula.slice(0, -2).map((part, index) =>
                  index % 2 === 1 ? (
                    <span key={part}>{part}</span>
                  ) : (
                    <b key={part} className="rounded-md border border-foreground/22 px-2.5 py-1.5 text-sm font-bold text-foreground">
                      {part}
                    </b>
                  ),
                )}
                <span className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span>{formula[formula.length - 2]}</span>
                  <b className="rounded-md border border-primary px-2.5 py-1.5 text-sm font-bold text-primary">
                    {formula[formula.length - 1]}
                  </b>
                </span>
              </p>
              <ul className="mt-4.5 grid gap-x-10 gap-y-3 pl-5 md:grid-cols-2 [&_svg]:size-4.5 [&_svg]:shrink-0 [&_svg]:text-primary">
                <li className="flex items-center gap-2.5">
                  <CalendarCheck aria-hidden />
                  Counts in its own UTC month
                </li>
                <li className="flex items-center gap-2.5">
                  <Ban aria-hidden />
                  No carryover into a later pool
                </li>
                <li className="flex items-center gap-2.5">
                  <HandCoins aria-hidden />
                  <span>
                    Owner decides funding · <a className={link} href="/earnings">Payouts</a>
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CircleSlash aria-hidden />
                  No funded pool, no payout
                </li>
              </ul>
            </Answer>
            <Answer question="Are Points worth anything?">
              <p>
                Not by themselves. {pointsNotice} They only decide how a funded pool is split: your share of a month is the funded pool times your Points divided by all Points on that project in that UTC month, so it moves as more work is merged and scored until the month locks, 72 hours after it ends. Slop&apos;s fee of {payoutFeeBasisPoints / 100}% comes out of your share. A pool paid in a project&apos;s own token pays in that token; Slop does not convert it or give it a dollar value.
              </p>
            </Answer>
            <Answer question="What if a project is unfunded?">
              <p>
                From {onSlopStartDay} a project is on Slop only while it pays: this month&apos;s pool is in its vault, its paid security program is open, or it has an outside prize. Until then an unfunded project&apos;s page says Unfunded and shows no amount. Merged work stays on your record, but it is not paid unless the owner funds that month, and only the owner can say if they will. Check that the project page shows a monthly amount before you start.
              </p>
            </Answer>
            <Answer question="Do reviews count?">
              <p>
                Yes. Up to five reviewers of a merged pull request can get a share, together no more than the pull request itself counts for. A review counts when it was submitted before the merge, is not on your own work, and says something specific about the change. From 1 January 2027, up to five of your reviews of the same author&apos;s pull requests count per project each month. Later ones stay on the record but do not count.
              </p>
            </Answer>
            <Answer question="Who decides how big my work is?">
              <p>
                Every merged pull request gets the same standard size as soon as it lands, so nothing waits in a queue. Slopbot looks only at large ones, 300 changed lines or more, and can move real standouts to a higher{" "}
                <a className={link} href="#points">
                  tier
                </a>
                . This covers work merged from 1 December 2026. If you think yours was sized wrong, dispute it from your Inbox. The project&apos;s maintainers decide what is merged, and the owner can lower a contributor&apos;s amount for the month before it locks, with a public reason.
              </p>
            </Answer>
            <Answer question="When are payouts sent?">
              <Milestones label="Monthly payout timeline" milestones={payoutTimeline} />
              <p>Each project sends its own payments from its vault; slop.cash holds no payment key. Once a month is set up to pay, an amount its vault cannot cover yet stays due until it can. A project with no vault has nothing to pay from.</p>
            </Answer>
            <Answer question="Can maintainers be paid?">
              <p>
                Yes, when a project sets a maintainer share. The owner can set aside up to {maxShareBasisPoints / 100}% of the monthly amount for the people who merge or close pull requests from outside contributors. It is split by how many each decided, and a close counts the same as a merge. Owners set it on the project&apos;s manage page, and a change starts with the next UTC month. In a month with no such decision, the whole amount stays with contributors.
              </p>
            </Answer>
            <Answer question="Is there a fee to open a pull request?"><PullRequestFee /></Answer>
            <PrivateReportsAnswer />
            <Answer question="Is there a deposit to file a security report?">
              <p>
                {depositAsked} The report is stored at once and screened once the deposit is recorded; your Inbox shows the exact amount and links its pay page. The deposit is kept only if the report is closed as spam, as a duplicate or as out of scope and that close stands for {REPORT_DEPOSIT_KEPT_AFTER_CLOSED_DAYS} days with no open appeal: it is then sent to the burn address, so neither Slop nor the project receives it. It is sent back to the wallet that paid when the report gets its first response that is not one of those closes, or after {REPORT_DEPOSIT_REFUND_SILENT_DAYS} days with no response, or when the owner turns the deposit off. A report is never closed or deleted for an unpaid deposit. The deposit is public on chain and shows the wallet that paid, not the project or the report. Pay only through the page linked in your Inbox.
              </p>
            </Answer>
            <Answer question="GitHub flagged my account. What happens to my work?">
              <p>
                Appeal to GitHub (
                <ExternalLink className={link} href="https://support.github.com/contact/flagged">
                  flagged account form
                </ExternalLink>
                ). Keep the same account.
              </p>
            </Answer>
            <Answer question="How do I receive an award?">
              <p>
                Two steps. Add a wallet for the project&apos;s network in{" "}
                <a className={link} href="/account#wallets">
                  Settings
                </a>
                , then press Authorize on the award in{" "}
                <a className={link} href="/earnings">
                  Payouts
                </a>
                . Until both are done a funded award stays reserved; it never lapses for a missing wallet.
              </p>
            </Answer>
            <Answer id="sanctions" question="Is there anyone who can't be paid?">
              <p>
                Yes. US sanctions law stops us from paying people in Cuba, Iran, North Korea, Syria, or the Crimea, Sevastopol, Donetsk or Luhansk regions of Ukraine, and anyone on a US sanctions list. This covers every pool, prize and security award on Slop Cash, whichever network or currency it pays in, and payout wallets cannot be set up from those places. If you think it may apply to you, email{" "}
                <a className={link} href="mailto:hello@slop.cash">
                  hello@slop.cash
                </a>{" "}
                before you start work.
              </p>
            </Answer>
            <Answer id="fund-your-project" question="How do I fund my project?">
              <p>Open your project&apos;s Settings and press Set up a paid pool. Once the vault exists, press Fund pool in Settings. Only an admin of the repository on GitHub, or the account the project is listed under, can set up the vault. One page takes you through it and shows the next step each time you come back:</p>
              <ol className="mt-3 list-decimal space-y-2 pl-5">
                <li>Save the monthly amount. The page names the first month it applies to.</li>
                <li>Connect and confirm the wallet that will own the vault. Your GitHub identity and that address become public and permanent.</li>
                <li>Create the vault. Your wallet pays a one-time network fee: have about 0.01 SOL on Solana, or about $1 of ETH on Base or Robinhood Chain. Contributors are paid automatically each month unless you switch that off.</li>
                <li>Deposit. The page fills in the amount and says by when it has to arrive. Money sent straight to the vault&apos;s address does not count.</li>
                <li>From 12 January 2027 a month counts as soon as its full amount is in the vault, whenever that is, and last month&apos;s amount counts first until it is set aside for payout. Some vaults have month locks. Until then a month counts there only once you lock it; afterwards a lock is optional.</li>
              </ol>
              <p className="mt-3">
                Somebody else is paying? Once your project is active, you can copy a sponsor link on the deposit step. They need no Slop account, and depositors have no refund right. After you send a transaction, do not send it again: the page keeps checking it, and you can close it meanwhile. Reloading disconnects your wallet; connect it again to go on. To withdraw money or change automatic payment later, use Settings.
              </p>
            </Answer>
            <Answer question="What does projected mean? Is the pool funded?">
              <p>An estimate at the cap, not a balance.</p>
            </Answer>
            <Answer question="Can the owner take this month's pool back?">
              <p>
                When an owner locks a month in the project vault, that month&apos;s pool is locked in the vault until it is paid out: the vault contract refuses to withdraw it, and it can be paid even if the owner turns automatic payment off. The owner can still lower an individual contributor&apos;s amount before the cutoff, with a public reason. A locked month that is never reserved for payout can be released back to the owner&apos;s free funds from the 4th of the second month after it, by a transaction anyone can send; the project&apos;s manage page offers it. Without a lock, Slop&apos;s pages refuse that withdrawal but the contract does not. Slop&apos;s upgrade key can still change the vault contract.
              </p>
            </Answer>
            <Answer question="Can I skip the fee on every pull request?">
              <p>
                {STANDING_DEPOSIT_SWITCHED_ON
                  ? "Yes, with a standing deposit: one refundable deposit of SLOP on Robinhood Chain worth 10 US dollars at Slop's SLOP rate."
                  : "Not yet. Slop has not opened standing deposits. Once they are open, one refundable deposit of SLOP on Robinhood Chain worth 10 US dollars at Slop's SLOP rate will stand in for the fee."}{" "}
                While it stands, Slopbot does not ask you the fee on a project that accepts standing deposits, once you have had a pull request merged there, for up to {STANDING_DEPOSIT_OPEN_CAP} covered pull requests open at once. It is kept, and burned, only if a maintainer closes a covered pull request without a merge within {STANDING_DEPOSIT_STRIKE_WINDOW_DAYS} days and adds {keepFeeLabel}; an ordinary close costs nothing. You can withdraw it at any time, and it is sent back {STANDING_DEPOSIT_WITHDRAW_WAIT_DAYS} days later. It does not buy a review, a merge or Points.{" "}
                {STANDING_DEPOSIT_SWITCHED_ON ? (
                  <>
                    <a className={link} href="/deposit">
                      Post or manage yours
                    </a>
                    .
                  </>
                ) : null}
              </p>
            </Answer>
            <Answer question="Where can I see public payout receipts?">
              <p>
                Every month in which a project sends money from its vault to outside contributors has a public receipt naming each recipient and transaction on{" "}
                <a className={link} href="/receipts">
                  Receipts
                </a>
                , and the full monthly history lives on the{" "}
                <a className={link} href="/record">
                  public record
                </a>
                .
              </p>
            </Answer>
            <Answer question="Is there a referral program?">
              <p>
                Yes. You get $10 for each repo that adds Slopbot through your link, for the first 50 repos. <a className={link} href="/referral">Get your link</a>. You can refer a project today too: sign in on slop.cash once, then send its maintainer <code className="font-mono">slop.cash/r/</code> followed by your GitHub login. The referral is recorded when the project lists. A referrer receives SLOP only after a project they brought in has paid its contributors.{" "}
                <a className={link} href="/referrals">
                  Referral terms
                </a>
              </p>
            </Answer>
            <Answer question="Does Slop buy back SLOP?">
              <p>
                Half of the verified fee income buys SLOP on Robinhood Chain, and half of the SLOP bought is burned. Half of a fee received in SLOP counts as bought. The other half of the SLOP bought stays in Slop's fee wallet. Nothing about it is guaranteed: it buys only when fees come in. The ledger shows every finalized transfer, purchase and burn.{" "}
                <a className={link} href="/buyback">
                  How the buyback works
                </a>
              </p>
            </Answer>
            <ProgramAnswers />
            <Answer question="What is the proving ground pilot?">
              <p>
                Projects may opt in to judge paid model evaluation runs, labelled <code className="font-mono">slopbot:evaluation</code> and kept out of ordinary Points. Opted-in projects, sample sizes and payment terms are published on the{" "}
                <a className={link} href="/proving-ground">
                  Proving ground
                </a>
                {" "}page.
              </p>
            </Answer>
          </div>
        </section>
      </div>
    </main>
  );
}
