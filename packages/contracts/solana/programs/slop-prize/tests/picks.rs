mod common;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::system_program;
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::spl_token;
use common::*;
use slop_prize::events::*;
use slop_prize::math::fee_for;
use slop_prize::state::{Award, AwardRule, Entry, PicksBatch, Prize};
use slop_prize::{
    accounts, instruction, PrizeError, FROZEN_LONG_STOP, MAX_PICKS_ENTRIES, MIN_PAYOUT_PERIOD,
    UNCLAIMED_AFTER,
};
use solana_keypair::Keypair;
use solana_signer::Signer;

const NETWORK: [u8; 32] = [7; 32];
const ID: [u8; 32] = [9; 32];
const SPLIT_SIGNER: [u8; 32] = [3; 32];
const IDENTITY: [u8; 32] = [2; 32];
const ACCOUNT_NOT_INITIALIZED: u32 = anchor_lang::error::ErrorCode::AccountNotInitialized as u32;
const HOUR: i64 = 3_600;
const CONSTRAINT_SEEDS: u32 = anchor_lang::error::ErrorCode::ConstraintSeeds as u32;

struct Env {
    h: Harness,
    registrar: Keypair,
    owner: Keypair,
    mint: Pubkey,
    prize: Pubkey,
    window_end: i64,
    payout_deadline: i64,
}

fn config_key(h: &Harness) -> Pubkey {
    h.pda(&[b"config"])
}

fn staging_key(h: &Harness, prize: &Pubkey, stager: &Pubkey) -> Pubkey {
    h.pda(&[b"staging", prize.as_ref(), stager.as_ref()])
}

fn batch_key(h: &Harness, prize: &Pubkey, batch: u32) -> Pubkey {
    h.pda(&[b"batch", prize.as_ref(), &batch.to_le_bytes()])
}

fn split_key(h: &Harness, prize: &Pubkey) -> Pubkey {
    h.pda(&[b"split", prize.as_ref()])
}

fn award_key(h: &Harness, prize: &Pubkey, source: &[u8; 32]) -> Pubkey {
    h.pda(&[b"award", prize.as_ref(), source])
}

fn vault_key(h: &Harness, prize: &Pubkey) -> Pubkey {
    h.pda(&[b"vault", prize.as_ref()])
}

fn create_prize(env: &mut Env, id: [u8; 32], rule: AwardRule) -> Pubkey {
    let owner = env.owner.insecure_clone();
    let prize = env.h.pda(&[b"prize", owner.pubkey().as_ref(), &id]);
    let ix = env.h.ix(
        accounts::CreatePrize {
            owner: owner.pubkey(),
            config: config_key(&env.h),
            allowed_mint: env.h.pda(&[b"mint", env.mint.as_ref()]),
            mint: env.mint,
            prize,
            vault: vault_key(&env.h, &prize),
            token_program: spl_token::id(),
            system_program: system_program::ID,
        },
        instruction::CreatePrize {
            prize_id: id,
            window_start: env.h.now() - DAY,
            window_end: env.window_end,
            payout_deadline: env.payout_deadline,
            rule,
            stated_amount: 1_000,
        },
    );
    env.h.send(&[ix], &[&owner]).unwrap();
    prize
}

fn setup() -> Env {
    let mut h = Harness::new();
    let registrar = keypair(1);
    for k in [&registrar, &keypair(2), &keypair(3), &keypair(4)] {
        h.fund(&k.pubkey());
    }
    let authority = h.upgrade_authority.insecure_clone();
    let ix = h.ix(
        accounts::InitializeConfig {
            authority: authority.pubkey(),
            config: config_key(&h),
            program: h.program_id,
            program_data: program_data_address(&h.program_id),
            system_program: system_program::ID,
        },
        instruction::InitializeConfig {
            registrar: registrar.pubkey(),
            identity_authority: keypair(2).pubkey(),
            split_signer: keypair(3).pubkey(),
            fee_recipient: keypair(4).pubkey(),
            network: NETWORK,
            binding_delay: 0,
        },
    );
    h.send(&[ix], &[&authority]).unwrap();
    let mint = h.create_mint(6);
    let ix = h.ix(
        accounts::SetAllowedMint {
            registrar: registrar.pubkey(),
            payer: h.payer.pubkey(),
            config: config_key(&h),
            mint,
            allowed_mint: h.pda(&[b"mint", mint.as_ref()]),
            system_program: system_program::ID,
        },
        instruction::SetAllowedMint { allowed: true },
    );
    h.send(&[ix], &[&registrar]).unwrap();
    let owner = h.funded();
    let window_end = h.now() + 10 * DAY;
    let mut env = Env {
        h,
        registrar,
        owner,
        mint,
        prize: Pubkey::default(),
        window_end,
        payout_deadline: window_end + MIN_PAYOUT_PERIOD,
    };
    env.prize = create_prize(&mut env, ID, AwardRule::SponsorPicks);
    env
}

fn deposit_to(env: &mut Env, prize: &Pubkey, amount: u64) {
    let funder = env.h.funded();
    let source = env
        .h
        .create_token_account(&env.mint, &funder.pubkey(), amount);
    let ix = env.h.ix(
        accounts::Deposit {
            depositor: funder.pubkey(),
            prize: *prize,
            mint: env.mint,
            source,
            vault: vault_key(&env.h, prize),
            token_program: spl_token::id(),
        },
        instruction::Deposit { amount },
    );
    env.h.send(&[ix], &[&funder]).unwrap();
}

fn deposit(env: &mut Env, amount: u64) {
    let prize = env.prize;
    deposit_to(env, &prize, amount);
}

fn source(n: u64) -> [u8; 32] {
    let mut s = [0u8; 32];
    s[24..].copy_from_slice(&n.to_be_bytes());
    s
}

fn entry(n: u64) -> Entry {
    Entry {
        actor_id: 100 + n,
        gross: 10 * n,
        source_digest: source(n),
    }
}

fn entries(from: u64, count: u64) -> Vec<Entry> {
    (from..from + count).map(entry).collect()
}

fn total(list: &[Entry]) -> u64 {
    list.iter().map(|e| e.gross).sum()
}

fn signed_message(
    prefix: &[u8],
    prize: &Pubkey,
    root: &[u8; 32],
    total: u64,
    count: u32,
    number: u32,
) -> Vec<u8> {
    let mut m = prefix.to_vec();
    m.extend_from_slice(slop_prize::ID.as_ref());
    m.extend_from_slice(prize.as_ref());
    m.extend_from_slice(&NETWORK);
    m.extend_from_slice(root);
    m.extend_from_slice(&total.to_le_bytes());
    m.extend_from_slice(&count.to_le_bytes());
    m.extend_from_slice(&number.to_le_bytes());
    m
}

fn picks_message(prize: &Pubkey, root: &[u8; 32], total: u64, count: u32, batch: u32) -> Vec<u8> {
    signed_message(b"slop-prize-picks-v1", prize, root, total, count, batch)
}

fn split_message(prize: &Pubkey, root: &[u8; 32], total: u64, count: u32, round: u32) -> Vec<u8> {
    signed_message(b"slop-prize-split-v1", prize, root, total, count, round)
}

/// Opens `stager`'s staging account for `prize`, closing any earlier one first, and stages
/// `list` into it.
fn stage_on(env: &mut Env, prize: &Pubkey, stager: &Keypair, list: &[Entry]) {
    let staging = staging_key(&env.h, prize, &stager.pubkey());
    if env.h.exists(&staging) {
        let ix = env.h.ix(
            accounts::CloseStaging {
                stager: stager.pubkey(),
                staging,
            },
            instruction::CloseStaging {},
        );
        env.h.send(&[ix], &[stager]).unwrap();
    }
    let ix = env.h.ix(
        accounts::OpenStaging {
            stager: stager.pubkey(),
            prize: *prize,
            staging,
            system_program: system_program::ID,
        },
        instruction::OpenStaging {},
    );
    env.h.send(&[ix], &[stager]).unwrap();
    for chunk in list.chunks(15) {
        let ix = env.h.ix(
            accounts::StageEntries {
                stager: stager.pubkey(),
                staging,
            },
            instruction::StageEntries {
                entries: chunk.to_vec(),
            },
        );
        env.h.send(&[ix], &[stager]).unwrap();
    }
}

/// Stages `list` in the owner's staging account and returns the split signer's picks
/// attestation of it for `batch` and every entry's proof.
fn signed_picks(env: &mut Env, list: &[Entry], batch: u32) -> (Instruction, Vec<Vec<[u8; 32]>>) {
    let (prize, owner) = (env.prize, env.owner.insecure_clone());
    stage_on(env, &prize, &owner, list);
    let (root, proofs) = tree::build(list);
    let m = picks_message(&prize, &root, total(list), list.len() as u32, batch);
    (ed25519_ix(SPLIT_SIGNER, &m), proofs)
}

fn commit_picks_on(env: &Env, prize: &Pubkey, signer: &Pubkey, batch: u32) -> Instruction {
    env.h.ix(
        accounts::CommitPicks {
            owner: *signer,
            config: config_key(&env.h),
            prize: *prize,
            staging: staging_key(&env.h, prize, &env.owner.pubkey()),
            picks_batch: batch_key(&env.h, prize, batch),
            instructions: anchor_lang::solana_program::sysvar::instructions::ID,
            system_program: system_program::ID,
        },
        instruction::CommitPicks { batch },
    )
}

fn commit_picks_as(
    env: &mut Env,
    signer: &Keypair,
    attestation: &Instruction,
    batch: u32,
) -> Result<Vec<String>, u32> {
    let ix = commit_picks_on(env, &env.prize, &signer.pubkey(), batch);
    env.h.send_logs(&[attestation.clone(), ix], &[signer])
}

fn commit_picks(env: &mut Env, attestation: &Instruction, batch: u32) -> Result<Vec<String>, u32> {
    let owner = env.owner.insecure_clone();
    commit_picks_as(env, &owner, attestation, batch)
}

fn commit_pick_award(
    env: &mut Env,
    batch: u32,
    e: &Entry,
    index: u32,
    proof: &[[u8; 32]],
) -> Result<Vec<String>, u32> {
    let ix = env.h.ix(
        accounts::CommitPickAward {
            payer: env.h.payer.pubkey(),
            config: config_key(&env.h),
            prize: env.prize,
            picks_batch: batch_key(&env.h, &env.prize, batch),
            award: award_key(&env.h, &env.prize, &e.source_digest),
            system_program: system_program::ID,
        },
        instruction::CommitPickAward {
            batch,
            entry: *e,
            index,
            proof: proof.to_vec(),
        },
    );
    env.h.send_logs(&[ix], &[])
}

fn release(env: &mut Env, signer: &Keypair, batch: u32) -> Result<Vec<String>, u32> {
    let ix = env.h.ix(
        accounts::ReleaseUncommittedPicks {
            owner: signer.pubkey(),
            config: config_key(&env.h),
            prize: env.prize,
            picks_batch: batch_key(&env.h, &env.prize, batch),
        },
        instruction::ReleaseUncommittedPicks { batch },
    );
    env.h.send_logs(&[ix], &[signer])
}

fn set_frozen(env: &mut Env, frozen: bool) {
    let accounts = accounts::RegistrarOnly {
        registrar: env.registrar.pubkey(),
        config: config_key(&env.h),
    };
    let ix = if frozen {
        env.h.ix(accounts, instruction::Freeze {})
    } else {
        env.h.ix(accounts, instruction::Unfreeze {})
    };
    let registrar = env.registrar.insecure_clone();
    env.h.send(&[ix], &[&registrar]).unwrap();
}

fn withdraw(env: &mut Env, gross: u64) -> Result<(), u32> {
    let owner = env.owner.insecure_clone();
    let destination = get_associated_token_address(&owner.pubkey(), &env.mint);
    if !env.h.exists(&destination) {
        env.h.create_ata(&env.mint.clone(), &owner.pubkey(), 0);
    }
    let ix = env.h.ix(
        accounts::WithdrawUnused {
            owner: owner.pubkey(),
            prize: env.prize,
            mint: env.mint,
            vault: vault_key(&env.h, &env.prize),
            destination,
            token_program: spl_token::id(),
            split: None,
        },
        instruction::WithdrawUnused { gross },
    );
    env.h.send(&[ix], &[&owner])
}

fn prize(env: &Env) -> Prize {
    env.h.account(&env.prize)
}

fn batch(env: &Env, n: u32) -> PicksBatch {
    env.h.account(&batch_key(&env.h, &env.prize, n))
}

/// A picks prize holding 10,000 with batch 1 (entries 1 to 5) committed at the window end.
fn committed() -> (Env, Vec<Entry>, Vec<Vec<[u8; 32]>>) {
    let mut env = setup();
    deposit(&mut env, 10_000);
    env.h.set_time(env.window_end);
    let list = entries(1, 5);
    let (attestation, proofs) = signed_picks(&mut env, &list, 1);
    commit_picks(&mut env, &attestation, 1).unwrap();
    (env, list, proofs)
}

#[test]
fn commit_picks_refuses() {
    let mut env = setup();
    deposit(&mut env, 1_000);
    let list = entries(1, 5);
    let (root, _) = tree::build(&list);
    let (good, _) = signed_picks(&mut env, &list, 1);

    let split_prize = create_prize(&mut env, [8; 32], AwardRule::Split);
    deposit_to(&mut env, &split_prize, 1_000);
    let owner = env.owner.insecure_clone();
    stage_on(&mut env, &split_prize, &owner, &list);
    env.h.set_time(env.window_end);
    let on_split = ed25519_ix(
        SPLIT_SIGNER,
        &picks_message(&split_prize, &root, total(&list), 5, 1),
    );
    let ix = commit_picks_on(&env, &split_prize, &owner.pubkey(), 1);
    assert_eq!(
        env.h.send(&[on_split, ix], &[&owner]),
        Err(code(PrizeError::InvalidInput))
    );

    let stranger = env.h.funded();
    assert_eq!(
        commit_picks_as(&mut env, &stranger, &good, 1),
        Err(code(PrizeError::Unauthorized))
    );

    env.h.set_time(env.window_end - 1);
    assert_eq!(
        commit_picks(&mut env, &good, 1),
        Err(code(PrizeError::TooEarly))
    );
    env.h.set_time(env.payout_deadline);
    assert_eq!(
        commit_picks(&mut env, &good, 1),
        Err(code(PrizeError::WindowClosed))
    );
    env.h.set_time(env.window_end);

    for wrong in [0u32, 2] {
        let m = picks_message(&env.prize, &root, total(&list), 5, wrong);
        let attestation = ed25519_ix(SPLIT_SIGNER, &m);
        assert_eq!(
            commit_picks(&mut env, &attestation, wrong),
            Err(code(PrizeError::InvalidInput))
        );
    }

    let many = entries(1, MAX_PICKS_ENTRIES as u64 + 1);
    let (over, _) = signed_picks(&mut env, &many, 1);
    assert_eq!(
        commit_picks(&mut env, &over, 1),
        Err(code(PrizeError::InvalidInput))
    );
    let prize_key = env.prize;
    stage_on(&mut env, &prize_key, &owner, &[]);
    let empty = ed25519_ix(SPLIT_SIGNER, &picks_message(&env.prize, &[0; 32], 0, 0, 1));
    assert_eq!(
        commit_picks(&mut env, &empty, 1),
        Err(code(PrizeError::InvalidInput))
    );

    let mut large = entries(1, 2);
    large[1].gross = 1_000;
    let (rich, _) = signed_picks(&mut env, &large, 1);
    assert_eq!(
        commit_picks(&mut env, &rich, 1),
        Err(code(PrizeError::InsufficientFreeBalance))
    );

    let (good, _) = signed_picks(&mut env, &list, 1);
    for bad in [
        ed25519_ix(
            IDENTITY,
            &picks_message(&env.prize, &root, total(&list), 5, 1),
        ),
        ed25519_ix(
            SPLIT_SIGNER,
            &picks_message(&env.prize, &root, total(&list), 5, 2),
        ),
        ed25519_ix(
            SPLIT_SIGNER,
            &picks_message(&split_prize, &root, total(&list), 5, 1),
        ),
        ed25519_ix(
            SPLIT_SIGNER,
            &picks_message(&env.prize, &root, total(&list) + 1, 5, 1),
        ),
        ed25519_ix(
            SPLIT_SIGNER,
            &picks_message(&env.prize, &root, total(&list), 4, 1),
        ),
        ed25519_ix(
            SPLIT_SIGNER,
            &picks_message(&env.prize, &[1; 32], total(&list), 5, 1),
        ),
        ed25519_ix(
            SPLIT_SIGNER,
            &split_message(&env.prize, &root, total(&list), 5, 1),
        ),
    ] {
        env.h.warp(1);
        assert_eq!(
            commit_picks(&mut env, &bad, 1),
            Err(code(PrizeError::InvalidAttestation))
        );
    }

    set_frozen(&mut env, true);
    assert_eq!(
        commit_picks(&mut env, &good, 1),
        Err(code(PrizeError::Frozen))
    );
    set_frozen(&mut env, false);
    commit_picks(&mut env, &good, 1).unwrap();
    assert_eq!(prize(&env).picks_batches, 1);

    for first in [5u64, 3] {
        let mut next = entries(6, 3);
        next[0] = entry(first);
        let (attestation, _) = signed_picks(&mut env, &next, 2);
        assert_eq!(
            commit_picks(&mut env, &attestation, 2),
            Err(code(PrizeError::SourceNotIncreasing))
        );
    }
    let (attestation, _) = signed_picks(&mut env, &entries(6, 3), 2);
    commit_picks(&mut env, &attestation, 2).unwrap();
    assert_eq!(prize(&env).picks_batches, 2);
}

#[test]
fn commit_picks_reserves_at_once_and_records_batch() {
    let mut env = setup();
    deposit(&mut env, 10_000);
    env.h.set_time(env.window_end + HOUR);
    let first = entries(1, 5);
    let (attestation, _) = signed_picks(&mut env, &first, 1);
    let (root, _) = tree::build(&first);
    let owner = env.owner.pubkey();
    let staging = staging_key(&env.h, &env.prize, &owner);
    let before = env.h.svm.get_balance(&owner).unwrap();
    let staging_rent = env.h.svm.get_balance(&staging).unwrap();
    let batch_rent = env
        .h
        .svm
        .minimum_balance_for_rent_exemption(8 + <PicksBatch as anchor_lang::Space>::INIT_SPACE);
    let logs = commit_picks(&mut env, &attestation, 1).unwrap();
    assert!(!env.h.exists(&staging));
    assert_eq!(
        env.h.svm.get_balance(&owner).unwrap(),
        before + staging_rent - batch_rent
    );
    let t1 = total(&first);
    let p = prize(&env);
    assert_eq!(
        (
            p.free,
            p.reserved_lists,
            p.picks_batches,
            p.last_pick_source
        ),
        (10_000 - t1, t1, 1, source(5))
    );
    let b = batch(&env, 1);
    assert_eq!(
        (
            b.prize,
            b.batch,
            b.root,
            b.total,
            b.count,
            b.committed_at,
            b.awarded,
            b.released
        ),
        (env.prize, 1, root, t1, 5, env.h.now(), 0, false)
    );
    let e = &events::<PicksCommitted>(&logs)[0];
    assert_eq!(
        (e.prize, e.batch, e.root, e.total, e.count, e.committed_at),
        (env.prize, 1, root, t1, 5, env.h.now())
    );

    env.h.warp(DAY);
    let second = entries(6, 3);
    let (attestation, _) = signed_picks(&mut env, &second, 2);
    let (root2, _) = tree::build(&second);
    commit_picks(&mut env, &attestation, 2).unwrap();
    let t2 = total(&second);
    let p = prize(&env);
    assert_eq!(
        (
            p.free,
            p.reserved_lists,
            p.picks_batches,
            p.last_pick_source
        ),
        (10_000 - t1 - t2, t1 + t2, 2, source(8))
    );
    let b2 = batch(&env, 2);
    assert_eq!(
        (b2.batch, b2.root, b2.total, b2.count, b2.committed_at),
        (2, root2, t2, 3, env.h.now())
    );
    assert_eq!(batch(&env, 1).committed_at, env.h.now() - DAY);
    let (attestation, _) = signed_picks(&mut env, &entries(9, 1), 2);
    assert_eq!(commit_picks(&mut env, &attestation, 2), Err(ACCOUNT_IN_USE));
}

#[test]
fn pick_award_commit() {
    let (mut env, list, proofs) = committed();
    let committed_at = batch(&env, 1).committed_at;
    env.h.warp(HOUR);

    assert_eq!(
        commit_pick_award(&mut env, 2, &list[1], 1, &proofs[1]),
        Err(ACCOUNT_NOT_INITIALIZED)
    );
    let mut flipped = proofs[1].clone();
    flipped[0][0] ^= 1;
    assert_eq!(
        commit_pick_award(&mut env, 1, &list[1], 1, &flipped),
        Err(code(PrizeError::InvalidProof))
    );
    assert_eq!(
        commit_pick_award(&mut env, 1, &list[1], 2, &proofs[1]),
        Err(code(PrizeError::InvalidProof))
    );
    let mut richer = list[1];
    richer.gross += 1;
    assert_eq!(
        commit_pick_award(&mut env, 1, &richer, 1, &proofs[1]),
        Err(code(PrizeError::InvalidProof))
    );
    set_frozen(&mut env, true);
    assert_eq!(
        commit_pick_award(&mut env, 1, &list[1], 1, &proofs[1]),
        Err(code(PrizeError::Frozen))
    );
    set_frozen(&mut env, false);

    let before = prize(&env);
    let logs = commit_pick_award(&mut env, 1, &list[1], 1, &proofs[1]).unwrap();
    let after = prize(&env);
    let gross = list[1].gross;
    let fee = fee_for(gross);
    let key = award_key(&env.h, &env.prize, &list[1].source_digest);
    let a: Award = env.h.account(&key);
    assert_eq!(
        (
            a.prize,
            a.source_digest,
            a.actor_id,
            a.gross,
            a.fee,
            a.committed_at,
            a.paid,
            a.reclaimed
        ),
        (
            env.prize,
            list[1].source_digest,
            list[1].actor_id,
            gross,
            fee,
            committed_at,
            false,
            false
        )
    );
    assert_eq!(
        (
            after.reserved_lists,
            after.reserved_principal,
            after.reserved_fees,
            after.free
        ),
        (
            before.reserved_lists - gross,
            before.reserved_principal + gross - fee,
            before.reserved_fees + fee,
            before.free
        )
    );
    assert_eq!(batch(&env, 1).awarded, gross);
    let e = &events::<AwardCommitted>(&logs)[0];
    assert_eq!(
        (
            e.prize,
            e.award,
            e.source_digest,
            e.actor_id,
            e.gross,
            e.fee,
            e.committed_at
        ),
        (
            env.prize,
            key,
            list[1].source_digest,
            list[1].actor_id,
            gross,
            fee,
            committed_at
        )
    );
    env.h.warp(1);
    assert_eq!(
        commit_pick_award(&mut env, 1, &list[1], 1, &proofs[1]),
        Err(ACCOUNT_IN_USE)
    );

    for (i, e) in list.iter().enumerate() {
        if i != 1 {
            commit_pick_award(&mut env, 1, e, i as u32, &proofs[i]).unwrap();
        }
    }
    let fees: u64 = list.iter().map(|e| fee_for(e.gross)).sum();
    let t = total(&list);
    assert_eq!(batch(&env, 1).awarded, t);
    let p = prize(&env);
    assert_eq!(
        (p.reserved_lists, p.reserved_principal, p.reserved_fees),
        (0, t - fees, fees)
    );
}

#[test]
fn awards_of_two_batches_keep_their_own_commit_times() {
    let (mut env, first, first_proofs) = committed();
    let first_at = batch(&env, 1).committed_at;
    env.h.warp(DAY);
    let second = entries(6, 4);
    let (attestation, second_proofs) = signed_picks(&mut env, &second, 2);
    commit_picks(&mut env, &attestation, 2).unwrap();
    let second_at = batch(&env, 2).committed_at;
    assert_eq!(
        commit_pick_award(&mut env, 1, &second[0], 0, &second_proofs[0]),
        Err(code(PrizeError::InvalidProof))
    );
    commit_pick_award(&mut env, 2, &second[0], 0, &second_proofs[0]).unwrap();
    commit_pick_award(&mut env, 1, &first[4], 4, &first_proofs[4]).unwrap();
    let a1: Award = env
        .h
        .account(&award_key(&env.h, &env.prize, &first[4].source_digest));
    let a2: Award = env
        .h
        .account(&award_key(&env.h, &env.prize, &second[0].source_digest));
    assert_eq!((a1.committed_at, a2.committed_at), (first_at, second_at));
    assert_eq!(
        (batch(&env, 1).awarded, batch(&env, 2).awarded),
        (first[4].gross, second[0].gross)
    );
}

#[test]
fn pick_award_refuses_another_prizes_batch() {
    let mut env = setup();
    let other = create_prize(&mut env, [8; 32], AwardRule::SponsorPicks);
    deposit(&mut env, 1_000);
    deposit_to(&mut env, &other, 1_000);
    env.h.set_time(env.window_end);
    let list = entries(1, 3);
    let (attestation, proofs) = signed_picks(&mut env, &list, 1);
    commit_picks(&mut env, &attestation, 1).unwrap();
    let owner = env.owner.insecure_clone();
    let other_list = entries(10, 2);
    stage_on(&mut env, &other, &owner, &other_list);
    let (root, _) = tree::build(&other_list);
    let m = picks_message(&other, &root, total(&other_list), 2, 1);
    let ix = commit_picks_on(&env, &other, &owner.pubkey(), 1);
    env.h
        .send(&[ed25519_ix(SPLIT_SIGNER, &m), ix], &[&owner])
        .unwrap();
    let ix = env.h.ix(
        accounts::CommitPickAward {
            payer: env.h.payer.pubkey(),
            config: config_key(&env.h),
            prize: env.prize,
            picks_batch: batch_key(&env.h, &other, 1),
            award: award_key(&env.h, &env.prize, &list[0].source_digest),
            system_program: system_program::ID,
        },
        instruction::CommitPickAward {
            batch: 1,
            entry: list[0],
            index: 0,
            proof: proofs[0].clone(),
        },
    );
    assert_eq!(env.h.send(&[ix], &[]), Err(CONSTRAINT_SEEDS));
    assert!(!env
        .h
        .exists(&award_key(&env.h, &env.prize, &list[0].source_digest)));
    commit_pick_award(&mut env, 1, &list[0], 0, &proofs[0]).unwrap();
}

#[test]
fn release_uncommitted_picks() {
    let (mut env, list, proofs) = committed();
    let owner = env.owner.insecure_clone();
    assert_eq!(release(&mut env, &owner, 2), Err(ACCOUNT_NOT_INITIALIZED));
    let committed_at = batch(&env, 1).committed_at;
    commit_pick_award(&mut env, 1, &list[0], 0, &proofs[0]).unwrap();
    commit_pick_award(&mut env, 1, &list[3], 3, &proofs[3]).unwrap();
    let awarded = list[0].gross + list[3].gross;
    env.h.set_time(committed_at + UNCLAIMED_AFTER - 1);
    assert_eq!(
        release(&mut env, &owner, 1),
        Err(code(PrizeError::TooEarly))
    );
    env.h.set_time(committed_at + UNCLAIMED_AFTER);
    let stranger = env.h.funded();
    assert_eq!(
        release(&mut env, &stranger, 1),
        Err(code(PrizeError::Unauthorized))
    );
    let before = prize(&env);
    let logs = release(&mut env, &owner, 1).unwrap();
    let after = prize(&env);
    let rest = total(&list) - awarded;
    assert_eq!(
        (after.free, after.reserved_lists),
        (before.free + rest, before.reserved_lists - rest)
    );
    assert_eq!(after.reserved_lists, 0);
    assert!(batch(&env, 1).released);
    let e = &events::<UncommittedPicksReleased>(&logs)[0];
    assert_eq!((e.prize, e.batch, e.amount), (env.prize, 1, rest));
    env.h.warp(1);
    assert_eq!(
        release(&mut env, &owner, 1),
        Err(code(PrizeError::PicksReleased))
    );
    assert_eq!(
        commit_pick_award(&mut env, 1, &list[1], 1, &proofs[1]),
        Err(code(PrizeError::PicksReleased))
    );
    assert_eq!(prize(&env).free, after.free);
}

#[test]
fn release_uncommitted_picks_refused_while_frozen_until_the_long_stop() {
    let (mut env, list, _) = committed();
    let owner = env.owner.insecure_clone();
    let committed_at = batch(&env, 1).committed_at;
    env.h.set_time(committed_at + UNCLAIMED_AFTER);
    set_frozen(&mut env, true);
    assert_eq!(release(&mut env, &owner, 1), Err(code(PrizeError::Frozen)));
    env.h.set_time(committed_at + FROZEN_LONG_STOP - 1);
    assert_eq!(release(&mut env, &owner, 1), Err(code(PrizeError::Frozen)));
    assert!(!batch(&env, 1).released);
    assert_eq!(prize(&env).reserved_lists, total(&list));
    env.h.set_time(committed_at + FROZEN_LONG_STOP);
    let stranger = env.h.funded();
    assert_eq!(
        release(&mut env, &stranger, 1),
        Err(code(PrizeError::Unauthorized))
    );
    let before = prize(&env);
    release(&mut env, &owner, 1).unwrap();
    let after = prize(&env);
    assert!(batch(&env, 1).released);
    assert_eq!(
        (after.free, after.reserved_lists),
        (before.free + total(&list), 0)
    );
}

#[test]
fn picks_prize_withdrawable_from_payout_deadline_for_free_funds_only() {
    let (mut env, list, _) = committed();
    let t = total(&list);
    env.h.set_time(env.payout_deadline - 1);
    assert_eq!(withdraw(&mut env, 10), Err(code(PrizeError::Locked)));
    env.h.set_time(env.payout_deadline);
    let free = 10_000 - t;
    assert_eq!(
        withdraw(&mut env, free + 1),
        Err(code(PrizeError::InsufficientFreeBalance))
    );
    withdraw(&mut env, free).unwrap();
    let p = prize(&env);
    assert_eq!((p.free, p.reserved_lists), (0, t));
    assert_eq!(
        env.h.token_balance(&vault_key(&env.h, &env.prize)),
        t + fee_for(free)
    );
}

#[test]
fn split_and_picks_attestations_are_not_interchangeable() {
    let mut env = setup();
    deposit(&mut env, 1_000);
    let split_prize = create_prize(&mut env, [8; 32], AwardRule::Split);
    deposit_to(&mut env, &split_prize, 1_000);
    env.h.set_time(env.window_end);
    let list = entries(1, 3);
    let (root, _) = tree::build(&list);
    signed_picks(&mut env, &list, 1);
    let as_split = ed25519_ix(
        SPLIT_SIGNER,
        &split_message(&env.prize, &root, total(&list), 3, 1),
    );
    assert_eq!(
        commit_picks(&mut env, &as_split, 1),
        Err(code(PrizeError::InvalidAttestation))
    );

    let stager = env.h.funded();
    stage_on(&mut env, &split_prize, &stager, &list);
    let as_picks = ed25519_ix(
        SPLIT_SIGNER,
        &picks_message(&split_prize, &root, total(&list), 3, 1),
    );
    let propose = env.h.ix(
        accounts::ProposeSplit {
            proposer: stager.pubkey(),
            config: config_key(&env.h),
            prize: split_prize,
            staging: staging_key(&env.h, &split_prize, &stager.pubkey()),
            split: split_key(&env.h, &split_prize),
            instructions: anchor_lang::solana_program::sysvar::instructions::ID,
            system_program: system_program::ID,
        },
        instruction::ProposeSplit {},
    );
    assert_eq!(
        env.h.send(&[as_picks, propose.clone()], &[&stager]),
        Err(code(PrizeError::InvalidAttestation))
    );
    let right = ed25519_ix(
        SPLIT_SIGNER,
        &split_message(&split_prize, &root, total(&list), 3, 1),
    );
    env.h.send(&[right, propose], &[&stager]).unwrap();
}
