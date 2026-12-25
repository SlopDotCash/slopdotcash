// spec/frontend/fundPool.md, "The deposit form arrives with the amount to deposit, and never changes one a person typed or reviewed"
import { Field, Input, RadioGroup } from "@repo/ui";
import { useRef, useState } from "react";
import { type DepositChoice, amountSource } from "../../../../gen/frontend__fundPool.ts";

export type SuggestedAmount = { readonly label: string; readonly amount: string };

export type DepositPick = { readonly label?: string; readonly amount: string };

type Chosen = DepositPick & { readonly by: DepositChoice };

const none: readonly SuggestedAmount[] = [];
const another = "another";

function suggestedPick(chosen: Chosen, suggested: readonly SuggestedAmount[]): DepositPick {
  const [first] = suggested;
  if (first === undefined) return { amount: "" };
  if (chosen.by === "DepositUntouched") return first;
  return suggested.find((entry) => entry.label === chosen.label) ?? { amount: chosen.amount };
}

export function useDepositAmount(suggested: readonly SuggestedAmount[] = none, held = false) {
  const [chosen, setChosen] = useState<Chosen>({ by: "DepositUntouched", amount: "" });
  const [reviewed, setReviewed] = useState<DepositPick>();
  const reviewedRef = useRef<DepositPick>(undefined);
  const [approved, setApproved] = useState(false);
  const approvedRef = useRef(false);
  const mark = (value: boolean) => {
    approvedRef.current = value;
    setApproved(value);
  };
  const source = amountSource(chosen.by, (held || approved) && reviewed !== undefined);
  const pick = source === "FromReview" && reviewed !== undefined ? reviewed : source === "FromPerson" ? { amount: chosen.amount } : suggestedPick(chosen, suggested);
  return {
    pick,
    keep: (asked: DepositPick) => {
      reviewedRef.current = asked;
      setReviewed(asked);
    },
    approve: () => {
      mark(reviewedRef.current !== undefined);
      return reviewedRef.current?.amount;
    },
    approving: () => approvedRef.current,
    release: () => mark(false),
    type: (amount: string) => setChosen({ by: "DepositTyped", amount }),
    choose: (label: string | undefined) => {
      const entry = suggested.find((offered) => offered.label === label);
      setChosen(entry === undefined ? { by: "DepositTyped", amount: pick.amount } : { by: "DepositSuggested", ...entry });
    },
  };
}

export type DepositAmountProps = {
  suggested?: readonly SuggestedAmount[];
  chosen?: string;
  amount: string;
  disabled?: boolean;
  onChoose?: (label: string | undefined) => void;
  onAmount: (amount: string) => void;
};

export function DepositAmount({ suggested = none, chosen, amount, disabled = false, onChoose, onAmount }: DepositAmountProps) {
  const index = suggested.findIndex((entry) => entry.label === chosen);
  return (
    <>
      {suggested.length === 0 ? null : (
        <RadioGroup
          legend="Deposit for"
          value={index < 0 ? another : String(index)}
          disabled={disabled}
          options={[...suggested.map((entry, at) => ({ value: String(at), label: entry.label })), { value: another, label: "Another amount" }]}
          onValueChange={(value) => onChoose?.(value === another ? undefined : suggested[Number(value)]?.label)}
        />
      )}
      <Field label="Token amount">
        <Input inputMode="decimal" value={amount} disabled={disabled} onChange={(event) => onAmount(event.target.value)} />
      </Field>
    </>
  );
}
