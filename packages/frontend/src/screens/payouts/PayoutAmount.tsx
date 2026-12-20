// spec/frontend/presentation.md, "Amounts display exactly in their asset's decimals with grouped whole digits and no trailing fraction zeros"; spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";
import { Coins } from "lucide-react";
import type { ReactNode } from "react";
import { formatAssetAmount, knownAssetSymbol, type PaymentAsset } from "../../kernels/assetText.ts";

export type PayoutAmountProps = {
  amount: string;
  decimals: number;
  symbol?: string;
  token?: string;
  gross?: string;
  fee?: string;
};

const exact = "max-w-full overflow-x-auto whitespace-nowrap tabular-nums";

const digitAmount = (base: string): bigint | undefined => {
  const text = base.trim();
  return /^[0-9]+$/u.test(text) ? BigInt(text) : undefined;
};

/** @throws {never} */
export function exactAmount(base: string, decimals: number): string {
  const value = digitAmount(base);
  if (value === undefined || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) return "—";
  return formatBaseUnits({ value, decimals });
}

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span role="group" aria-label={label} tabIndex={0} className={exact}>
      {children}
    </span>
  );
}

export function PayoutAmount({ amount, decimals, symbol, token, gross, fee }: PayoutAmountProps) {
  return (
    <span className="flex min-w-0 flex-col items-end gap-1">
      <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
        <Part label="Exact amount">
          <strong className="font-mono text-lg leading-data font-bold text-foreground">{exactAmount(amount, decimals)}</strong>
        </Part>
        {symbol !== undefined ? (
          <span className="text-ui leading-page font-bold text-muted-foreground">{symbol}</span>
        ) : (
          <span className="inline-flex min-w-0 items-center gap-1 text-ui leading-page font-bold text-muted-foreground">
            <Coins aria-hidden className="size-4 shrink-0" />
            {token !== undefined ? (
              <span className={exact}>
                <span className="sr-only">Token </span>
                <code>{token}</code>
              </span>
            ) : null}
          </span>
        )}
      </span>
      {gross !== undefined || fee !== undefined ? (
        <span className="flex max-w-full flex-wrap justify-end gap-x-3 text-xs text-muted-foreground">
          {gross !== undefined ? <Part label="Gross amount">Gross {gross}</Part> : null}
          {fee !== undefined ? <Part label="Fee amount">−{fee} fee</Part> : null}
        </span>
      ) : null}
    </span>
  );
}

export type NetPayout = PaymentAsset & { readonly grossBase: string; readonly feeBase: string; readonly netBase: string };

export function netAmountProps(payout: NetPayout): PayoutAmountProps {
  const gross = digitAmount(payout.grossBase);
  const fee = digitAmount(payout.feeBase);
  const readable = Number.isInteger(payout.assetDecimals) && payout.assetDecimals >= 0 && payout.assetDecimals <= 36;
  return {
    amount: payout.netBase,
    decimals: payout.assetDecimals,
    symbol: knownAssetSymbol(payout),
    token: payout.assetAddress,
    ...(readable && gross !== undefined ? { gross: formatAssetAmount(gross, payout) } : {}),
    ...(readable && fee !== undefined ? { fee: formatAssetAmount(fee, payout) } : {}),
  };
}
