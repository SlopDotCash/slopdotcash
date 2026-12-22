// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"; spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"

export type EvmAddress = `0x${string}` & { readonly __brand: "EvmAddress" };

export type ReviewedEvmNetwork = "base-mainnet" | "ethereum" | "robinhood-mainnet";

export type ReviewedSolanaNetwork = "solana-mainnet";

export type MainnetNetwork = ReviewedEvmNetwork | ReviewedSolanaNetwork;

export interface ImplementationReview {
  readonly authority: EvmAddress;
  readonly vaultImplementation: EvmAddress;
  readonly vaultImplementationCodeSha256: string;
  readonly factoryImplementation: EvmAddress;
  readonly factoryImplementationCodeSha256: string;
}

export interface ReviewedFactory {
  readonly network: ReviewedEvmNetwork;
  readonly walletAuthorization?: "automatic-v1";
  readonly sourceCommit: string;
  readonly codeSha256: string;
  readonly bindingDelaySeconds: bigint;
  readonly identityAuthority: EvmAddress;
  readonly feeRecipient: EvmAddress;
  readonly factory: EvmAddress;
  readonly factoryCodeSha256: string;
  readonly registrar: EvmAddress;
  readonly upgrade: ImplementationReview;
}

export interface ReviewedPrizeFactory {
  readonly network: string;
  readonly sourceCommit: string;
  readonly factory: EvmAddress;
  readonly factoryCodeSha256: string;
  readonly deployerCodeSha256: string;
  readonly vaultCodeSha256: string;
  readonly vaultImmutableRegions: ReadonlyArray<{ readonly start: number; readonly length: number }>;
  readonly registrar: EvmAddress;
  readonly identityAuthority: EvmAddress;
  readonly splitSigner: EvmAddress;
  readonly feeRecipient: EvmAddress;
  readonly bindingDelaySeconds: bigint;
}

export interface ReviewedSolanaProgram {
  readonly network: ReviewedSolanaNetwork;
  readonly walletAuthorization?: "automatic-v1";
  readonly sourceCommit: string;
  readonly programId: string;
  readonly codeSha256: string;
  readonly upgradeAuthority: string;
  readonly identityAuthority: string;
  readonly feeRecipient: string;
  readonly rotationAuthority: string;
  readonly networkDomain: string;
  readonly bindingDelaySeconds: bigint;
  readonly rotationDelaySeconds: bigint;
}

export interface ReviewedSolanaPrizeProgram {
  readonly network: ReviewedSolanaNetwork;
  readonly sourceCommit: string;
  readonly programId: string;
  readonly codeSha256: string;
  readonly registrar: string;
  readonly identityAuthority: string;
  readonly splitSigner: string;
  readonly feeRecipient: string;
  readonly networkDomain: string;
  readonly bindingDelaySeconds: bigint;
}

const SOURCE_COMMIT = "7fdedd3507c3f79217ccc896ace0e0b7472ca092";
const PROXY_CODE_SHA256 = "afb62459ccdd87d344b8bfa367c8dc49586323316bb8a51f1dfbe753336c0509";

const MONTHLY_RESERVE_V2: ImplementationReview = {
  authority: "0x2ad20afa352ec70e43a6d0e7794cf305c9cbe35d" as EvmAddress,
  vaultImplementation: "0x90c46e3e5be35b1048cd69403d1402feed1240d8" as EvmAddress,
  vaultImplementationCodeSha256: "155c7ea2fdeeaeccfd6daac64b6105e968c1927092f8761f34090a8b42e15bfc",
  factoryImplementation: "0x9f27aec70559d8f4ca1a62398e673a25b1ce3e2f" as EvmAddress,
  factoryImplementationCodeSha256: "976208154ce5e58f59d826e58273d917adc226109bf95ab4894b9cf144e4a1dd",
};

const REVIEWED_DEPLOYMENT = {
  sourceCommit: SOURCE_COMMIT,
  codeSha256: PROXY_CODE_SHA256,
  bindingDelaySeconds: 0n,
  identityAuthority: "0x31b87d13f9091bc3b8a5cb6f45c8b3cb99ed6d70" as EvmAddress,
  feeRecipient: "0x8f77c37d8650776bfe73c9b12b15209ee15d9b86" as EvmAddress,
  factory: "0xe51abf8c6dbb3ca6e9ad09f2dc6ef141d7364aab" as EvmAddress,
  factoryCodeSha256: PROXY_CODE_SHA256,
  registrar: "0xd64f35ac87d9a1fb8ebd44e745c24436b606cf60" as EvmAddress,
  upgrade: MONTHLY_RESERVE_V2,
} satisfies Omit<ReviewedFactory, "network">;

const MONTH_LOCK_SOURCE_COMMIT = "cccf42a297ab3995d034ec3dbf20b2b84b8bce82";

const MONTH_LOCK: ImplementationReview = {
  authority: "0x2ad20afa352ec70e43a6d0e7794cf305c9cbe35d" as EvmAddress,
  vaultImplementation: "0x69da8f8e0cf4508c67eebcaa0e32e18b2571c321" as EvmAddress,
  vaultImplementationCodeSha256: "43bc01e99100cce33e9fae77da3ee5c7bb961af6e294ac03baa6d8e56c029956",
  factoryImplementation: "0x9f27aec70559d8f4ca1a62398e673a25b1ce3e2f" as EvmAddress,
  factoryImplementationCodeSha256: "976208154ce5e58f59d826e58273d917adc226109bf95ab4894b9cf144e4a1dd",
};

const MONTH_LOCK_DEPLOYMENT = {
  ...REVIEWED_DEPLOYMENT,
  sourceCommit: MONTH_LOCK_SOURCE_COMMIT,
  upgrade: MONTH_LOCK,
} satisfies Omit<ReviewedFactory, "network">;

export const REVIEWED_FACTORIES: ReadonlyArray<ReviewedFactory> = [
  { network: "base-mainnet", ...MONTH_LOCK_DEPLOYMENT },
  { network: "ethereum", ...REVIEWED_DEPLOYMENT },
  { network: "robinhood-mainnet", ...MONTH_LOCK_DEPLOYMENT },
];

const PRIZE_SOURCE_COMMIT = "5fd4a522394c80826e8eb446f480ee3062c319ea";
const PRIZE_VAULT_CODE_SHA256 = "ab6f4b88aba1bebccf3be721af9c8b643ed3ee0247d77d9dc4ccfba43328b9bb";
const PRIZE_REGISTRAR = "0x31c7f14ac73f80589e73cfb82f45190111988f4b" as EvmAddress;
const PRIZE_FEE_RECIPIENT = "0xbca4736f59d03f07cfac9415a5936fecb06b2ea7" as EvmAddress;

export const PRIZE_VAULT_IMMUTABLE_REGIONS: ReadonlyArray<{ readonly start: number; readonly length: number }> = [
  { start: 1357, length: 32 },
  { start: 1502, length: 32 },
  { start: 1989, length: 32 },
  { start: 2081, length: 32 },
  { start: 2132, length: 32 },
  { start: 2183, length: 32 },
  { start: 2568, length: 32 },
  { start: 2661, length: 32 },
  { start: 2933, length: 32 },
  { start: 3290, length: 32 },
  { start: 3608, length: 32 },
  { start: 3774, length: 32 },
  { start: 4001, length: 32 },
  { start: 4405, length: 32 },
  { start: 4547, length: 32 },
  { start: 4627, length: 32 },
  { start: 4712, length: 32 },
  { start: 5600, length: 32 },
  { start: 6196, length: 32 },
  { start: 6255, length: 32 },
  { start: 6311, length: 32 },
  { start: 6392, length: 32 },
  { start: 6789, length: 32 },
  { start: 6934, length: 32 },
  { start: 7174, length: 32 },
  { start: 8572, length: 32 },
  { start: 8637, length: 32 },
  { start: 8717, length: 32 },
  { start: 8791, length: 32 },
  { start: 9073, length: 32 },
  { start: 9661, length: 32 },
  { start: 10086, length: 32 },
  { start: 10198, length: 32 },
  { start: 10267, length: 32 },
  { start: 10485, length: 32 },
  { start: 10966, length: 32 },
  { start: 11033, length: 32 },
  { start: 11178, length: 32 },
  { start: 12300, length: 32 },
  { start: 12515, length: 32 },
  { start: 13463, length: 32 },
  { start: 13534, length: 32 },
  { start: 13639, length: 32 },
  { start: 14667, length: 32 },
  { start: 14848, length: 32 },
  { start: 16023, length: 32 },
  { start: 16580, length: 32 },
  { start: 17707, length: 32 },
  { start: 18015, length: 32 },
  { start: 18164, length: 32 },
  { start: 18382, length: 32 },
  { start: 18544, length: 32 },
];

export const REVIEWED_PRIZE_FACTORIES: ReadonlyArray<ReviewedPrizeFactory> = [
  {
    network: "base-mainnet",
    sourceCommit: PRIZE_SOURCE_COMMIT,
    factory: "0x446604d5c3cc99c60cce3d5c4357bc60f5b45993" as EvmAddress,
    factoryCodeSha256: "faa5f2b742b0f9ba54a9e714d363169458516ea4a1a23c2182ff20eb58cfa9a8",
    deployerCodeSha256: "da268d0c2356b75c87b6668d48ae01744255480cf8a35ab5b10f1a274f8e739d",
    vaultCodeSha256: PRIZE_VAULT_CODE_SHA256,
    vaultImmutableRegions: PRIZE_VAULT_IMMUTABLE_REGIONS,
    registrar: PRIZE_REGISTRAR,
    identityAuthority: "0xf636d96eea1db81f5b1529ff546732d3b420ff1e" as EvmAddress,
    splitSigner: "0xb152ce7ae16d96bdd5e830c11d1bb2ce879bf016" as EvmAddress,
    feeRecipient: PRIZE_FEE_RECIPIENT,
    bindingDelaySeconds: 0n,
  },
  {
    network: "robinhood-mainnet",
    sourceCommit: PRIZE_SOURCE_COMMIT,
    factory: "0x668933df476f2ef370a76d607dd61689b61c4725" as EvmAddress,
    factoryCodeSha256: "6730c2f8168f63524d7f97b6f58932c9f97637f93e66c9c59443aeb13c3c569c",
    deployerCodeSha256: "d131f12be6c804b6c02a056f2cf9e9602fd331be5f3a600d3b75ba6f472e9cd9",
    vaultCodeSha256: PRIZE_VAULT_CODE_SHA256,
    vaultImmutableRegions: PRIZE_VAULT_IMMUTABLE_REGIONS,
    registrar: PRIZE_REGISTRAR,
    identityAuthority: "0x3c0e298f8409e4a3031a91cb1a43878b13bab385" as EvmAddress,
    splitSigner: "0x74e431c109e724465f06dafce8ca5af221661e0c" as EvmAddress,
    feeRecipient: PRIZE_FEE_RECIPIENT,
    bindingDelaySeconds: 0n,
  },
];

/** @throws {never} */
export function reviewedPrizeFactory(network: string): ReviewedPrizeFactory | undefined {
  return REVIEWED_PRIZE_FACTORIES.find((entry) => entry.network === network);
}

export const REVIEWED_SOLANA_PROGRAMS: ReadonlyArray<ReviewedSolanaProgram> = [
  {
    network: "solana-mainnet",
    sourceCommit: "f489a679aea1ece4b54a5ed1154774b73cae06d8",
    programId: "7E5ZRh5y6Xgg7k3kdS75CMiTE2efoq9PqNWR5fCVDavQ",
    codeSha256: "acbf80a759a3ee33794e0fc51d4cd5cddaa72a040da2849555761044550084e3",
    upgradeAuthority: "EmMRRFhjZmr2SN5RdhV98WPnUhgJxKMoE1itSwUsU8tr",
    identityAuthority: "Eq6tYrPnkhj3hLmSZUL9xUWjkZ3Y5j3naBAJyQyKMYzS",
    feeRecipient: "9EyxVhhnCJH4QL5bDsRyukrkHFyitFMuf45UDdLxm4BY",
    rotationAuthority: "2tAA47aavW2mqtCAxbn21ZqLb8xZTeq8XvkRR9emduiy",
    networkDomain: "9153d7c5242e94d5db756dc24bb60b5eca792c7bc7b9e847c05c9ce004b66a8f",
    bindingDelaySeconds: 0n,
    rotationDelaySeconds: 0n,
  },
];

export const MAINNET_EXECUTION: Readonly<Record<MainnetNetwork, boolean>> = Object.freeze({
  "base-mainnet": true,
  ethereum: false,
  "robinhood-mainnet": true,
  "solana-mainnet": true,
});

export const REVIEWED_SOLANA_PRIZE_PROGRAMS: ReadonlyArray<ReviewedSolanaPrizeProgram> = [
  {
    network: "solana-mainnet",
    sourceCommit: "f7a4a2e8f36fc4af936db758a1972065091be7f9",
    programId: "5wBYk7hCGgrba6rePE3JaFT32AXJPYKKF5TkKrzyPdYK",
    codeSha256: "5c3d7b2e5837cc642441b3afb45ee2c19b50f6e3fa88843ca00d7262ef6b1aec",
    registrar: "AciUoYYGpQvWh12ECkZrqoLE8ATV7FJiKeuLnfvL6xcK",
    identityAuthority: "B4uX7xY7v5CJc79HJdoj7GGS81Vaa6VcJCQhrKQz9YzL",
    splitSigner: "8tEiUw5CUTJCXz396m6jFq4hb9mEbmT8LMhip3wgpBzy",
    feeRecipient: "9G6ipHDLRPXpNWnBog6poarvZLjucXfwTBNtd1BGerAG",
    networkDomain: "9153d7c5242e94d5db756dc24bb60b5eca792c7bc7b9e847c05c9ce004b66a8f",
    bindingDelaySeconds: 0n,
  },
];

/** @throws {never} */
export function reviewedSolanaPrizeProgram(network: string): ReviewedSolanaPrizeProgram | undefined {
  return REVIEWED_SOLANA_PRIZE_PROGRAMS.find((entry) => entry.network === network);
}
