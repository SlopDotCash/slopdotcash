// spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier"; spec/slopbot/cardPages.md, "Story: Save a card, see what it paid, and run the gate from the site"; spec/cards/charges.md, "Every charge sends its receipt, and one that has no address for it waits"
import { depositTerms } from "../../cards/deposits.ts";
import { cardTerms } from "../../cards/terms.ts";
import type { TermsPage } from "./terms.ts";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const updated = (deposits: boolean) => day.format(new Date(deposits && depositTerms.version > cardTerms.version ? depositTerms.version : cardTerms.version));

export const privacy = (deposits: boolean): TermsPage => ({
  title: "Privacy policy",
  stamp: `Last updated ${updated(deposits)}`,
  body: (
    <>
      <p>
        This policy covers two things: the card service for Slopbot, and the
        publishing tool that Slop Cash S.P. ("Slop Cash", "we") uses to post to
        its own official accounts.
        {deposits ? " It also covers the USDC and USDG deposits that Slop Cash offers in place of a card." : null}
      </p>

      <h2>Card service: who runs it</h2>
      <p>
        {cardTerms.payer} provides the card service for Slopbot under license
        from Slop Cash. Both use the records below only to run, support, secure
        and account for the service, and to meet legal duties. We do not sell
        them or use them for advertising. The{" "}
        <a href={cardTerms.page}>card terms</a> say what is charged and when.
      </p>

      <h2>Card service: what Stripe handles</h2>
      <p>
        You type your card details on a page run by Stripe, which keeps them
        under <a href="https://stripe.com/privacy">its own privacy policy</a>. We
        never see or store your card number, its expiry date or the name on it.
      </p>
      <p>
        We send Stripe your GitHub login, to show on that page whose card it is.
        With each charge we send your GitHub account number and the numbers of
        the repository and the pull request, and the pull request&apos;s public
        name.
      </p>
      <p>
        Stripe also keeps the email address you type on its page. Just before a
        charge we read that address and hand it back to Stripe, which emails you
        the receipt. We don&apos;t store it. We also read which country issued
        your card. US sanctions law stops us from taking some cards, and we
        don&apos;t store the country either.
      </p>
      <p>
        When you open the card page, we read the country and region that your
        connection comes from, to see whether US sanctions law lets us take a
        payment there. We don&apos;t store that.
      </p>
      <p>
        If a project names you to be paid, you give your bank details to Stripe
        on its page. We send Stripe your GitHub login, your country, whether you
        are a person or a company, and the email address you type on our page. We
        don&apos;t keep that address, and we never see the bank account.
      </p>

      <h2>Card service: what we store, and why</h2>
      <ul>
        <li>
          <strong>Requests.</strong> Your GitHub login and account number, each
          pull request Slopbot asked about, when, the price it named, whether it
          said the project gets part, and whether the work was merged. This tells
          us who was asked, what they were told and what is still open.
        </li>
        <li>
          <strong>Stripe reference numbers</strong> for your customer record,
          card page, card and payments. We need them to charge, refund or remove
          the right card.
        </li>
        <li>
          <strong>A card fingerprint.</strong> This is a code from Stripe that
          shows when the same card is used again, without showing its number. It
          limits one card to three GitHub accounts and keeps out a card from a
          blocked account.
        </li>
        <li>
          <strong>Your consent.</strong> The version of the terms you accepted,
          when, and for which pull request. This proves what you agreed to.
        </li>
        <li>
          <strong>Decisions.</strong> Who closed the pull request, when, and
          whether a charge was due, waived or dropped. This decides whether you
          pay.
        </li>
        <li>
          <strong>Charges.</strong> The amount, date and result of each charge,
          any refund you asked for, and whether a charge failed or was disputed.
          We also keep when we first asked Stripe for it, so you are never
          charged twice. We need these for refunds, disputes and accounting.
        </li>
        <li>
          <strong>Locked accounts.</strong> Whether your account can save a card,
          which pull requests locked it, and why and when we cleared it. This
          lets the right accounts back in.
        </li>
        <li>
          <strong>Project settings.</strong> Which repositories use the card
          check, who turned it on, and the GitHub logins and account numbers a maintainer trusts.
        </li>
        <li>
          <strong>Project shares.</strong> The GitHub login and account number
          of each admin who accepted the maintainer terms, which version, when,
          and who owned the repository then. When the
          repository was created, who owns it, and how many outside people have
          merged work there. While we count them, the GitHub account numbers of
          the people we checked; we clear those when the count is done. For each
          charge, Stripe&apos;s fee and what the project gets. This decides what a
          project gets.
        </li>
        <li>
          <strong>Who a project pays.</strong> The GitHub login and account
          number of the person named, who named them and when, and every change.
          Once they give their details to Stripe: Stripe&apos;s references for
          them, their country, whether they are a person or a company, and their
          name as Stripe has it. We need the name to check it against the US
          Treasury&apos;s sanctions list before each payout.
        </li>
        <li>
          <strong>Payouts.</strong> The amount, month and result of each one, and
          the shares it covers. This keeps a project from being paid twice.
        </li>
        <li>
          <strong>Tax forms.</strong> Which form is on file for a payee, when it
          was signed, when it expires and who recorded it. We don&apos;t keep the
          form or any tax number in this service. This record, and any decision
          about a name that looks like one on the sanctions list, carries the
          payee&apos;s name and can&apos;t be deleted.
        </li>
      </ul>

      <h2>Card service: who can see it</h2>
      <p>
        Slopbot&apos;s comments and labels on a public pull request are public.
        They can show that a card was asked for or saved, and that a charge is
        due or waived. People with write access to the repository can also see
        whether each charge there was made, failed, refunded or disputed, and
        what the project&apos;s shares add up to. They can see who is named to be
        paid and what was paid, but not that person&apos;s name at Stripe, their
        country or their bank. They never see your card. A
        contributor who is asked for a card can see how many of the
        project&apos;s last 20 decided pull requests were merged.
      </p>

      <h2>Card service: how long we keep it</h2>
      <p>
        These records are not deleted automatically, and they stay after you
        remove your card. Refunds, disputes, accounting and the limits above
        depend on them. Removing your card in{" "}
        <a href="/account#saved-card">Settings</a> also removes it from use at
        Stripe.
      </p>

      {deposits ? (
        <>
          <h2>Stablecoin deposits</h2>
          <p>
            Slop Cash alone runs the deposit. A payment on Base or Robinhood Chain
            is public for good, and nobody can delete it. Anyone can see the
            wallet that paid, the amount, when, a code that stands for the pull
            request, the address a kept deposit goes to, and whether it was sent
            back or kept. The code is not a secret, so anyone who knows the pull
            request can link your wallet to it, and so to your GitHub account.
          </p>
          <ul>
            <li>
              <strong>Your deposit.</strong> We keep the wallet address, the
              transactions, the amount and the outcome, with the pull request.
              This decides whether it is sent back or kept, and we need it for
              accounting.
            </li>
            <li>
              <strong>A project&apos;s wallet.</strong> We keep the address, who
              set it and when. People with write access to the repository can see
              it. A few requests from 25 and 26 December 2026 also show it on
              their public deposit page.
            </li>
            <li>
              <strong>US sanctions checks.</strong> We look up the wallet that
              pays, and a project&apos;s wallet, in a public list on Base. We keep
              the result only when a wallet that paid is on the list. When you
              open the deposit page, or turn on a project&apos;s share or set its
              wallet, we read the country and region your connection comes from.
              We don&apos;t store that.
            </li>
            <li>
              <strong>Opening the deposit page.</strong> Your browser asks GitHub
              for the repository&apos;s public details, so GitHub sees your IP
              address. Your wallet app uses its own service to reach the chain.
            </li>
          </ul>
          <p>
            These records are not deleted automatically. The{" "}
            <a href={depositTerms.page}>deposit terms</a> say when a deposit is
            sent back or kept.
          </p>
        </>
      ) : null}

      <h2>Publishing tool: what it does</h2>
      <p>
        The tool posts to the Slop Cash Page on LinkedIn and @SlopCash on X. It
        is used only by us, for our own accounts. It is not offered to anyone
        else.
      </p>
      <ul>
        <li>Publishes posts written for the official Slop Cash accounts.</li>
        <li>
          Reads statistics about those posts, such as impressions, clicks,
          reactions, comments and shares, so we can see which posts are useful
          to readers and write better ones.
        </li>
      </ul>

      <h2>Publishing tool: what we collect</h2>
      <ul>
        <li>The posts we publish and their identifiers.</li>
        <li>
          Statistics for our own posts and Page, as totals. We do not request or
          store lists of the individual members who viewed, reacted to or
          followed our accounts.
        </li>
        <li>
          The access tokens LinkedIn and X issue to us so the tool can act for
          our accounts.
        </li>
      </ul>
      <p>
        The tool does not collect personal data about LinkedIn or X members or
        build profiles of anyone. We do not use its data for advertising, or
        sell or share it with anyone.
      </p>

      <h2>Publishing tool: where it is kept</h2>
      <p>
        Post records and statistics are stored on servers we control. Access
        tokens are kept as secrets on those servers, never in source code or
        public files. Statistics are kept for up to 24 months and then deleted.
        Tokens are deleted when they expire or when access is revoked.
      </p>

      <h2>Publishing tool: revoking access</h2>
      <p>
        Any administrator of a Slop Cash account can revoke the tool's access at
        any time from that platform's settings for connected apps. The tool
        stops working for that account immediately.
      </p>

      <h2>Changes</h2>
      <p>
        If the card service or the tool starts collecting anything beyond what
        is listed here, we will update this page first and change the date at
        the top.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about this policy:{" "}
        <a href="mailto:hello@slop.cash">hello@slop.cash</a>.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/">slop.cash</a> ·{" "}
      <a href="/record">Slop Cash live record</a>
    </>
  ),
});
