// spec/contracts/solanaEscrow.md, "A Token-2022 mint has at most metadata extensions and no active authority, and its token accounts at most ImmutableOwner"
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import test from "node:test";
import anchor from "@coral-xyz/anchor";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { ownerPlan } from "../scripts/owner-plan.mjs";

const { BN } = anchor;
const idl = JSON.parse(readFileSync(new URL("../idl/slop_escrow.json", import.meta.url), "utf8"));
const programId = new PublicKey(idl.address);
const coder = new anchor.Program(idl, { connection: {} }).coder.accounts;
const hash = (value) => createHash("sha256").update(value).digest();
const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds, programId)[0];

async function world(mintOwner) {
  const owner = Keypair.generate().publicKey;
  const identity = Keypair.generate().publicKey;
  const fees = Keypair.generate().publicKey;
  const rotation = Keypair.generate().publicKey;
  const mint = Keypair.generate().publicKey;
  const projectDigest = hash("owner-plan-unit-project").toString("hex");
  const project = pda(Buffer.from("project"), owner.toBuffer(), hash("owner-plan-unit-project"), Buffer.from([0]));
  const vault = pda(Buffer.from("vault"), project.toBuffer());
  const code = Buffer.from("owner-plan-unit-program-code");
  const accounts = new Map();
  const put = (address, accountOwner, data, executable = false) =>
    accounts.set(address.toBase58(), { owner: accountOwner, data, executable });
  put(programId, new PublicKey("BPFLoader2111111111111111111111111111111111"), code, true);
  put(pda(Buffer.from("config")), programId, await coder.encode("config", {
    identityAuthority: identity, feeRecipient: fees, rotationAuthority: rotation, bump: 255,
  }));
  put(project, programId, await coder.encode("project", {
    owner, projectId: [...hash("owner-plan-unit-project")], network: [...hash("owner-plan-unit-domain")],
    identityAuthority: identity, feeRecipient: fees, mint,
    reserved: new BN(0), deposited: new BN(0), paid: new BN(0), payoutFees: new BN(0),
    withdrawnGross: new BN(0), withdrawalFees: new BN(0), bump: 255,
    bindingDelay: new BN(3600), pendingIdentityAuthority: SystemProgram.programId,
    rotationEffectiveAt: new BN(0), rotationConfirmed: false, rotationDelay: new BN(604800),
    purpose: { ordinary: {} }, monthlyCap: new BN(0), monthlyEnabled: true,
    accruedFees: new BN(0), monthlyOutstanding: new BN(0), pledgedOpen: new BN(0),
  }));
  put(mint, mintOwner, Buffer.alloc(82));
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => {
      const { id, method, params } = JSON.parse(body);
      let result = null;
      if (method === "getGenesisHash") result = "owner-plan-unit-genesis";
      else if (method === "getAccountInfo") {
        const account = accounts.get(params[0]);
        result = {
          context: { slot: 1 },
          value: account && {
            data: [account.data.toString("base64"), "base64"],
            executable: account.executable,
            lamports: 1_000_000,
            owner: account.owner.toBase58(),
            rentEpoch: 0,
          },
        };
      }
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const deployment = {
    programId: programId.toBase58(),
    projectPda: project.toBase58(),
    networkDomain: hash("owner-plan-unit-domain").toString("hex"),
    vault: vault.toBase58(),
    asset: mint.toBase58(),
    owner: owner.toBase58(),
    identityAuthority: identity.toBase58(),
    feeRecipient: fees.toBase58(),
    rotationAuthority: rotation.toBase58(),
    codeSha256: createHash("sha256").update(code).digest("hex"),
    upgradeAuthority: null,
    bindingDelaySeconds: "3600",
    rotationDelaySeconds: "604800",
  };
  const plan = (operation, extra = {}) => ownerPlan(
    { deployment, operation, ...extra },
    {
      rpcUrl: `http://127.0.0.1:${server.address().port}`,
      expectedGenesis: "owner-plan-unit-genesis",
      recentBlockhash: Keypair.generate().publicKey.toBase58(),
    },
  );
  return { owner, fees, mint, projectDigest, plan, close: () => server.close() };
}

const keysOf = (plan) => Transaction.from(Buffer.from(plan.transactionBase64, "base64"))
  .instructions.flatMap((instruction) => [
    instruction.programId.toBase58(),
    ...instruction.keys.map((key) => key.pubkey.toBase58()),
  ]);

test("owner plans encode the mint's own token program for a Token-2022 vault", async () => {
  const w = await world(TOKEN_2022_PROGRAM_ID);
  try {
    const tokenProgram = TOKEN_2022_PROGRAM_ID.toBase58();
    const ownerAta = getAssociatedTokenAddressSync(w.mint, w.owner, true, TOKEN_2022_PROGRAM_ID).toBase58();
    const feeAta = getAssociatedTokenAddressSync(w.mint, w.fees, true, TOKEN_2022_PROGRAM_ID).toBase58();
    const classicAta = getAssociatedTokenAddressSync(w.mint, w.owner, true).toBase58();
    const initialize = await w.plan("initialize", { projectDigest: w.projectDigest, monthlyCap: "60000000" });
    assert.equal(initialize.tokenProgram, tokenProgram);
    assert.ok(keysOf(initialize).includes(tokenProgram));
    assert.ok(!keysOf(initialize).includes(TOKEN_PROGRAM_ID.toBase58()));
    const deposit = await w.plan("deposit", { grossMicro: "1000" });
    assert.equal(deposit.tokenProgram, tokenProgram);
    assert.ok(keysOf(deposit).includes(tokenProgram));
    assert.ok(keysOf(deposit).includes(ownerAta));
    assert.ok(!keysOf(deposit).includes(classicAta));
    const withdraw = await w.plan("withdraw", { grossMicro: "1000" });
    assert.equal(withdraw.tokenProgram, tokenProgram);
    assert.ok(keysOf(withdraw).includes(ASSOCIATED_TOKEN_PROGRAM_ID.toBase58()));
    assert.ok(keysOf(withdraw).includes(tokenProgram));
    assert.ok(keysOf(withdraw).includes(ownerAta));
    const claim = await w.plan("claim-fees");
    assert.equal(claim.tokenProgram, tokenProgram);
    assert.ok(keysOf(claim).includes(tokenProgram));
    assert.ok(keysOf(claim).includes(feeAta));
  } finally {
    w.close();
  }
});

test("owner plans keep classic SPL encoding for a classic mint and refuse other mint owners", async () => {
  const classic = await world(TOKEN_PROGRAM_ID);
  try {
    const deposit = await classic.plan("deposit", { grossMicro: "1000" });
    assert.equal(deposit.tokenProgram, TOKEN_PROGRAM_ID.toBase58());
    assert.ok(keysOf(deposit).includes(
      getAssociatedTokenAddressSync(classic.mint, classic.owner, true).toBase58(),
    ));
  } finally {
    classic.close();
  }
  const foreign = await world(Keypair.generate().publicKey);
  try {
    await assert.rejects(foreign.plan("deposit", { grossMicro: "1000" }), /token program/i);
  } finally {
    foreign.close();
  }
});
