// spec/slopbot/cardDeposits.md, "A project can ask for cards only"
import { Checkbox, Label } from "@repo/ui";
import { useId } from "react";
import { depositTerms } from "./deposits.ts";

export function DepositChoice({ offered, busy, onChange }: { offered: boolean; busy: boolean; onChange: (offered: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <Checkbox id={id} className="mt-0.5" checked={offered} disabled={busy} aria-describedby={`${id}-hint`} onCheckedChange={(next) => onChange(next === true)} />
      <div className="flex flex-col gap-1">
        <Label htmlFor={id}>Also offer a stablecoin deposit</Label>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          Lets people pay a refundable {depositTerms.price} deposit in USDC or USDG instead of saving a card. Untick it to ask for cards only. A change applies to new requests only.
        </p>
      </div>
    </div>
  );
}
