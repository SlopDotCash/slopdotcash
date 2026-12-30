// spec/slopbot/cardDeposits.md, "Every paid deposit gets one outcome, kept only for a confirmed rejection, and every doubt refunds"; spec/frontend/feePages.md, "The card gate's deposit is exactly US$5 in a chain's stablecoin, or the SLOP its ask fixed, kept to the address its ask fixed"
import { flatFeeSwitchedOn } from "@repo/backend/client";
import { depositTerms } from "../../cards/deposits.ts";
import { blockedPlaces } from "../../cards/terms.ts";
import type { TermsPage } from "./terms.ts";

const { help, noticeDays, percent, price, projectPart, reclaimDays, slopPart, undecidedDays, version } = depositTerms;

export const slopbotDepositTerms = (deposits: boolean): TermsPage => ({
  title: "Deposit terms for Slopbot",
  stamp: `Terms version ${version}`,
  status: (
    <>
      {deposits ? null : (
        <p className="mb-3 text-base">
          <strong>Deposits are not open yet. Nobody can pay one today.</strong>
        </p>
      )}
      <p className="text-base">
        <strong>
          If your pull request is merged, all of your deposit comes back. If a
          maintainer rejects it, the deposit is kept, at least {noticeDays} days
          after the notice.
        </strong>
      </p>
    </>
  ),
  body: (
    <>
      <h2>Who provides this</h2>
      <p>
        Slop Cash provides this deposit. Rowoon Inc. does not, and has no part
        in it. In these terms, Slop Cash is &quot;we&quot;.
      </p>

      <h2>What you pay</h2>
      <p>
        {price} in USDC on Base or USDG on Robinhood Chain, for one pull request
        that Slopbot asked about. It covers that pull request only. You pay from
        your own wallet into a contract on the chain, not to a person.
      </p>
      {flatFeeSwitchedOn ? (
        <p>
          In a repository listed on Slop Cash you may pay in SLOP on Robinhood
          Chain instead, worth half as much at our published rate. Slopbot&apos;s
          request fixes the amount of SLOP, and it does not change after that.
          What comes back is the same amount of SLOP, whatever it is worth then.
        </p>
      ) : null}
      <p>
        You pay the network fee to send it. We pay the network fee to send it
        back.
      </p>

      <h2>When all of it comes back</h2>
      <ul>
        <li>Your pull request is merged, or we see that the project used your work.</li>
        <li>You close it yourself, or a bot account closes it.</li>
        <li>A maintainer waives it before it is kept.</li>
        <li>
          Nobody decides within {undecidedDays} days of Slopbot&apos;s request.
        </li>
        <li>
          The project adds you to its trusted list, turns Slopbot&apos;s check
          off or removes Slopbot before the deposit is kept.
        </li>
        <li>
          A rejection&apos;s notice is still not settled 42 days after
          Slopbot&apos;s request.
        </li>
        <li>
          There is any doubt. For example, GitHub can&apos;t confirm who closed
          the pull request or that they had write access.
        </li>
      </ul>
      <p>
        It goes back to the wallet that paid it. Use a wallet you control, not an
        exchange account.
      </p>
      <p>
        If it came back because nobody decided within {undecidedDays} days, a
        later rejection costs you nothing. If it came back sooner, for example
        because a bot closed the pull request, it no longer covers that work. If
        a maintainer then rejects it and you have a card saved with Slopbot, the{" "}
        <a href="/slopbot/terms">card terms</a> decide whether you pay.
      </p>

      <h2>When it is kept</h2>
      <p>
        It is kept when someone with write access closes your pull request
        without merging it, within {undecidedDays} days of Slopbot&apos;s
        request. Slopbot first comments with the date. That date is at least{" "}
        {noticeDays} days after the notice. We may keep it later than that date,
        but never earlier. While Slopbot is paused we keep nothing. If the pull
        request is reopened before then, the notice ends.
      </p>
      <p>
        A tool that acts with a maintainer&apos;s own account counts as that
        maintainer. If it closes your pull request, that is a rejection, and the
        deposit can be kept.
      </p>
      <p>
        <strong>
          A kept deposit is final. We can&apos;t refund it, even if a maintainer
          waives it or merges the work later.
        </strong>{" "}
        If you think the rejection is wrong, ask the maintainer to waive it
        before the date.
      </p>

      <h2>Where a kept deposit goes</h2>
      <p>
        A kept deposit goes to Slop Cash and is ours from then on. If the project
        turned its share on and set a wallet, we pay it a fee for its review work
        from our own money. The fee is {percent}% of the deposit, which is{" "}
        {projectPart}, and we keep {slopPart}. We don&apos;t hold any of your
        deposit for the project. We plan to pay projects each month, and those
        payouts have not started yet. If the project&apos;s share is off or it set
        no wallet, it gets nothing. The deposit page and Slopbot&apos;s comment
        tell you which one applies before you pay.
      </p>
      <p>
        A few requests from 25 and 26 December 2026 name the project&apos;s own
        wallet. For those the contract itself pays {projectPart} to that wallet
        and {slopPart} to us, as the deposit page shows. The project chose the
        address. We can&apos;t check whose it is.
      </p>
      {flatFeeSwitchedOn ? (
        <p>
          A deposit kept in SLOP goes to Slop Cash too. We pay the project the
          same way, in SLOP and for {percent}% of the amount, and the other{" "}
          {100 - percent}% is burned. If the project gets no part, we keep that{" "}
          {percent}%.
        </p>
      ) : null}
      <p>
        Half of what Slop Cash keeps from {flatFeeSwitchedOn ? "stablecoin " : ""}deposits, after any project&apos;s
        part, goes to buying SLOP, and half of the SLOP bought is burned. Nothing
        about that is guaranteed: not when it happens, how much is bought, or any
        price. Paying a deposit gives you no SLOP and no right to any.
      </p>

      <h2>If something goes wrong with the payment</h2>
      <ul>
        <li>
          The wrong amount of {flatFeeSwitchedOn ? "USDC, USDG or SLOP" : "USDC or USDG"}, or a second deposit for the same pull
          request, does not count and is sent back.
        </li>
        <li>
          Any other coin put into the contract does not count, and we may not
          send it back. You can take it back yourself after {reclaimDays} days.
        </li>
        <li>
          Coins sent to the contract as a plain transfer, or on another network,
          can be lost for good. Pay from the deposit page.
        </li>
        <li>
          We can&apos;t recover a lost wallet or key, or undo a payment on a
          chain.
        </li>
        <li>
          USDC and USDG are issued by other companies, which can freeze them. We
          don&apos;t promise what they are worth.
        </li>
      </ul>

      <h2>Who can&apos;t use it</h2>
      <p>
        US sanctions law stops us from taking a payment from, or making one to,
        anyone in {blockedPlaces}, and anyone the US government lists. You
        can&apos;t pay a deposit from those places or if you are on that list. We
        check the wallet that pays against the list. If it is on it, the deposit
        does not count, and we may not send it back or keep it. By paying, you
        confirm that none of this is you.
      </p>

      <h2>The contract</h2>
      <ul>
        <li>
          If your deposit is never settled, you can take it back from the
          contract yourself {reclaimDays} days after you paid.
        </li>
        <li>
          The contract cannot be changed. Slop Cash&apos;s keys can send a
          deposit back to the wallet that paid it, keep it as shown before you
          paid, stop new deposits, or name new keys. They can&apos;t send it
          anywhere else.
        </li>
        <li>
          It has had an AI-assisted review, not an independent audit. It could
          have a fault that nobody has found. Don&apos;t pay if you can&apos;t
          accept that.
        </li>
      </ul>

      <h2>What you agree to</h2>
      <p>
        By paying, you accept these terms. Maintainers make every decision about
        your pull request. A deposit does not get your work merged. If these
        terms change, the version at the top changes. The version
        published when you pay is the one that applies to that deposit.
      </p>

      <h2>Contact</h2>
      <p>
        Email <a href={`mailto:${help}`}>{help}</a>. We never send a payment
        address in a message. The <a href="/privacy">privacy policy</a> says what
        is public and what we keep.
      </p>
    </>
  ),
  links: (
    <>
      <a href="/slopbot">Slopbot</a> · <a href="/privacy">Privacy policy</a> ·{" "}
      <a href="/">slop.cash</a>
    </>
  ),
});
