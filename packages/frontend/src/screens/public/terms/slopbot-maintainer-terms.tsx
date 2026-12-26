// spec/cards/payouts.md, "Payouts have their own switch, and recording sends nothing"; spec/cards/shares.md, "Story: Record a project's share of a rejection its contributor paid for"; spec/slopbot/cardPages.md, "Setup shows whether a repository earns, and its admin turns the share on"
import { depositTerms } from "../../cards/deposits.ts";
import { blockedPlaces, cardPayoutsStarted, cardTerms, maintainerTerms } from "../../cards/terms.ts";
import type { TermsPage } from "./terms.ts";

const { exactAmount, help, oldAmount, page, payer } = cardTerms;
const { leastPayout, monthlyCap, pauseDays, percent, settleDays, version, waitDays } = maintainerTerms;

const barred = (
  <>
    <h2>Who can&apos;t be paid</h2>
    <p>
      US sanctions law stops {payer} and Slop Cash from paying anyone in{" "}
      {blockedPlaces}, and anyone the US government lists. A share or a wallet
      is refused to anyone that law bars us from paying. By accepting these
      terms, you confirm that this is not you.
    </p>
  </>
);

const tax = (
  <>
    <h2>Tax details</h2>
    <p>
      Before the first card payout, the person or company being paid has to give
      us a tax form. It is a W-9 for someone taxed in the United States and
      usually a W-8 for anyone else. We can&apos;t pay until it is on file, and
      one that expires has to be renewed. Email{" "}
      <a href={`mailto:${help}`}>{help}</a> and we&apos;ll send the right one,
      with how to return it. Don&apos;t email the filled-in form or any tax
      number. We don&apos;t give tax advice.
    </p>
    <p>
      For a payout by any other route, we may also ask for tax details first.
    </p>
  </>
);

export const slopbotMaintainerTerms = (deposits: boolean): TermsPage => ({
  title: "Maintainer terms for Slopbot",
  stamp: `Terms version ${version}`,
  status: (
    <p className="text-base">
      <strong>
        When a contributor pays for a rejected pull request, your project can
        get part of it.{" "}
        {cardPayoutsStarted ? (
          <>We pay card shares each month.</>
        ) : (
          <>
            Payouts have not started yet.
            {deposits
              ? " That is so for cards and for stablecoin deposits."
              : null}{" "}
            Until they do, we record what each project gets.
          </>
        )}
      </strong>
    </p>
  ),
  body: (
    <>
      <h2>Who provides this</h2>
      <p>
        {payer} provides the card service for Slopbot under license from Slop
        Cash. In these terms, {payer} is &quot;we&quot;. {payer}{" "}
        {cardPayoutsStarted ? "makes the payouts." : "will make the payouts once they start."}
      </p>
      <p>Slopbot stays free for you, with or without a share.</p>

      <h2>Turning it on</h2>
      <p>
        Someone with admin access to the repository accepts these terms on the{" "}
        <a href="/slopbot/setup">setup page</a>. We record the version, who
        accepted it and when.
      </p>
      <p>
        The repository has to be at least 6 months old, with merged work from 3
        outside people. Its owner, members, collaborators and bots don&apos;t
        count.
      </p>

      <h2>What your project gets</h2>
      <p>
        Your project gets {percent}% of what is left of a {exactAmount} charge
        after Stripe&apos;s fee. We round it down to a cent. For example, if
        Stripe takes US$0.45, your project gets US$3.41. Slop Cash keeps the
        rest.
      </p>
      <p>
        A project can get at most {`US$${monthlyCap / 100}`} a month, by the UTC
        month of each charge. The share that reaches the limit is cut to fit.
        Later charges that month add nothing, unless a cancelled share makes
        room.
      </p>
      <p>
        A merged pull request costs the contributor nothing, so there is nothing
        to share.
      </p>

      <h2>When a charge adds nothing</h2>
      <ul>
        <li>
          Slopbot&apos;s comment did not tell the contributor that the project
          gets part. That includes every pull request it asked about before you
          turned the share on.
        </li>
        <li>The contributor paid the earlier price of {oldAmount}.</li>
        <li>
          The contributor used a card with Slopbot that was also used by the
          person who closed the pull request, or by the admin who accepted these
          terms.
        </li>
        <li>
          New shares are paused, or your project reached its limit that month.
        </li>
        <li>Stripe&apos;s fee leaves nothing to share.</li>
      </ul>

      <h2>The wait, and cancelled shares</h2>
      <p>
        Each share waits {waitDays} days from its charge. After that, the setup
        page shows it as ready.
      </p>
      <p>
        A share is cancelled if its charge is refunded or disputed, if the
        contributor&apos;s bank asks us about the charge, if the contributor asks
        for a refund they are due, or if the rejection no longer stands, for
        example because you waive it or merge the work later. That can happen
        after the {waitDays} days too. A cancelled share does not come back. If
        any of this happens before a share is recorded, the charge adds nothing.
      </p>

      <h2>Pauses</h2>
      <p>
        Two disputed charges in {pauseDays} days pause new shares. Charges made
        during a pause add nothing. The pause ends by itself, and the setup page
        shows when. If you think it is wrong, email us.
      </p>

      <h2>Payouts</h2>
      <p>
        {cardPayoutsStarted
          ? "This is how payouts work:"
          : "Payouts have not started yet, and we have no start date to give you. This is how they will work:"}
      </p>
      <ul>
        <li>
          Someone with admin access names one GitHub account to be paid. Only
          that person can add bank details, on a page run by Stripe, our payment
          provider. Stripe or we may ask for more. They can be paid as a person
          or as a company. Stripe keeps the details under{" "}
          <a href="https://stripe.com/privacy">its own privacy policy</a>. We
          never see the bank account.
        </li>
        <li>
          We pay on the 1st of each month, UTC, once your project&apos;s ready
          shares come to US{leastPayout} or more. Smaller amounts roll over. We
          pay our own fees for the transfer, so they don&apos;t come out of your
          part.
        </li>
        <li>
          We send US dollars, and Stripe changes them into the currency of your
          bank account. In Switzerland, the Czech Republic, Iceland and
          Liechtenstein it arrives in euros.
        </li>
        <li>
          Before each payout we check the payee&apos;s name against the US
          Treasury&apos;s sanctions list. If a name looks alike, the payout waits
          until a person has looked.
        </li>
        <li>
          A payout can fail or come back from the bank. Then the money is there
          for the next one.
        </li>
        <li>
          If a share is cancelled after it was paid, it comes out of your
          project&apos;s later shares. We never ask you to send money back.
        </li>
        <li>
          Changing who is paid, or their bank details, makes payouts wait{" "}
          {settleDays} days. The setup page shows who is named and when the wait
          ends to everyone who can write to the repository.
        </li>
        <li>
          Two disputed charges in {pauseDays} days pause payouts as well as new
          shares.
        </li>
        <li>
          If nobody has signed up to be paid, your project&apos;s shares are
          kept while Slopbot is on, and for 12 months after it is turned off.
        </li>
      </ul>

      <h2>{cardPayoutsStarted ? "Where we pay" : "Where we plan to pay"}</h2>
      <p>
        At first, we {cardPayoutsStarted ? "pay" : "plan to pay"} people and companies in the United States,
        Canada, the United Kingdom, the European Economic Area and Switzerland.
        We have no plan yet for other places. If you are somewhere else, your
        project&apos;s shares are kept in the same way.
      </p>

      {barred}

      {tax}

      <h2>What contributors see</h2>
      <p>
        Slopbot counts the decided pull requests whose contributor saved a card
        {deposits ? " or paid a deposit" : null}.
        From five on, someone who is asked for a card sees how many of your last
        20 were merged. If you waive the charge after rejecting a pull request, it still counts as not merged, unless you merge it later.
      </p>
      <p>
        You can waive a charge, and we refund it if it was already made, unless
        the contributor has disputed it.
      </p>

      {deposits ? (
        <>
          <h2>Stablecoin deposits</h2>
          <p>
            A contributor can pay a refundable {depositTerms.price} deposit in
            USDC on Base or USDG on Robinhood Chain instead of saving a card.
            Slop Cash provides this. {payer} does not, and has no part in it.
            This section is between you and Slop Cash only. The <a href={depositTerms.page}>deposit terms</a> say
            what contributors agree to.
          </p>
          <ul>
            <li>
              When a deposit is kept, your project gets{" "}
              {depositTerms.projectPart}, which is {depositTerms.percent}% of it.
              It is a fee Slop Cash pays for your project&apos;s review work, from
              its own money. It is not the contributor&apos;s money held for you.
            </li>
            <li>
              Slop Cash plans to pay it each month to the wallet you set. Those
              payouts have not started yet, and there is no start date. Until
              then it is recorded, with no {waitDays}-day wait.
            </li>
            <li>
              A few requests from 25 and 26 December 2026 name your
              project&apos;s wallet instead. For those the contract pays your
              part to that wallet by itself when the deposit is kept.
            </li>
            <li>
              Your share has to be on, and someone with admin access has to set
              the wallet on the <a href="/slopbot/setup">setup page</a>. Without
              a wallet, a kept deposit goes to Slop Cash.
            </li>
            <li>
              New requests stop offering your project a part at about{" "}
              {depositTerms.monthlyLimit} a month, counted apart from cards. Kept
              deposits and paid ones still waiting count. Requests that already
              offered a part keep it, so a month can go over.
            </li>
            <li>
              A wrong wallet address cannot be undone. Nobody can get the money
              back. The same address receives on both chains, so it must accept
              USDC on Base and USDG on Robinhood Chain.
            </li>
            <li>
              A new address applies to new requests. A request that already names
              your old address keeps it.
            </li>
            <li>
              A deposit is kept at least {depositTerms.noticeDays} days after the
              notice. Waive it before then. Once it is kept, neither you nor
              Slop Cash can give it back.
            </li>
            <li>
              A tool that closes pull requests with a maintainer&apos;s own
              account counts as that maintainer rejecting the work. Run it as a
              bot.
            </li>
            <li>
              If you don&apos;t decide within {depositTerms.undecidedDays} days
              of Slopbot&apos;s request, the deposit goes back. You can still
              reject the work after that, but it costs the contributor nothing
              and your project gets nothing.
            </li>
            <li>
              If the repository moves to another owner, the wallet is cleared.
            </li>
          </ul>
          <p>
            The contract cannot be changed. It has had an AI-assisted review, not
            an independent audit. You look after the wallet, its keys and any
            tax.
          </p>
        </>
      ) : null}

      <h2>If the repository changes</h2>
      <p>
        If it moves to another owner, the share turns off. An admin there has to
        accept these terms again. Shares that are waiting, and pull requests
        whose contributor was already told of a share, stay with the repository.
      </p>
      <p>
        If you turn Slopbot&apos;s card check off, nobody new is asked or
        charged. Charges already made can still add their share.
        {deposits
          ? " Deposits not yet kept go back to the contributors, and your project gets nothing from them."
          : null}
      </p>

      <h2>Changes to these terms</h2>
      <p>
        If these terms change, the version at the top changes. We keep a record
        of the version you accepted.
      </p>

      <h2>Contact</h2>
      <p>
        Email <a href={`mailto:${help}`}>{help}</a>. The{" "}
        <a href={page}>card terms</a> say what contributors agree to, and the{" "}
        <a href="/privacy">privacy policy</a> says what we keep and why.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/slopbot/setup">Set up Slopbot</a> ·{" "}
      <a href="/">slop.cash</a>
    </>
  ),
});
