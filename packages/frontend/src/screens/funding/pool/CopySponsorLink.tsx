// spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
import { CopyButton, Field, Input, RadioGroup } from "@repo/ui";
import { useState } from "react";
import { type LinkMonths, sponsorLink } from "./sponsorLink.ts";

export type CopySponsorLinkProps = {
  origin: string;
  slug: string;
  open: boolean;
  onCopy: (text: string) => Promise<void>;
};

const options = [
  { value: "1", label: "1 month" },
  { value: "3", label: "3 months" },
];

export function CopySponsorLink({ origin, slug, open, onCopy }: CopySponsorLinkProps) {
  const [months, setMonths] = useState<LinkMonths>(1);
  const [refused, setRefused] = useState(false);
  const link = `${origin}${sponsorLink(slug, months)}`;
  const copy = async (text: string) => {
    try {
      await onCopy(text);
      setRefused(false);
    } catch (error) {
      setRefused(true);
      throw error;
    }
  };
  if (!open) return <p className="text-sm text-foreground">You can send a sponsor a link once the project is active.</p>;
  return (
    <>
      <p className="text-sm text-foreground">Whoever opens the link sees the amount, the deadline and one deposit form. No account is needed.</p>
      <RadioGroup legend="The link asks for" value={String(months)} options={options} onValueChange={(value) => setMonths(value === "3" ? 3 : 1)} />
      <CopyButton key={months} text={link} label="Copy link" labels={{ ready: "Copy link", copied: "Copied", failed: "Copy link" }} onCopy={copy} />
      {refused ? (
        <Field label="Your browser refused to copy. Copy this address yourself">
          <Input readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
        </Field>
      ) : null}
    </>
  );
}
