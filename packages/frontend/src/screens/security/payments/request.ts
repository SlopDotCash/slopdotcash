// spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts"
import { OwnerRequest, type RemainingTransfer } from "@repo/settlement/client";
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";
import { Result, Schema } from "effect";
import { knownAssetSymbol, tickerOf, tickerText } from "../../../kernels/assetText.ts";
import { OwnerRequestView } from "../../../wallets/bounty/paymentCase.vibe";

const decodeRequest = Schema.decodeUnknownResult(OwnerRequest);

const decodeView = Schema.decodeUnknownResult(OwnerRequestView);

/** @throws {never} */
export function ownerRequestOf(value: unknown): OwnerRequest | undefined {
  const decoded = decodeRequest(value);
  return Result.isSuccess(decoded) ? decoded.success : undefined;
}

/** @throws {never} */
export function hasSolanaPlan(value: unknown): boolean {
  const decoded = decodeView(value);
  return Result.isSuccess(decoded) && decoded.success.solana !== undefined;
}

/** @throws {never} */
export function requestSymbol(request: OwnerRequest): string {
  const known = knownAssetSymbol({ network: request.network, assetAddress: request.asset.address, assetDecimals: request.asset.decimals });
  return known ?? tickerText(tickerOf({ kind: "token", symbol: request.asset.symbol })) ?? request.asset.symbol;
}

/** @throws {never} */
export function transferAmount(request: OwnerRequest, transfer: RemainingTransfer): string {
  return formatBaseUnits({ value: BigInt(transfer.amountBase), decimals: request.asset.decimals });
}

/** @throws {never} */
export function requestText(value: unknown): string {
  const stack: object[] = [];
  const text = JSON.stringify(
    value,
    function replacer(this: unknown, _key: string, entry: unknown): unknown {
      if (typeof entry === "bigint") return entry.toString();
      if (typeof entry === "object" && entry !== null) {
        while (stack.length > 0 && stack[stack.length - 1] !== this) stack.pop();
        if (stack.includes(entry)) return "[circular]";
        stack.push(entry);
      }
      return entry;
    },
    2,
  );
  return text ?? "null";
}

/** @throws {never} */
export function requestDownload(value: unknown): string {
  return `data:application/json;charset=utf-8,${encodeURIComponent(`${requestText(value)}\n`)}`;
}
