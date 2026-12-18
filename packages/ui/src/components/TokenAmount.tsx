import type { ComponentProps } from "react";
import { cn } from "../lib/cn.ts";
import { exactValue, wrappedValue } from "../lib/exact.ts";

export type TokenAmountProps = Omit<ComponentProps<"div">, "children"> & {
  /** The exact amount, already formatted by its owner; shown as given. */
  value: string;
  /** The asset's symbol as its owner shows it, such as a classified ticker's text; never a dollar valuation. Without one, `token` stands in. */
  symbol?: string;
  /** The asset's token address, shown in place of a symbol the asset does not have. */
  token?: string;
  /** The amount before the fee, already formatted. */
  gross?: string;
  /** The fee taken from `gross`, already formatted. */
  fee?: string;
  /** The accessible name of the scrolling amount. */
  label?: string;
  /** The words before `gross` and `fee`. */
  partLabels?: { gross: string; fee: string };
};

/** An exact amount of one asset, whole and selectable, with the gross and fee it came from when they matter. */
export function TokenAmount({ value, symbol, token, gross, fee, label = "Exact amount", partLabels = { gross: "Gross", fee: "Fee" }, className, ...props }: TokenAmountProps) {
  const unit = symbol?.trim() ? symbol : token?.trim() ? token : undefined;
  const parts = [
    [partLabels.gross.trim() ? partLabels.gross : "Gross", gross],
    [partLabels.fee.trim() ? partLabels.fee : "Fee", fee],
  ].filter((part): part is [string, string] => typeof part[1] === "string" && part[1].trim() !== "");
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)} {...props}>
      <div role="group" aria-label={label.trim() ? label : "Exact amount"} tabIndex={0} className={exactValue}>
        {value}
        {unit ? (
          <>
            {" "}
            <span className="text-muted-foreground">{unit}</span>
          </>
        ) : null}
      </div>
      {parts.length ? (
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {parts.map(([name, amount], index) => (
            <div key={`${name}-${index}`} className="flex gap-1">
              <dt>{name}</dt>
              <dd className={wrappedValue}>{amount}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
