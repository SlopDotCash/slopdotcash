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
  const shownValue = typeof value === "string" && value.trim() ? value.trim() : "Unknown";
  const shownSymbol =
    (typeof symbol === "string" && symbol.trim() ? symbol.trim() : undefined) ?? (typeof token === "string" && token.trim() ? token.trim() : undefined);
  const shownLabel = typeof label === "string" && label.trim() ? label.trim() : "Exact amount";
  const grossLabel = typeof partLabels?.gross === "string" && partLabels.gross.trim() ? partLabels.gross.trim() : "Gross";
  const feeLabel = typeof partLabels?.fee === "string" && partLabels.fee.trim() ? partLabels.fee.trim() : "Fee";
  const parts = (
    [
      [grossLabel, gross],
      [feeLabel, fee],
    ] as Array<[string, string | undefined]>
  ).flatMap(([name, amount]): Array<[string, string]> => (typeof amount === "string" && amount.trim() ? [[name, amount.trim()]] : []));
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)} {...props}>
      <div role="group" aria-label={shownLabel} tabIndex={0} className={exactValue}>
        {shownValue}
        {shownSymbol ? (
          <>
            {" "}
            <span className="text-muted-foreground">{shownSymbol}</span>
          </>
        ) : null}
      </div>
      {parts.length ? (
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {parts.map(([name, amount], index) => (
            <div key={`${index}:${name}`} className="flex gap-1">
              <dt>{name}</dt>
              <dd className={wrappedValue}>{amount}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
