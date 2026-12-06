// spec/backend/revisionReceipts.md, "A revision receipt serves manifest text whose SHA-256 equals the approved revision digest"
import { opaque } from "../../../gen/backend__revisionReceipts.ts";

export function bindReceiptDigest(digest: (text: number) => number): void {
  opaque.sha256 = digest;
}
