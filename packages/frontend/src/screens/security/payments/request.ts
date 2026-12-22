// spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts"
import { OwnerRequest, type RemainingTransfer } from "@repo/settlement/client";
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";
import { Result, Schema } from "effect";
import { knownAssetSymbol, tickerOf, tickerText } from "../../../kernels/assetText.ts";
import { OwnerRequestView } from "../../../wallets/bounty/paymentCase.vibe";

const decodeRequest = Schema.decodeUnknownResult(OwnerRequest);

const decodeView = Schema.decodeUnknownResult(OwnerRequestView);

const recordedText = (value: string) => value.trim();
const recordedKeys = new Set(["network", "kind", "state", "status", "rail", "mode"]);

function recordedValue(value: unknown, key = ""): unknown {
  if (typeof value === "string") return recordedKeys.has(key) ? value.trim().toLowerCase() : value.trim();
  if (Array.isArray(value)) return value.map((entry) => recordedValue(entry));
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([entryKey, entry]) => [recordedText(entryKey), recordedValue(entry, recordedText(entryKey))]));
  return value;
}

/** @throws {never} */
export function ownerRequestOf(value: unknown): OwnerRequest | undefined {
  const decoded = decodeRequest(recordedValue(value));
  return Result.isSuccess(decoded) ? decoded.success : undefined;
}

/** @throws {never} */
export function hasSolanaPlan(value: unknown): boolean {
  const decoded = decodeView(recordedValue(value));
  return Result.isSuccess(decoded) && decoded.success.solana !== undefined;
}

/** @throws {never} */
export function requestSymbol(request: OwnerRequest): string {
  const symbol = recordedText(request.asset.symbol);
  const known = knownAssetSymbol({ network: recordedText(request.network).toLowerCase(), assetAddress: recordedText(request.asset.address), assetDecimals: request.asset.decimals });
  return known ?? tickerText(tickerOf({ kind: "token", symbol })) ?? symbol;
}

/** @throws {never} */
export function transferAmount(request: OwnerRequest, transfer: RemainingTransfer): string {
  const recorded = recordedText(transfer.amountBase);
  return formatBaseUnits({ value: recorded === "" ? 0n : BigInt(recorded), decimals: request.asset.decimals });
}

/** @throws {never} */
export function requestText(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** @throws {never} */
export function requestDownload(value: unknown): string {
  return `data:application/json;charset=utf-8,${encodeURIComponent(`${requestText(value)}\n`)}`;
}
