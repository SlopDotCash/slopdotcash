// spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"; spec/slopbot/cardGate.md, "A close counts as a rejection only when someone with write access closed carded work that did not land"; spec/cards/charges.md, "Waived and landed work is refunded whatever the repository does now, and a first charge on request"; spec/cards/charges.md, "Every charge sends its receipt, and one that has no address for it waits"; spec/cards/places.md, "A payment is refused from a listed country or a listed region of Ukraine, and an unknown place is allowed"
import { flatFeeSwitchedOn } from "@repo/backend/client";
import { blockedPlaces, cardTerms, maintainerTerms } from "../../cards/terms.ts";
import type { TermsPage } from "./terms.ts";

const { amount, exactAmount, help, noticeDays, oldAmount, oldVersion, payer, refundDays, statement, version } = cardTerms;

export const slopbotTerms: TermsPage = {
  title: "Card terms for Slopbot",
  stamp: `Terms version ${version}`,
  status: (
    <p className="text-base">
      <strong>
        If your pull request is merged, you pay nothing. If a maintainer
        rejects it, you pay {amount} once, after at least {noticeDays} days&apos;
        notice.
      </strong>
    </p>
  ),
  body: (
    <>
      <h2>Who provides this service</h2>
      <p>
        {payer} provides the card service for Slopbot under license from Slop
        Cash. In these terms, {payer} is &quot;we&quot;. We make the charge.
        Your card statement should say {statement}. Stripe takes your card
        details and handles the payment.
      </p>
      <p>
        The project you contribute to does not charge you. The project may get
        part of the charge. The card page tells you when it does. So does
        Slopbot&apos;s comment on the pull request. Slop Cash keeps the rest,
        after Stripe&apos;s fee. The{" "}
        <a href={maintainerTerms.page}>maintainer terms</a> say what a project
        gets. Card income is not part of the SLOP buyback.
      </p>

      <h2>When you are asked for a card</h2>
      <p>
        Some public GitHub repositories ask new contributors{flatFeeSwitchedOn ? ", or everyone outside their team," : ""} to save a card
        before a maintainer reviews their pull request. You have 24 hours. After
        that, Slopbot closes the pull request. If you save a card within 30 days
        of being asked, Slopbot reopens it, unless a maintainer closed it.
      </p>
      <p>If you never save a card, you owe nothing.</p>
      <p>
        One saved card covers every pull request of yours that Slopbot asks
        about, in any repository, until you remove the card. Use your own card,
        or one you have permission to use.
      </p>

      <h2>Where we can&apos;t take a card</h2>
      <p>
        US sanctions law stops us from taking a payment from {blockedPlaces}. If
        you are there, you can&apos;t save a card. We also refuse a card that a
        bank in Cuba, Iran, North Korea or Syria issued, and never charge one
        saved earlier. You can ask the maintainer to trust your account instead.
      </p>

      <h2>What you pay</h2>
      <p>
        {exactAmount} for each rejected pull request. We add nothing to that.
        Your bank may add its own fees.
      </p>
      <p>
        If you saved your card under our earlier terms, version {oldVersion}, it
        stays at {oldAmount} until you accept these. A pull request that Slopbot
        asked about at {oldAmount} keeps that price too.
      </p>
      <p>A pull request is rejected when all of these are true:</p>
      <ul>
        <li>Slopbot asked about it and you saved a card.</li>
        <li>
          Someone with write access to the repository closed it without merging
          it.
        </li>
        <li>They closed it within 30 days of Slopbot asking.</li>
        <li>We found no sign that the project used your work.</li>
      </ul>
      <p>
        If a maintainer runs a tool that closes pull requests from their own
        GitHub account, we can&apos;t tell it apart from the maintainer. That
        close counts.
      </p>

      <h2>Notice before a charge</h2>
      <p>
        Slopbot comments on the pull request with the date of the charge. That
        date is at least {noticeDays} days after the comment. We may charge later
        than that date, but never earlier. Slopbot checks the pull request on
        GitHub again first. A charge not made about 30 days after the close is
        dropped. So is one that Stripe gives us no clear answer on within 23
        hours, unless it turns out that Stripe had already made it.
      </p>

      <h2>Your receipt</h2>
      <p>
        Stripe emails you a receipt for each charge, at the address you typed on
        its page. It names the pull request, and {payer} as the seller under
        license from Slop Cash. If we refund the charge, the same receipt shows
        it. If Stripe gives us no address for you, we don&apos;t make the
        charge.
      </p>

      <h2>When you pay nothing</h2>
      <ul>
        <li>Your pull request is merged.</li>
        <li>You close it yourself.</li>
        <li>Slopbot or another bot closes it.</li>
        <li>A maintainer waives the charge.</li>
        <li>
          You have no saved card when the notice ends. Saving one later does not
          bring the charge back.
        </li>
        <li>
          It is reopened before the charge. If a maintainer closes it again, a
          new notice starts.
        </li>
        <li>
          We see that your work reached the project another way. We can&apos;t
          always see this. If it happens to you, ask the maintainer to waive the
          charge, or email us.
        </li>
        <li>
          Before the charge, the project adds you to its trusted list, makes you
          a member or merges another pull request of yours.
        </li>
        <li>
          Before the charge, the project turns the card check off, removes
          Slopbot or makes the repository private.
        </li>
        <li>
          GitHub can&apos;t confirm who closed it, or that they had write access.
        </li>
      </ul>

      <h2>Refunds</h2>
      <ul>
        <li>
          <strong>Your first charge.</strong> Ask within {refundDays} days and
          you get it back in full, for any reason. You can do this once. Charges
          we refund anyway don&apos;t count as your first. Go to{" "}
          <a href="/account#saved-card">Settings</a> and choose Get a refund.
        </li>
        <li>
          <strong>A waived charge.</strong> If a maintainer waives a charge
          after it is made, we refund it in full. You don&apos;t need to ask. The
          same goes if the pull request is merged later.
        </li>
        <li>
          <strong>Other charges</strong> are not refunded on request. If you
          think one is wrong, email us.
        </li>
      </ul>
      <p>
        Refunds go back to the same card. Your bank decides when the money shows
        up. If your bank sends a refund back to us, email us so we can return it
        another way.
      </p>

      <h2>Limits</h2>
      <ul>
        <li>
          Each pull request is charged at most once, even if it is reopened and
          rejected again.
        </li>
        <li>
          You can have five undecided pull requests at a time, across all
          repositories that use Slopbot. Slopbot closes a sixth until one of the
          others is decided.
        </li>
        <li>One card works for up to three GitHub accounts.</li>
        <li>
          We charge at most US$100 a day across everyone. If that is reached,
          your charge may come on a later day.
        </li>
      </ul>

      <h2>Removing your card</h2>
      <p>
        Go to <a href="/account#saved-card">Settings</a> and choose Remove card.
        We make no new charge to it after that. Slopbot asks for a card again on
        your open pull requests that need one, and you have a new 24 hours.
      </p>
      <p>
        To use another card, open the card page from Slopbot&apos;s comment and choose Replace card.
        Your saved card stays until the new one is saved. You can do this while a charge is waiting.
      </p>
      <p>
        If you remove it after a maintainer rejects your pull request and before
        the charge, you are not charged for that pull request. But you can&apos;t save another card for Slopbot until every
        such rejection is withdrawn, for example because a maintainer waives it,
        or until we clear your account by hand.
      </p>

      <h2>If a charge fails</h2>
      <p>
        If your card is refused, we don&apos;t try that charge again and we
        don&apos;t chase you for the money. You can&apos;t save another card for
        Slopbot until we clear your account by hand. Email us to ask.
      </p>
      <p>
        If your bank only wants you to approve the payment, we drop that charge
        and your account stays open. Slopbot asks for a card again on your open
        pull requests that need one.
      </p>

      <h2>Disputes</h2>
      <p>
        If a charge looks wrong, email us first. If you dispute it with your
        bank, your bank decides and we can&apos;t refund it ourselves. We stop
        charging your card, and you can&apos;t save another card for Slopbot
        until we clear your account by hand.
      </p>
      <p>
        If your bank only asks us about a charge, we refund it right away, and
        your account stays open.
      </p>

      <h2>What you agree to</h2>
      <p>
        When you save a card, you let {payer} charge it later under these terms,
        without asking you again each time. We record the version you accepted
        and when. Maintainers make every decision about your pull request.
        Slopbot&apos;s AI review is only advice, and saving a card does not get
        your work merged.
      </p>
      <p>
        If these terms change, the version at the top changes. You accept the
        new version the next time you save a card. A card you saved before that
        stays under the version you accepted.
      </p>

      <h2>Contact</h2>
      <p>
        Email <a href={`mailto:${help}`}>{help}</a> about charges, refunds or
        these terms. The <a href="/privacy">privacy policy</a> says what we keep
        and why.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/slopbot">Slopbot</a> · <a href="/privacy">Privacy policy</a> ·{" "}
      <a href="/">slop.cash</a>
    </>
  ),
};
