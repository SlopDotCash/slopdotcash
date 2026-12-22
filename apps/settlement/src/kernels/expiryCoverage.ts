//@ backend dafny
// spec/fees/conversion.md, "An unknown send is rebroadcast unchanged; only proven expiry retires it"; spec/settlement/directBounty.md, "A recovered request changes only an unpaid leg after exact retirement"

export const expiryBlocksPerRun = 32;

export interface CompletedCoverageFields {
  complete: boolean;
  blocks: number;
  txId: string;
  blockhash: string;
  blockhashSlot: number;
  tipSlot: number;
  tipHash: string;
  digest: string;
}

export type RetainedExpiryCoverage =
  | { kind: "missing" }
  | { kind: "present"; history: CompletedCoverageFields };

export interface TraversalBlock {
  blockhash: string;
  previousBlockhash: string;
  parentSlot: number;
  signatures: string[];
}

export interface TraversalStep {
  kind: "refused" | "complete" | "advance";
  nextSlot: number;
  expectedHash: string;
}

const recordedKind = (kind: string): string => kind.trim().toLowerCase();
const sameRecordedText = (a: string, b: string): boolean => a.trim() === b.trim();

//@ pure
export function matchingExpiryCoverage(a: RetainedExpiryCoverage, b: RetainedExpiryCoverage): boolean {
  //@ ensures \result <==> a.kind == "present" && b.kind == "present" && a.history.complete && b.history.complete && a.history.blocks > 0 && a.history.txId == b.history.txId && a.history.blockhash == b.history.blockhash && a.history.blockhashSlot == b.history.blockhashSlot && a.history.tipSlot == b.history.tipSlot && a.history.tipHash == b.history.tipHash && a.history.blocks == b.history.blocks && a.history.digest == b.history.digest
  //@ ensures \result ==> a.history.blocks > 0 && b.history.blocks > 0 && a.history.complete && b.history.complete
  if (recordedKind(a.kind) !== "present" || recordedKind(b.kind) !== "present" || !("history" in a) || !("history" in b)) return false;
  return (
    a.history.complete &&
    b.history.complete &&
    a.history.blocks > 0 &&
    sameRecordedText(a.history.txId, b.history.txId) &&
    sameRecordedText(a.history.blockhash, b.history.blockhash) &&
    a.history.blockhashSlot === b.history.blockhashSlot &&
    a.history.tipSlot === b.history.tipSlot &&
    sameRecordedText(a.history.tipHash, b.history.tipHash) &&
    a.history.blocks === b.history.blocks &&
    sameRecordedText(a.history.digest, b.history.digest)
  );
}

export function containsExpirySignature(signatures: readonly string[], txId: string): boolean {
  //@ ensures \result <==> exists(i, 0 <= i && i < signatures.length && signatures[i] == txId)
  let index = 0;
  while (index < signatures.length) {
    //@ invariant 0 <= index && index <= signatures.length
    //@ invariant forall(i, 0 <= i && i < index ==> signatures[i] != txId)
    //@ decreases signatures.length - index
    if (sameRecordedText(signatures[index], txId)) return true;
    index++;
  }
  return false;
}

export function expiryTraversalStep(txId: string, anchorHash: string, anchorSlot: number, current: number, expectedHash: string, block: TraversalBlock): TraversalStep {
  //@ ensures \result.kind == "refused" || \result.kind == "complete" || \result.kind == "advance"
  //@ ensures (\result.kind == "refused") <==> (block.blockhash != expectedHash || current < anchorSlot || exists(i, 0 <= i && i < block.signatures.length && block.signatures[i] == txId) || (current == anchorSlot && block.blockhash != anchorHash) || (current != anchorSlot && (block.parentSlot >= current || block.parentSlot < anchorSlot)))
  //@ ensures (\result.kind == "complete") ==> current == anchorSlot && block.blockhash == anchorHash && block.blockhash == expectedHash
  //@ ensures (\result.kind == "advance") ==> anchorSlot <= \result.nextSlot && \result.nextSlot < current && \result.nextSlot == block.parentSlot && \result.expectedHash == block.previousBlockhash
  //@ ensures \result.kind != "advance" ==> \result.nextSlot == current && \result.expectedHash == expectedHash
  //@ ensures \result.kind != "refused" ==> forall(i, 0 <= i && i < block.signatures.length ==> block.signatures[i] != txId)
  //@ ensures \result.kind != "refused" ==> (\result.kind == "complete" <==> current == anchorSlot)
  const recordedExpected = expectedHash.trim();
  const blockHash = block.blockhash.trim();
  if (blockHash !== recordedExpected || current < anchorSlot || containsExpirySignature(block.signatures, txId)) return { kind: "refused", nextSlot: current, expectedHash: recordedExpected };
  if (current === anchorSlot) {
    if (blockHash !== anchorHash.trim()) return { kind: "refused", nextSlot: current, expectedHash: recordedExpected };
    return { kind: "complete", nextSlot: current, expectedHash: recordedExpected };
  }
  if (block.parentSlot >= current || block.parentSlot < anchorSlot) return { kind: "refused", nextSlot: current, expectedHash: recordedExpected };
  return { kind: "advance", nextSlot: block.parentSlot, expectedHash: block.previousBlockhash.trim() };
}
