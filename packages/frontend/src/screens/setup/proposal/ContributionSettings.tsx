// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"; spec/backend/submissionFeeSettings.md, "Submission fee settings are exact, bounded and off unless enabled with a valid amount"; spec/security/reportDeposit.md, "A deposit is asked only with a new case, at a rate in force, from a reporter who is not exempt"
import { switchedOn as feeSwitchedOn, flatFeeSwitchedOn, keepFeeLabel, refundUndecidedDays } from "@repo/backend/client";
import { REPORT_DEPOSIT_SWITCHED_ON } from "@repo/security/client";
import { Checkbox, Label } from "@repo/ui";
import type { ReactNode } from "react";
import { wantedLabelName } from "../../../../gen/backend__mergeActivity.ts";
import { REPORT_DEPOSIT_SETTING_HINT } from "../../../projections/reportDeposit.ts";
import { depositTerms } from "../../cards/deposits.ts";
import { ChoiceField, fieldId, TextField } from "../fields/ProjectFields.tsx";

export type ContributionSetting = "submissionFee" | "wantedIssues" | "reportDeposit";

export const SUBMISSION_FEE_HINT = `Slopbot reviews an outside contributor's pull request once a refundable fee is deposited. A merge sends the fee back, and so does ${refundUndecidedDays} days without a maintainer decision. A pull request closed without a merge keeps it, unless it answers a ${wantedLabelName} issue and you do not add ${keepFeeLabel}. Contributors can pay in SLOP at half the price instead.`;

export const FIXED_FEE_HINT = `A pull request waits for review until its author saves a card or pays a refundable ${depositTerms.price}. Merged, it costs nothing. Rejected, it costs ${depositTerms.price}, and Slop Cash plans to pay your project ${depositTerms.percent}% of it once its share is on. Payouts to projects have not started yet. With a pool, everyone outside your team is asked; without one, only new contributors are. One closed for a ${wantedLabelName} issue costs nothing unless you add ${keepFeeLabel}.`;

export type ContributionSettingsProps = {
  bountyOnly: boolean;
  value: Readonly<Record<ContributionSetting, string>>;
  onChange: (field: ContributionSetting, value: string) => void;
  amount?: { readonly value: string; readonly error: string | undefined; readonly onChange: (value: string) => void };
  asks?: { readonly value: string; readonly onChange: (value: string) => void };
  standing?: { readonly value: string; readonly onChange: (value: string) => void };
};

function Setting({ name, value, label, hint, onChange }: { name: ContributionSetting; value: string; label: string; hint: ReactNode; onChange: (value: string) => void }) {
  const id = fieldId(name);
  return (
    <div className="flex flex-col">
      <div className="flex min-h-11 items-center gap-2.5">
        <Checkbox id={id} name={name} checked={value === "true"} aria-describedby={`${id}-hint`} onCheckedChange={(checked) => onChange(String(checked === true))} />
        <Label htmlFor={id} className="text-copy leading-page font-bold">
          {label}
        </Label>
      </div>
      <p id={`${id}-hint`} className="text-sm leading-summary text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}

export function ContributionSettings({ bountyOnly, value, onChange, amount, asks, standing }: ContributionSettingsProps) {
  return (
    <div className="flex flex-col gap-4">
      {bountyOnly ? null : (
        <>
          <Setting
            name="submissionFee"
            value={value.submissionFee}
            label="Ask outside contributors for a refundable submission fee"
            hint={asks || (!amount && flatFeeSwitchedOn) ? FIXED_FEE_HINT : `${SUBMISSION_FEE_HINT}${feeSwitchedOn ? "" : " Slop has not switched the fee on yet; this choice applies once it does."}`}
            onChange={(entry) => onChange("submissionFee", entry)}
          />
          {amount && value.submissionFee === "true" ? <TextField label="Submission fee in USDC or USDG" name="submissionFeeAmount" inputMode="decimal" value={amount.value} error={amount.error} onChange={amount.onChange} /> : null}
          {asks && value.submissionFee === "true" ? (
            <ChoiceField label="Who is asked" name="feeAsks" value={asks.value} options={[["new", "New contributors"], ["everyone", "Everyone outside the team"]]} onChange={asks.onChange} />
          ) : null}
          {standing && value.submissionFee === "true" ? (
            <div className="flex min-h-11 items-center gap-2.5">
              <Checkbox
                id={fieldId("standingDeposits")}
                name="standingDeposits"
                checked={standing.value === "true"}
                onCheckedChange={(checked) => standing.onChange(String(checked === true))}
              />
              <Label htmlFor={fieldId("standingDeposits")} className="text-copy leading-page font-bold">
                Accept standing deposits
              </Label>
            </div>
          ) : null}
          <Setting
            name="wantedIssues"
            value={value.wantedIssues}
            label="List the issues you most want done"
            hint={
              <>
                Slopbot creates the <code>{wantedLabelName}</code> label. Put it on 3 to 5 issues; they are listed first on your project page and contributor agents start with them.
              </>
            }
            onChange={(entry) => onChange("wantedIssues", entry)}
          />
        </>
      )}
      <Setting
        name="reportDeposit"
        value={value.reportDeposit}
        label="Ask reporters for a refundable SLOP deposit"
        hint={`${REPORT_DEPOSIT_SETTING_HINT}${REPORT_DEPOSIT_SWITCHED_ON ? "" : " Slop has not switched the deposit on yet; this choice applies once it does."}`}
        onChange={(entry) => onChange("reportDeposit", entry)}
      />
    </div>
  );
}
