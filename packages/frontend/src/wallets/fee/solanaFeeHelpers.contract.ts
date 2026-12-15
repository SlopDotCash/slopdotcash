// spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"
import { vectors } from "../../kernels/vectors.ts";
import { isSolanaRecordAddress, isSolanaSignature, isSolanaTransactionOrAddress } from "./feeCalls.ts";
import { decodeBase64Bytes, encodeBase58Bytes } from "./solanaFeeHelpers.ts";

export const base58KeepsOneLeadingOnePerZeroByte = vectors<readonly number[], string>([
  [[], ""],
  [[0], "1"],
  [[0, 0], "11"],
  [[0, 0, 1], "112"],
  [[1], "2"],
  [[58], "21"],
  [[255], "5Q"],
], (bytes) => encodeBase58Bytes(Uint8Array.from(bytes)));

export const base64BytesReadTheUrlSafeSpelling = vectors<string, readonly number[]>([
  ["-_8", [251, 255]],
  ["+/8=", [251, 255]],
  ["QQ", [65]],
  ["QQ==", [65]],
  ["aGVsbG8", [104, 101, 108, 108, 111]],
  ["!", []],
  ["", []],
], (value) => Array.from(decodeBase64Bytes(value)));

export const solanaFeeRecordIdsAreExactByteLengths = vectors<string, readonly boolean[]>([
  ["11111111111111111111111111111111", [true, false, true]],
  ["z".repeat(44), [false, false, false]],
  ["1".repeat(64), [false, true, true]],
  ["z".repeat(88), [false, false, false]],
], (value) => [isSolanaRecordAddress(value), isSolanaSignature(value), isSolanaTransactionOrAddress(value)]);
