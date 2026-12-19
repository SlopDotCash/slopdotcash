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
  if (!/^(?:0|[1-9][0-9]*)$/u.test(transfer.amountBase)) return "unavailable";
  const decimals = request.asset.decimals;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return `${transfer.amountBase} base units`;
  return formatBaseUnits({ value: BigInt(transfer.amountBase), decimals });
}

/** @throws {never} */
export function requestText(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** @throws {never} */
export function requestDownload(value: unknown): string {
  return `data:application/json;charset=utf-8,${encodeURIComponent(`${requestText(value)}\n`)}`;
}
