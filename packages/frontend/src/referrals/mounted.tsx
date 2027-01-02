// spec/frontend/referralSettings.md, "A loaded account owns the displayed link and the editable draft"; spec/frontend/referralSettings.md, "Exactly one request can act for each active account lifetime"; spec/frontend/referralSettings.md, "Ready-made messages carry the Slopbot link and say who is paid"
import type { PageRuntime } from "../app/runtime.vibe";
import { writeClipboard } from "../platform/navigatorClipboard.ts";
import { useView } from "../screens/account/useView.ts";
import { slopbotReferralLink } from "../flows/account/referral.vibe";
import { ReferralSettings } from "./ReferralSettings.tsx";
import { editDraft, referralRuntime, saveDraft, watchReferral } from "./runtime.vibe";
import { SlopbotShare } from "./SlopbotShare.tsx";

export function ReferralSection({ runtime }: { runtime: PageRuntime }) {
  const section = referralRuntime(runtime);
  const view = useView(section, watchReferral);
  if (view === undefined) return null;
  return (
    <ReferralSettings
      settings={view.settings}
      origin={location.origin}
      problem={view.problem}
      onEdit={(text) => void section.runPromiseExit(editDraft(text))}
      onSave={(text) => void section.runPromiseExit(saveDraft(text))}
      onCopy={writeClipboard}
    />
  );
}

export function ReferralShare({ runtime }: { runtime: PageRuntime }) {
  const view = useView(referralRuntime(runtime), watchReferral);
  if (view === undefined || view.settings.savedCode === "") return null;
  return (
    <section aria-labelledby="payouts-share" className="flex flex-col gap-3">
      <h2 id="payouts-share" className="text-xl font-semibold text-foreground">
        Know a maintainer?
      </h2>
      <p>
        Get $10 for each repo that adds Slopbot through your link, for the first 50 repos that qualify. Please keep it out of GitHub issues and pull requests.{" "}
        <a href="/referrals" className="font-medium text-primary underline-offset-4 hover:underline">
          Terms
        </a>
      </p>
      <SlopbotShare link={slopbotReferralLink(location.origin, view.settings.savedCode)} onCopy={writeClipboard} />
    </section>
  );
}
