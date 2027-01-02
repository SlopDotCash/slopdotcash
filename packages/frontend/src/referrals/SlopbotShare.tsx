// spec/frontend/referralSettings.md, "Ready-made messages carry the Slopbot link and say who is paid"
import { Address, Button, CopyButton } from "@repo/ui";
import { maintainerMessage, shareOnXHref } from "../flows/account/referral.vibe";

export function SlopbotShare({ link, onCopy }: { link: string; onCopy?: (text: string) => Promise<void> }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Address value={link} label="Your Slopbot link" copyLabel="Copy Slopbot link" onCopy={onCopy} />
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild size="sm">
          <a href={shareOnXHref(link)} target="_blank" rel="noopener noreferrer">
            Post on X
          </a>
        </Button>
        <CopyButton
          variant="labeled"
          className="h-auto min-h-8 whitespace-normal"
          text={maintainerMessage(link)}
          label="Copy a message for a maintainer"
          labels={{ ready: "Copy a message for a maintainer", copied: "Copied", failed: "Copy failed" }}
          onCopy={onCopy}
        />
      </div>
    </div>
  );
}
