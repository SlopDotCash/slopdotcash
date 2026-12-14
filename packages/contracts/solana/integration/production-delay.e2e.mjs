import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import anchor from "@coral-xyz/anchor";
import {
  createAccount,
  createMint,
  getAccount,
  mintTo,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  Ed25519Program,
  Keypair,
  PublicKey,
  SYSVAR_INSTRUCTIONS_PUBKEY,
  SystemProgram,
  sendAndConfirmTransaction,
  Transaction,
} from "@solana/web3.js";
import { configPlan, migratePlan } from "../scripts/config-plan.mjs";
import {
  configAddress,
  configFees,
  configIdentity,
  configRotation,
  expectedDeployment,
  initializeConfig,
} from "./deployment.mjs";
import { prePledgeProject, vaultAddress } from "./pledge-preload.mjs";

// Runs only against the deployable build (no `short-delay-for-tests` feature).
const { AnchorProvider, Program, BN } = anchor;
const provider = AnchorProvider.env();
const payer = provider.wallet.payer;
const program = new Program(
  JSON.parse(readFileSync("target/idl/slop_escrow.json")),
  provider,
);
const hash = (s) => [...createHash("sha256").update(s).digest()];
const pda = (...seeds) =>
  PublicKey.findProgramAddressSync(seeds, program.programId)[0];

// This suite runs first on a fresh validator, before any Config exists.
test("only the upgrade authority initializes the Config, exactly once", async () => {
  const stranger = Keypair.generate();
  await sendAndConfirmTransaction(
    provider.connection,
    new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: payer.publicKey,
        toPubkey: stranger.publicKey,
        lamports: 1_000_000_000,
      }),
    ),
    [payer],
  );
  await assert.rejects(
    initializeConfig(program, { authority: stranger }),
    /NotUpgradeAuthority/,
  );
  assert.equal(
    await provider.connection.getAccountInfo(configAddress(program.programId)),
    null,
  );
  // The identity authority and the fee recipient must be distinct, non-default keys.
  await assert.rejects(
    initializeConfig(program, { fees: configIdentity.publicKey }),
    /InvalidIdentity/,
  );
  await assert.rejects(
    initializeConfig(program, { rotation: configFees.publicKey }),
    /InvalidIdentity/,
  );
  await assert.rejects(
    initializeConfig(program, { rotation: configIdentity.publicKey }),
    /InvalidIdentity/,
  );
  // The human runbook path: config-plan builds the unsigned transaction and the
  // upgrade authority signs it.
  const reviewed = {
    programId: program.programId.toBase58(),
    ...expectedDeployment,
    identityAuthority: configIdentity.publicKey.toBase58(),
    feeRecipient: configFees.publicKey.toBase58(),
  };
  const runtime = async () => ({
    rpcUrl: provider.connection.rpcEndpoint,
    expectedGenesis: await provider.connection.getGenesisHash(),
    recentBlockhash: (await provider.connection.getLatestBlockhash()).blockhash,
  });
  const plan = await configPlan(reviewed, await runtime());
  assert.equal(plan.requiredSigner, payer.publicKey.toBase58());
  const transaction = Transaction.from(
    Buffer.from(plan.transactionBase64, "base64"),
  );
  assert.equal(
    transaction.signatures.every((s) => s.signature === null),
    true,
  );
  await provider.connection.confirmTransaction(
    await sendAndConfirmTransaction(provider.connection, transaction, [payer]),
    "finalized",
  );
  await assert.rejects(
    configPlan(reviewed, await runtime()),
    /Config already exists/,
  );
  const config = await program.account.config.fetch(
    configAddress(program.programId),
  );
  assert.equal(
    config.identityAuthority.toBase58(),
    configIdentity.publicKey.toBase58(),
  );
  assert.equal(config.feeRecipient.toBase58(), configFees.publicKey.toBase58());
  assert.equal(
    config.rotationAuthority.toBase58(),
    configRotation.publicKey.toBase58(),
  );
  // No second initialization, and no update instruction exists.
  await assert.rejects(initializeConfig(program), /already in use|0x0/);
  await assert.rejects(
    initializeConfig(program, {
      identity: Keypair.generate().publicKey,
      fees: Keypair.generate().publicKey,
    }),
    /already in use|0x0/,
  );
});

test("the deployable build permits immediate payment and rotation and rejects invalid delay bounds", async () => {
  const mint = await createMint(
    provider.connection,
    payer,
    payer.publicKey,
    null,
    6,
  );
  const initialize = async (delay, rotationDelay = 3600, bounty = false) => {
    const id = hash(`production-delay:${delay}:${rotationDelay}`);
    const project = pda(
      Buffer.from("project"),
      payer.publicKey.toBuffer(),
      Buffer.from(id),
      Buffer.from([bounty ? 1 : 0]),
    );
    await program.methods
      .initialize(
        id,
        hash("solana:localnet:escrow-v2"),
        configIdentity.publicKey,
        configFees.publicKey,
        new BN(delay),
        new BN(rotationDelay),
        bounty ? { bounty: {} } : { ordinary: {} },
      )
      .accountsStrict({
        owner: payer.publicKey,
        project,
        mint,
        vault: pda(Buffer.from("vault"), project.toBuffer()),
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
        config: configAddress(program.programId),
      })
      .rpc();
    return project;
  };
  await assert.rejects(initialize(-1), /InvalidDelay/);
  await assert.rejects(initialize(30 * 86400 + 1), /InvalidDelay/);
  await assert.rejects(initialize(0, -1), /InvalidDelay/);
  await assert.rejects(initialize(0, 90 * 86400 + 1), /InvalidDelay/);
  const project = await initialize(0, 0);
  const vault = pda(Buffer.from("vault"), project.toBuffer());
  const wallet = Keypair.generate();
  const source = await createAccount(
    provider.connection,
    payer,
    mint,
    payer.publicKey,
  );
  const destination = await createAccount(
    provider.connection,
    payer,
    mint,
    wallet.publicKey,
  );
  const feeAccount = await createAccount(
    provider.connection,
    payer,
    mint,
    configFees.publicKey,
  );
  const actorSeed = new BN(101).toArrayLike(Buffer, "le", 8);
  const binding = pda(Buffer.from("wallet"), project.toBuffer(), actorSeed);
  const fundedAward = async (label) => {
    await mintTo(provider.connection, payer, mint, source, payer, 1000n);
    await program.methods
      .deposit(new BN(1000))
      .accountsStrict({
        depositor: payer.publicKey,
        project,
        mint,
        source,
        vault,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();
    const origin = Buffer.from(hash(label));
    const awardId = createHash("sha256")
      .update(
        Buffer.concat([
          Buffer.from("slop-escrow-award"),
          project.toBuffer(),
          origin,
        ]),
      )
      .digest();
    const obligation = pda(Buffer.from("award"), project.toBuffer(), awardId);
    const commit = await program.methods
      .commit([...awardId], [...origin], new BN(101), new BN(1000))
      .accountsStrict({
        owner: payer.publicKey,
        project,
        vault,
        obligation,
        origin: pda(Buffer.from("origin"), project.toBuffer(), origin),
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    return { obligation, commit };
  };
  const { obligation, commit } = await fundedAward("immediate-payment");
  const bind = await program.methods
    .bindWallet(
      new BN(101),
      hash("solana:localnet:escrow-v2"),
      new BN(0),
      hash("immediate-claim"),
      new BN(Math.floor(Date.now() / 1000) + 3600),
    )
    .accountsStrict({
      payer: payer.publicKey,
      identityAuthority: configIdentity.publicKey,
      destination: wallet.publicKey,
      project,
      binding,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  const payAccounts = {
    project,
    obligation,
    binding,
    mint,
    vault,
    destination,
    tokenProgram: TOKEN_PROGRAM_ID,
    veto: pda(
      Buffer.from("veto"),
      project.toBuffer(),
      actorSeed,
      new BN(1).toArrayLike(Buffer, "le", 8),
    ),
  };
  const pay = await program.methods
    .pay(new BN(1))
    .accountsStrict(payAccounts)
    .instruction();
  // Same transaction: no slot or time can pass between commitment, binding and payment.
  await sendAndConfirmTransaction(
    provider.connection,
    new Transaction().add(commit, bind, pay),
    [payer, configIdentity, wallet],
  );
  assert.equal(
    (await getAccount(provider.connection, destination)).amount,
    980n,
  );
  // The fee accrues in the vault; anyone moves it to the fee recipient's account.
  assert.equal(
    (await program.account.project.fetch(project)).accruedFees.toString(),
    "20",
  );
  assert.equal((await getAccount(provider.connection, feeAccount)).amount, 0n);
  await program.methods
    .claimFees()
    .accountsStrict({
      project,
      mint,
      vault,
      feeAccount,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc();
  assert.equal((await getAccount(provider.connection, feeAccount)).amount, 20n);
  assert.equal(
    (await program.account.project.fetch(project)).reserved.toString(),
    "0",
  );
  await assert.rejects(
    program.methods.pay(new BN(1)).accountsStrict(payAccounts).rpc(),
    /AlreadyPaid/,
  );
  // spec/contracts/solanaEscrow.md, "One Solana payout authorization binds once per ordinary project and claim"
  const second = await initialize(3600, 0);
  const bounty = await initialize(3600, 0, true);
  const digest = Buffer.from(hash("automatic-claim"));
  const claim = "a78246fa-4791-43e6-8479-39ee75d74ab6";
  const nonce = "cfc8e61f-47ec-462b-b743-3b5c87adc17d";
  const expiry = "2026-11-21T00:42:01.723Z";
  const signed = Buffer.from(
    `Authorize Slop automatic contributor payouts\nAudience: slop.cash\nGitHub actor: 101\nChain: solana\nWallet: ${wallet.publicKey}\nClaim: ${claim}\nDigest: ${digest.toString("hex")}\nNonce: ${nonce}\nExpires: ${expiry}`,
  );
  const authorization = Ed25519Program.createInstructionWithPrivateKey({
    privateKey: wallet.secretKey,
    message: signed,
  });
  const automatic = (vaultProject, version, challenge = nonce, proof = [authorization]) =>
    program.methods
      .bindAuthorizedWallet(
        new BN(101),
        hash("solana:localnet:escrow-v2"),
        new BN(version),
        [...digest],
        new BN(Math.floor(Date.now() / 1000) + 3600),
        claim,
        challenge,
        expiry,
      )
      .accountsStrict({
        payer: payer.publicKey,
        identityAuthority: configIdentity.publicKey,
        destination: wallet.publicKey,
        project: vaultProject,
        binding: pda(Buffer.from("wallet"), vaultProject.toBuffer(), actorSeed),
        authorization: pda(Buffer.from("wallet-proof"), vaultProject.toBuffer(), actorSeed, digest),
        instructions: SYSVAR_INSTRUCTIONS_PUBKEY,
        systemProgram: SystemProgram.programId,
      })
      .preInstructions(proof)
      .signers([configIdentity])
      .rpc();
  await assert.rejects(automatic(bounty, 0), /WrongPurpose/);
  await assert.rejects(automatic(project, 1, nonce, []), /InvalidAttestation/);
  await assert.rejects(automatic(project, 1, claim), /InvalidAttestation/);
  await assert.rejects(automatic(project, 0), /StaleBinding/);
  await automatic(project, 1);
  await automatic(second, 0);
  const secondBinding = pda(Buffer.from("wallet"), second.toBuffer(), actorSeed);
  for (const [address, version] of [[binding, 2], [secondBinding, 1]]) {
    const active = await program.account.walletBinding.fetch(address);
    assert.equal(active.version.toNumber(), version);
    assert.ok(active.destination.equals(wallet.publicKey));
    assert.deepEqual(Buffer.from(active.claimDigest), digest);
  }
  await program.methods
    .vetoBinding(new BN(101), new BN(1))
    .accountsStrict({
      owner: payer.publicKey,
      project: second,
      binding: secondBinding,
      veto: pda(Buffer.from("veto"), second.toBuffer(), actorSeed, new BN(1).toArrayLike(Buffer, "le", 8)),
      obligation: null,
      systemProgram: SystemProgram.programId,
    })
    .rpc();
  await assert.rejects(automatic(second, 1), /already in use|0x0/);
  const award = await fundedAward("automatic-payment");
  const automaticPayment = await program.methods
    .pay(new BN(2))
    .accountsStrict({
      ...payAccounts,
      obligation: award.obligation,
      veto: pda(Buffer.from("veto"), project.toBuffer(), actorSeed, new BN(2).toArrayLike(Buffer, "le", 8)),
    })
    .instruction();
  await sendAndConfirmTransaction(
    provider.connection,
    new Transaction().add(award.commit, automaticPayment),
    [payer],
  );
  assert.equal((await getAccount(provider.connection, destination)).amount, 1960n);
  assert.equal((await program.account.project.fetch(project)).accruedFees.toNumber(), 20);
  assert.equal((await program.account.walletBinding.fetch(binding)).paidVersion.toNumber(), 2);
  await program.methods
    .bindWallet(
      new BN(101),
      hash("solana:localnet:escrow-v2"),
      new BN(2),
      hash("replacement-claim"),
      new BN(Math.floor(Date.now() / 1000) + 3600),
    )
    .accountsStrict({
      payer: payer.publicKey,
      identityAuthority: configIdentity.publicKey,
      destination: wallet.publicKey,
      project,
      binding,
      systemProgram: SystemProgram.programId,
    })
    .signers([configIdentity, wallet])
    .rpc();
  await assert.rejects(automatic(project, 3), /already in use|0x0/);
  assert.equal((await program.account.walletBinding.fetch(binding)).version.toNumber(), 3);
  const next = Keypair.generate().publicKey;
  const propose = await program.methods
    .proposeAuthorityRotation(next)
    .accountsStrict({
      owner: payer.publicKey,
      project,
      config: configAddress(program.programId),
    })
    .instruction();
  const confirm = await program.methods
    .confirmAuthorityRotation()
    .accountsStrict({
      rotationAuthority: configRotation.publicKey,
      project,
      config: configAddress(program.programId),
    })
    .instruction();
  const execute = await program.methods
    .executeAuthorityRotation()
    .accountsStrict({ project })
    .instruction();
  await sendAndConfirmTransaction(
    provider.connection,
    new Transaction().add(propose, confirm, execute),
    [payer, configRotation],
  );
  assert.equal(
    (await program.account.project.fetch(project)).identityAuthority.toBase58(),
    next.toBase58(),
  );
});

test("the exact deployable program migrates a funded 332-byte Project without changing its vault", async () => {
  const connection = provider.connection;
  const vault = vaultAddress(prePledgeProject);
  const [before, held] = await connection.getMultipleAccountsInfo(
    [prePledgeProject, vault],
    "finalized",
  );
  assert.ok(before && held);
  assert.equal(before.data.length, 332);
  const input = {
    ...expectedDeployment,
    programId: program.programId.toBase58(),
    payer: payer.publicKey.toBase58(),
  };
  const makePlan = async () =>
    migratePlan(input, {
      rpcUrl: connection.rpcEndpoint,
      expectedGenesis: await connection.getGenesisHash(),
      recentBlockhash: (await connection.getLatestBlockhash("finalized")).blockhash,
    });
  const plan = await makePlan();
  assert.deepEqual(plan.transactions.map(({ project }) => project), [
    prePledgeProject.toBase58(),
  ]);
  const transaction = Transaction.from(
    Buffer.from(plan.transactions[0].transactionBase64, "base64"),
  );
  const signature = await sendAndConfirmTransaction(connection, transaction, [payer], {
    commitment: "finalized",
  });
  const receipt = await connection.getTransaction(signature, {
    commitment: "finalized",
  });
  assert.ok(receipt?.meta && receipt.meta.err === null);
  const [after, stillHeld] = await connection.getMultipleAccountsInfo(
    [prePledgeProject, vault],
    "finalized",
  );
  assert.ok(after && stillHeld);
  assert.deepEqual(after.data, Buffer.concat([before.data, Buffer.alloc(8)]));
  const minimumRent = await connection.getMinimumBalanceForRentExemption(340);
  assert.equal(after.lamports, Math.max(before.lamports, minimumRent));
  assert.deepEqual(stillHeld, held);
  assert.deepEqual((await makePlan()).transactions, []);
});
