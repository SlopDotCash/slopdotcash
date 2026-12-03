// spec/frontend/navigation.md, "A signed-out private destination keeps its URL and shows sign-in in place with private reads disabled"
import { REPORT_DEPOSIT_SWITCHED_ON } from "@repo/security/client";
import { REPORT_DEPOSIT_USD_TEXT } from "../../../projections/reportDeposit.ts";

const link = "text-primary underline underline-offset-4 hover:decoration-2";

export function ReportingIntro() {
  return (
    <section aria-labelledby="security-intro" className="mb-6 flex max-w-2xl flex-col gap-3">
      <h2 id="security-intro" className="text-lg leading-snug font-extrabold tracking-tight">
        Report a security vulnerability privately
      </h2>
      <p>
        This is where you report a security vulnerability in a project listed on Slop Cash, and follow the
        reports you sent. Reports stay private. Never put one in a public issue or pull request.
      </p>
      <ol className="flex list-decimal flex-col gap-2 pl-5">
        <li>Sign in with GitHub.</li>
        <li>
          Open the project's security page on Slop Cash. Every <a className={link} href="/#projects">listed project</a> has one.
        </li>
        <li>Write the report with steps the maintainers can run.</li>
        {REPORT_DEPOSIT_SWITCHED_ON ? (
          <li>
            Put down a refundable deposit of about {REPORT_DEPOSIT_USD_TEXT} US dollars of SLOP on Robinhood Chain. It is
            sent back unless the report is closed as spam, a duplicate or out of scope. A project's owner can turn the
            deposit off.
          </li>
        ) : null}
        <li>
          The report is screened. An accepted report can be sent to the project's GitHub repository as a private
          security advisory.
        </li>
      </ol>
      <p>
        Each project's security page lists what does not qualify. Some projects run paid programs, and their terms are
        on that project's security page.
      </p>
      <p>Already reported on GitHub? Sign in, then link that report here.</p>
      <p className="text-sm text-muted-foreground">
        Maintainers: <a className={link} href="/secure-your-repo">get private security reporting for your repo</a>.
      </p>
    </section>
  );
}
