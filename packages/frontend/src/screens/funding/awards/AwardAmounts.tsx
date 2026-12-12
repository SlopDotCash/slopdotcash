// spec/settlement/monthly.md, "Only a current owner, steward or repository administrator changes another recipient's amount"; spec/settlement/allocation.md, "The largest remainders receive the remaining units exactly once"; spec/settlement/money.md, "The project pool fee follows the reward month: 2% through December 2026 and 10% from January 2027"
import { cn } from "@repo/ui";

export type AwardAmountsProps = {
  gross: string;
  net: string;
  fee: string;
  feePercent: number;
  className?: string;
};

export function AwardAmounts({ gross, net, fee, feePercent, className }: AwardAmountsProps) {
  const rows: ReadonlyArray<readonly [string, string]> = [
    ["Gross", gross],
    ["Net", net],
    [`Fee (${feePercent}%)`, fee],
  ];
  return (
    <dl className={cn("grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm", className)}>
      {rows.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-muted-foreground">{term}</dt>
          <dd className="font-mono text-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
