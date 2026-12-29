// spec/settlement/signer.md, "Each service key permits only its named operations, and only the approved exceptions move funds"; spec/fees/distributionFunding.md, "A live funding transfer is signed only by the Worker, one at a time, and counts only from its finalized receipt"; spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import type { Address, Hex } from "viem";
import type { EvmNetwork } from "../evm/abi.ts";
import type { PaymentKind } from "../projectPayments/rail.ts";

interface EvmSend {
  readonly network: EvmNetwork;
  readonly nonceFloor: bigint;
  readonly valueMicro: bigint;
}

export interface KyberApprove extends EvmSend {
  readonly kind: "KyberApprove";
  readonly token: Address;
  readonly amount: bigint;
}

export interface KyberSwap extends EvmSend {
  readonly kind: "KyberSwap";
  readonly token: Address;
  readonly amountIn: bigint;
  readonly minimumOutput: bigint;
  readonly slippageBps: number;
}

export interface EvmClaimFees extends EvmSend {
  readonly kind: "EvmClaimFees";
  readonly vault: Address;
}

export interface PreparationAttempt {
  readonly nonce: number;
  readonly cost: bigint;
}

export interface DlnApprove extends EvmSend {
  readonly kind: "DlnApprove";
  readonly amount: bigint;
  readonly takeAmount: bigint;
  readonly nativeFee: bigint;
  readonly preparation: readonly PreparationAttempt[];
}

export interface DlnOrderTerms {
  readonly giveAmount: bigint;
  readonly takeAmount: bigint;
  readonly salt: bigint;
  readonly receiver: Address;
  readonly allowedTaker: Address | undefined;
  readonly metadata: Hex;
  readonly nativeFee: bigint;
  readonly orderId: Hex;
}

export interface DlnCreateOrder extends EvmSend {
  readonly kind: "DlnCreateOrder";
  readonly order: DlnOrderTerms;
  readonly preparation: readonly PreparationAttempt[];
}

export interface SlopBurn extends EvmSend {
  readonly kind: "SlopBurn";
  readonly amount: bigint;
}

export interface SlopDistributionFunding extends EvmSend {
  readonly kind: "SlopDistributionFunding";
  readonly root: number;
  readonly amount: bigint;
  readonly rootTotal: bigint;
  readonly treasury: bigint;
}

export interface ProjectPayment extends EvmSend {
  readonly kind: "ProjectPayment";
  readonly payment: number;
  readonly pays: PaymentKind;
  readonly to: Address;
  readonly amount: bigint;
}

export type FirstEvmIntent = KyberApprove | KyberSwap | EvmClaimFees | DlnApprove | DlnCreateOrder | SlopBurn | SlopDistributionFunding | ProjectPayment;

export interface EvmReplacement {
  readonly kind: "EvmReplacement";
  readonly network: EvmNetwork;
  readonly recorded: FirstEvmIntent;
  readonly attempts: readonly [Hex, ...Hex[]];
  readonly maxFeePerGas: bigint;
  readonly maxPriorityFeePerGas: bigint;
  readonly valueMicro: bigint;
  readonly preparation: readonly PreparationAttempt[];
}

export type EvmIntent = FirstEvmIntent | EvmReplacement;

export interface SolanaClaim {
  readonly kind: "SolanaClaim";
  readonly network: "Solana";
  readonly program: string;
  readonly project: string;
  readonly vault: string;
  readonly mint: string;
  readonly amount: bigint;
  readonly valueMicro: bigint;
}

export interface JupiterSwap {
  readonly kind: "JupiterSwap";
  readonly network: "Solana";
  readonly inputMint: string;
  readonly outputMint: string;
  readonly amountIn: bigint;
  readonly minimumOutput: bigint;
  readonly slippageBps: number;
  readonly valueMicro: bigint;
}

export interface SolanaDlnOrder {
  readonly kind: "SolanaDlnOrder";
  readonly network: "Solana";
  readonly giveAmount: bigint;
  readonly takeAmount: bigint;
  readonly receiver: Address;
  readonly orderNonce: bigint;
  readonly orderId: Hex;
  readonly raw: Uint8Array;
  readonly lastValidBlockHeight: number;
  readonly nativeFee: bigint;
}

export type SolanaIntent = SolanaClaim | JupiterSwap | SolanaDlnOrder;

export type FeeIntent = EvmIntent | SolanaIntent;
