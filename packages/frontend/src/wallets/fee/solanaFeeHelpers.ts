// spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"

import { SYSTEM_PROGRAM, TOKEN_PROGRAM, type Address, address, associatedTokenAddress, findPda, isBlockhash, publicKey } from "@repo/platform/chain/solanaWire";
import { compileLegacy, type Instruction } from "@repo/settlement/chain/solana/transactions";
const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** @throws {never} */
export function randomUint64String(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return new DataView(bytes.buffer).getBigUint64(0, true).toString();
}

/** @throws {never} */
export function decodeBase64Bytes(value: string): Uint8Array {
  try {
    const raw = atob(value);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  } catch {
    return new Uint8Array(0);
  }
}

/** @throws {never} */
export function encodeBase58Bytes(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  if (zeros === bytes.length) return "1".repeat(zeros);
  const digits: number[] = [0];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i] ?? 0;
    for (let j = 0; j < digits.length; j++) {
      carry += (digits[j] ?? 0) << 8;
      digits[j] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let out = "1".repeat(zeros);
  for (let i = digits.length - 1; i >= 0; i--) out += BASE58_ALPHABET[digits[i] ?? 0] ?? "";
  return out;
}
export interface SolanaFeeMessageTerms {
  readonly programId: string;
  readonly token: string;
  readonly amount: string;
  readonly keptTo: string;
}

const depositDiscriminator = new Uint8Array([242, 35, 198, 137, 82, 225, 242, 182]);
const reclaimDiscriminator = new Uint8Array([44, 177, 236, 249, 145, 109, 163, 186]);
const wholeU64 = /^(0|[1-9][0-9]{0,19})$/u;
const hex32 = /^0x[0-9a-fA-F]{64}$/u;
const encoder = new TextEncoder();

/** @throws {never} */
function u64Le(value: string): Uint8Array | undefined {
  if (!wholeU64.test(value)) return undefined;
  const parsed = BigInt(value);
  if (parsed > (1n << 64n) - 1n) return undefined;
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, parsed, true);
  return out;
}

/** @throws {never} */
function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** @throws {never} */
function programAccounts(program: Address, mint: Address): { config: Address; ledger: Address; vault: Address } | undefined {
  const mintBytes = publicKey(mint);
  if (mintBytes === undefined) return undefined;
  const config = findPda([encoder.encode("config")], program)?.address;
  const ledger = findPda([encoder.encode("ledger"), mintBytes], program)?.address;
  const vault = findPda([encoder.encode("vault"), mintBytes], program)?.address;
  return config === undefined || ledger === undefined || vault === undefined ? undefined : { config, ledger, vault };
}

/** @throws {never} */
function compiledMessage(wallet: Address, blockhash: string, instruction: Instruction): Uint8Array | undefined {
  if (!isBlockhash(blockhash)) return undefined;
  const compiled = compileLegacy({ payer: wallet, blockhash, instructions: [instruction] });
  return compiled.kind === "compiled" ? compiled.bytes : undefined;
}

/** @throws {never} */
export function rebuiltSolanaFeeDepositMessage(terms: SolanaFeeMessageTerms, item: string, wallet: string, nonce: string, blockhash: string): Uint8Array | undefined {
  const program = address(terms.programId);
  const mint = address(terms.token);
  const payer = address(wallet);
  const keptToBytes = publicKey(terms.keptTo);
  const payerBytes = publicKey(wallet);
  const amountBytes = u64Le(terms.amount);
  const nonceBytes = u64Le(nonce);
  if (program === undefined || mint === undefined || payer === undefined || keptToBytes === undefined || payerBytes === undefined || amountBytes === undefined || nonceBytes === undefined || !hex32.test(item)) return undefined;
  const accounts = programAccounts(program, mint);
  const source = associatedTokenAddress(payer, mint, TOKEN_PROGRAM);
  const deposit = findPda([encoder.encode("deposit"), payerBytes, nonceBytes], program)?.address;
  if (accounts === undefined || source === undefined || deposit === undefined) return undefined;
  const itemBytes = Uint8Array.from({ length: 32 }, (_, at) => Number.parseInt(item.slice(2 + at * 2, 4 + at * 2), 16));
  return compiledMessage(payer, blockhash, {
    program,
    accounts: [
      { key: payer, signer: true, writable: true },
      { key: accounts.config, signer: false, writable: true },
      { key: accounts.ledger, signer: false, writable: true },
      { key: mint, signer: false, writable: false },
      { key: source, signer: false, writable: true },
      { key: accounts.vault, signer: false, writable: true },
      { key: deposit, signer: false, writable: true },
      { key: TOKEN_PROGRAM, signer: false, writable: false },
      { key: SYSTEM_PROGRAM, signer: false, writable: false },
    ],
    data: joined([depositDiscriminator, itemBytes, amountBytes, keptToBytes, nonceBytes]),
  });
}

/** @throws {never} */
export function rebuiltSolanaFeeReclaimMessage(terms: Pick<SolanaFeeMessageTerms, "programId" | "token">, wallet: string, deposit: string, blockhash: string): Uint8Array | undefined {
  const program = address(terms.programId);
  const mint = address(terms.token);
  const payer = address(wallet);
  const depositAccount = address(deposit);
  if (program === undefined || mint === undefined || payer === undefined || depositAccount === undefined) return undefined;
  const accounts = programAccounts(program, mint);
  const destination = associatedTokenAddress(payer, mint, TOKEN_PROGRAM);
  if (accounts === undefined || destination === undefined) return undefined;
  return compiledMessage(payer, blockhash, {
    program,
    accounts: [
      { key: payer, signer: true, writable: true },
      { key: accounts.config, signer: false, writable: false },
      { key: depositAccount, signer: false, writable: true },
      { key: accounts.ledger, signer: false, writable: true },
      { key: mint, signer: false, writable: false },
      { key: accounts.vault, signer: false, writable: true },
      { key: destination, signer: false, writable: true },
      { key: TOKEN_PROGRAM, signer: false, writable: false },
    ],
    data: reclaimDiscriminator,
  });
}

/** @throws {never} */
export function sameMessageBytes(left: Uint8Array, right: Uint8Array | undefined): boolean {
  return right !== undefined && left.length === right.length && left.every((byte, at) => byte === right[at]);
}
