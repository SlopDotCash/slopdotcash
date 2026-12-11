mod common;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::solana_program::system_instruction;
use anchor_lang::system_program;
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::spl_token;
use common::*;
use slop_prize::events::*;
use slop_prize::math::fee_for;
use slop_prize::state::{Award, AwardRule, Entry, Prize, Split};
use slop_prize::{
    accounts, instruction, PrizeError, BACKSTOP, FROZEN_LONG_STOP, MIN_PAYOUT_PERIOD, SPLIT_REVIEW,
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
    env.prize = create_prize(&mut env, ID, AwardRule::Split);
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

fn message(prize: &Pubkey, root: &[u8; 32], total: u64, count: u32, round: u32) -> Vec<u8> {
    let mut m = b"slop-prize-split-v1".to_vec();
    m.extend_from_slice(slop_prize::ID.as_ref());
    m.extend_from_slice(prize.as_ref());
    m.extend_from_slice(&NETWORK);
    m.extend_from_slice(root);
    m.extend_from_slice(&total.to_le_bytes());
    m.extend_from_slice(&count.to_le_bytes());
    m.extend_from_slice(&round.to_le_bytes());
    m
}

fn stage_on(env: &mut Env, prize: &Pubkey, stager: &Keypair, list: &[Entry]) {
    let staging = staging_key(&env.h, prize, &stager.pubkey());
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

/// Stages `list` in `stager`'s staging account and returns the split signer's attestation of
/// it for `round` and every entry's proof.
fn signed_split(
    env: &mut Env,
    stager: &Keypair,
    list: &[Entry],
    round: u32,
) -> (Instruction, Vec<Vec<[u8; 32]>>) {
    let prize = env.prize;
    stage_on(env, &prize, stager, list);
    let (root, proofs) = tree::build(list);
    let total: u64 = list.iter().map(|e| e.gross).sum();
    let m = message(&prize, &root, total, list.len() as u32, round);
    (ed25519_ix(SPLIT_SIGNER, &m), proofs)
}

fn propose_on(env: &Env, prize: &Pubkey, proposer: &Pubkey) -> Instruction {
    env.h.ix(
        accounts::ProposeSplit {
            proposer: *proposer,
            config: config_key(&env.h),
            prize: *prize,
            staging: staging_key(&env.h, prize, proposer),
            split: split_key(&env.h, prize),
            instructions: anchor_lang::solana_program::sysvar::instructions::ID,
            system_program: system_program::ID,
        },
        instruction::ProposeSplit {},
    )
}

fn propose_ix(env: &Env, proposer: &Pubkey) -> Instruction {
    propose_on(env, &env.prize, proposer)
}

fn propose(
    env: &mut Env,
    proposer: &Keypair,
    attestation: &Instruction,
) -> Result<Vec<String>, u32> {
    let ix = propose_ix(env, &proposer.pubkey());
    env.h.send_logs(&[attestation.clone(), ix], &[proposer])
}

fn object(env: &mut Env, signer: &Keypair) -> Result<Vec<String>, u32> {
    let ix = env.h.ix(
        accounts::ObjectSplit {
            owner: signer.pubkey(),
            prize: env.prize,
            split: split_key(&env.h, &env.prize),
        },
        instruction::ObjectSplit {},
    );
    env.h.send_logs(&[ix], &[signer])
}

fn void(env: &mut Env, signer: &Keypair) -> Result<Vec<String>, u32> {
    let ix = env.h.ix(
        accounts::VoidSplit {
            registrar: signer.pubkey(),
            config: config_key(&env.h),
            split: split_key(&env.h, &env.prize),
        },
        instruction::VoidSplit {},
    );
    env.h.send_logs(&[ix], &[signer])
}

fn commit(env: &mut Env) -> Result<Vec<String>, u32> {
    let ix = env.h.ix(
        accounts::CommitSplit {
            config: config_key(&env.h),
            prize: env.prize,
            split: split_key(&env.h, &env.prize),
        },
        instruction::CommitSplit {},
    );
    env.h.send_logs(&[ix], &[])
}

fn award_ix(env: &Env, payer: &Pubkey, e: &Entry, index: u32, proof: &[[u8; 32]]) -> Instruction {
    env.h.ix(
        accounts::CommitSplitAward {
            payer: *payer,
            config: config_key(&env.h),
            prize: env.prize,
            split: split_key(&env.h, &env.prize),
            award: award_key(&env.h, &env.prize, &e.source_digest),
            system_program: system_program::ID,
        },
        instruction::CommitSplitAward {
            entry: *e,
            index,
            proof: proof.to_vec(),
        },
    )
}

fn commit_award(
    env: &mut Env,
    e: &Entry,
    index: u32,
    proof: &[[u8; 32]],
) -> Result<Vec<String>, u32> {
    let payer = env.h.payer.pubkey();
    let ix = award_ix(env, &payer, e, index, proof);
    env.h.send_logs(&[ix], &[])
}

fn release(env: &mut Env, signer: &Keypair) -> Result<Vec<String>, u32> {
    let ix = env.h.ix(
        accounts::ReleaseUncommittedSplit {
            owner: signer.pubkey(),
            config: config_key(&env.h),
            prize: env.prize,
            split: split_key(&env.h, &env.prize),
        },
        instruction::ReleaseUncommittedSplit {},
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

fn withdraw(env: &mut Env, with_split: bool, gross: u64) -> Result<(), u32> {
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
            split: with_split.then(|| split_key(&env.h, &env.prize)),
        },
        instruction::WithdrawUnused { gross },
    );
    env.h.send(&[ix], &[&owner])
}

fn split(env: &Env) -> Split {
    env.h.account(&split_key(&env.h, &env.prize))
}

fn prize(env: &Env) -> Prize {
    env.h.account(&env.prize)
}

fn total(list: &[Entry]) -> u64 {
    list.iter().map(|e| e.gross).sum()
}

/// A prize holding 10,000 with a five-entry split proposed at the window end.
fn proposed() -> (Env, Vec<Entry>, Vec<Vec<[u8; 32]>>) {
    let mut env = setup();
    deposit(&mut env, 10_000);
    env.h.set_time(env.window_end);
    let list = entries(1, 5);
    let stager = env.h.funded();
    let (attestation, proofs) = signed_split(&mut env, &stager, &list, 1);
    propose(&mut env, &stager, &attestation).unwrap();
    (env, list, proofs)
}

fn ed25519_with_indexes(seed: [u8; 32], m: &[u8], indexes: [u16; 3]) -> Instruction {
    let mut ix = ed25519_ix(seed, m);
    for (field, value) in [4usize, 8, 14].into_iter().zip(indexes) {
        ix.data[field..field + 2].copy_from_slice(&value.to_le_bytes());
    }
    ix
}

fn ed25519_two_signatures(seed: [u8; 32], m: &[u8]) -> Instruction {
    let signer = Keypair::new_from_array(seed);
    let signature = signer.sign_message(m);
    let header = 2 + 2 * 14;
    let public_key_at = header as u16;
    let signature_at = public_key_at + 32;
    let message_at = signature_at + 64;
    let mut data = vec![2u8, 0u8];
    for _ in 0..2 {
        for field in [
            signature_at,
            u16::MAX,
            public_key_at,
            u16::MAX,
            message_at,
            m.len() as u16,
            u16::MAX,
        ] {
            data.extend_from_slice(&field.to_le_bytes());
        }
    }
    data.extend_from_slice(signer.pubkey().as_ref());
    data.extend_from_slice(signature.as_ref());
    data.extend_from_slice(m);
    Instruction {
        program_id: ED25519_PROGRAM,
        accounts: vec![],
        data,
    }
}

#[test]
fn propose_refuses() {
    let mut env = setup();
    deposit(&mut env, 1_000);
    let list = entries(1, 5);
    let stager = env.h.funded();
    let (good, _) = signed_split(&mut env, &stager, &list, 1);
    let (root, _) = tree::build(&list);

    let picks = create_prize(&mut env, [8; 32], AwardRule::SponsorPicks);
    deposit_to(&mut env, &picks, 1_000);
    stage_on(&mut env, &picks, &stager, &list);
    let picks_attestation = ed25519_ix(SPLIT_SIGNER, &message(&picks, &root, total(&list), 5, 1));
    env.h.set_time(env.window_end);
    let ix = propose_on(&env, &picks, &stager.pubkey());
    assert_eq!(
        env.h.send(&[picks_attestation, ix], &[&stager]),
        Err(code(PrizeError::InvalidInput))
    );

    env.h.set_time(env.window_end - 1);
    assert_eq!(
        propose(&mut env, &stager, &good),
        Err(code(PrizeError::TooEarly))
    );
    let last = env.window_end + BACKSTOP - SPLIT_REVIEW;
    env.h.set_time(last);
    assert_eq!(
        propose(&mut env, &stager, &good),
        Err(code(PrizeError::WindowClosed))
    );
    env.h.set_time(env.window_end);

    let empty = env.h.funded();
    let key = env.prize;
    stage_on(&mut env, &key, &empty, &[]);
    assert_eq!(
        propose(&mut env, &empty, &good),
        Err(code(PrizeError::InvalidInput))
    );

    let big = env.h.funded();
    let mut large = entries(1, 2);
    large[1].gross = 1_000;
    let (over, _) = signed_split(&mut env, &big, &large, 1);
    assert_eq!(
        propose(&mut env, &big, &over),
        Err(code(PrizeError::InsufficientFreeBalance))
    );

    let m = message(&env.prize, &root, total(&list), 5, 1);
    for bad in [
        ed25519_ix(IDENTITY, &m),
        ed25519_ix(
            SPLIT_SIGNER,
            &message(&env.prize, &root, total(&list), 5, 2),
        ),
        ed25519_ix(SPLIT_SIGNER, &message(&picks, &root, total(&list), 5, 1)),
        ed25519_ix(
            SPLIT_SIGNER,
            &message(&env.prize, &root, total(&list) + 1, 5, 1),
        ),
        ed25519_ix(
            SPLIT_SIGNER,
            &message(&env.prize, &root, total(&list), 4, 1),
        ),
        ed25519_ix(
            SPLIT_SIGNER,
            &message(&env.prize, &[1; 32], total(&list), 5, 1),
        ),
    ] {
        env.h.warp(1);
        assert_eq!(
            propose(&mut env, &stager, &bad),
            Err(code(PrizeError::InvalidAttestation))
        );
    }

    set_frozen(&mut env, true);
    assert_eq!(
        propose(&mut env, &stager, &good),
        Err(code(PrizeError::Frozen))
    );
    set_frozen(&mut env, false);

    env.h.set_time(last - 1);
    let staging = staging_key(&env.h, &env.prize, &stager.pubkey());
    let rent_before = env.h.svm.get_balance(&stager.pubkey()).unwrap();
    let staging_rent = env.h.svm.get_balance(&staging).unwrap();
    let split_rent = env
        .h
        .svm
        .minimum_balance_for_rent_exemption(8 + <Split as anchor_lang::Space>::INIT_SPACE);
    let logs = propose(&mut env, &stager, &good).unwrap();
    assert!(!env.h.exists(&staging));
    assert_eq!(
        env.h.svm.get_balance(&stager.pubkey()).unwrap(),
        rent_before + staging_rent - split_rent
    );
    let s = split(&env);
    assert_eq!(
        (
            s.prize,
            s.root,
            s.total,
            s.count,
            s.round,
            s.proposed_at,
            s.committed_at,
            s.awarded
        ),
        (env.prize, root, total(&list), 5, 1, last - 1, 0, 0)
    );
    assert!(!s.objected && !s.voided && !s.committed && !s.released);
    let e = &events::<SplitProposed>(&logs)[0];
    assert_eq!(
        (e.prize, e.round, e.root, e.total, e.count, e.proposer),
        (env.prize, 1, root, total(&list), 5, stager.pubkey())
    );
    assert_eq!(prize(&env).free, 1_000);
}

#[test]
fn attestation_must_be_the_previous_instruction_with_one_signature() {
    let mut env = setup();
    deposit(&mut env, 1_000);
    env.h.set_time(env.window_end);
    let list = entries(1, 3);
    let stager = env.h.funded();
    let (good, _) = signed_split(&mut env, &stager, &list, 1);
    let (root, _) = tree::build(&list);
    let m = message(&env.prize, &root, total(&list), 3, 1);
    let ix = propose_ix(&env, &stager.pubkey());

    assert_eq!(
        env.h.send(&[ix.clone()], &[&stager]),
        Err(code(PrizeError::InvalidAttestation))
    );
    let between = system_instruction::transfer(&env.h.payer.pubkey(), &env.registrar.pubkey(), 1);
    assert_eq!(
        env.h.send(&[good.clone(), between, ix.clone()], &[&stager]),
        Err(code(PrizeError::InvalidAttestation))
    );
    assert_eq!(
        env.h.send(
            &[ed25519_two_signatures(SPLIT_SIGNER, &m), ix.clone()],
            &[&stager]
        ),
        Err(code(PrizeError::InvalidAttestation))
    );
    for indexes in [
        [0, u16::MAX, u16::MAX],
        [u16::MAX, 0, u16::MAX],
        [u16::MAX, u16::MAX, 0],
    ] {
        env.h.warp(1);
        let other = ed25519_with_indexes(SPLIT_SIGNER, &m, indexes);
        assert_eq!(
            env.h.send(&[other, ix.clone()], &[&stager]),
            Err(code(PrizeError::InvalidAttestation))
        );
    }
    env.h.send(&[good, ix], &[&stager]).unwrap();
    assert_eq!(split(&env).round, 1);
}

#[test]
fn proposer_cannot_use_another_stagers_staging() {
    let mut env = setup();
    deposit(&mut env, 1_000);
    env.h.set_time(env.window_end);
    let (a, b) = (env.h.funded(), env.h.funded());
    let (attestation, _) = signed_split(&mut env, &b, &entries(1, 3), 1);
    let mut ix = propose_ix(&env, &a.pubkey());
    let theirs = staging_key(&env.h, &env.prize, &b.pubkey());
    ix.accounts[3].pubkey = theirs;
    assert_eq!(
        env.h.send(&[attestation.clone(), ix], &[&a]),
        Err(CONSTRAINT_SEEDS)
    );
    assert!(env.h.exists(&theirs));
    assert!(!env.h.exists(&split_key(&env.h, &env.prize)));
    propose(&mut env, &b, &attestation).unwrap();
}

#[test]
fn second_proposal_refused_while_pending() {
    let (mut env, _, _) = proposed();
    let second = env.h.funded();
    let (attestation, _) = signed_split(&mut env, &second, &entries(10, 2), 2);
    assert_eq!(
        propose(&mut env, &second, &attestation),
        Err(code(PrizeError::SplitPending))
    );
    let (root, _) = tree::build(&entries(10, 2));
    let m = message(&env.prize, &root, total(&entries(10, 2)), 2, 1);
    let attestation = ed25519_ix(SPLIT_SIGNER, &m);
    assert_eq!(
        propose(&mut env, &second, &attestation),
        Err(code(PrizeError::SplitPending))
    );
    assert_eq!(split(&env).round, 1);
}

#[test]
fn late_stager_can_close_after_another_proposal() {
    let mut env = setup();
    deposit(&mut env, 1_000);
    env.h.set_time(env.window_end);
    let early = env.h.funded();
    let late = env.h.funded();
    let (attestation, _) = signed_split(&mut env, &early, &entries(1, 3), 1);
    let key = env.prize;
    stage_on(&mut env, &key, &late, &entries(1, 4));
    propose(&mut env, &early, &attestation).unwrap();
    let staging = staging_key(&env.h, &env.prize, &late.pubkey());
    let before = env.h.svm.get_balance(&late.pubkey()).unwrap();
    let rent = env.h.svm.get_balance(&staging).unwrap();
    let ix = env.h.ix(
        accounts::CloseStaging {
            stager: late.pubkey(),
            staging,
        },
        instruction::CloseStaging {},
    );
    env.h.send(&[ix], &[&late]).unwrap();
    assert!(!env.h.exists(&staging));
    assert_eq!(
        env.h.svm.get_balance(&late.pubkey()).unwrap(),
        before + rent
    );
}

#[test]
fn owner_objects_once_within_72h() {
    let (mut env, _, _) = proposed();
    let proposed_at = split(&env).proposed_at;
    let owner = env.owner.insecure_clone();
    env.h.set_time(proposed_at + SPLIT_REVIEW);
    assert_eq!(
        object(&mut env, &owner),
        Err(code(PrizeError::WindowClosed))
    );
    env.h.set_time(proposed_at + SPLIT_REVIEW - 60);
    let stranger = env.h.funded();
    assert_eq!(
        object(&mut env, &stranger),
        Err(code(PrizeError::Unauthorized))
    );
    let logs = object(&mut env, &owner).unwrap();
    assert!(split(&env).objected && prize(&env).objection_used);
    let e = &events::<SplitObjectionRecorded>(&logs)[0];
    assert_eq!((e.prize, e.round), (env.prize, 1));
    env.h.warp(1);
    assert_eq!(
        object(&mut env, &owner),
        Err(code(PrizeError::InvalidInput))
    );

    env.h.set_time(env.payout_deadline);
    assert_eq!(withdraw(&mut env, true, 10), Err(code(PrizeError::Locked)));

    let stager = env.h.funded();
    let (attestation, _) = signed_split(&mut env, &stager, &entries(1, 2), 2);
    propose(&mut env, &stager, &attestation).unwrap();
    assert_eq!(
        object(&mut env, &owner),
        Err(code(PrizeError::ObjectionUsed))
    );
    assert_eq!(withdraw(&mut env, true, 10), Err(code(PrizeError::Locked)));
}

#[test]
fn new_round_after_objection_increments_round() {
    let (mut env, _, _) = proposed();
    let owner = env.owner.insecure_clone();
    object(&mut env, &owner).unwrap();
    let split_address = split_key(&env.h, &env.prize);
    let split_lamports = env.h.svm.get_balance(&split_address).unwrap();
    let stager = env.h.funded();
    let list = entries(20, 3);
    let (round_two, _) = signed_split(&mut env, &stager, &list, 2);
    let (root, _) = tree::build(&list);
    let round_one = ed25519_ix(
        SPLIT_SIGNER,
        &message(&env.prize, &root, total(&list), 3, 1),
    );
    assert_eq!(
        propose(&mut env, &stager, &round_one),
        Err(code(PrizeError::InvalidAttestation))
    );
    env.h.warp(10);
    propose(&mut env, &stager, &round_two).unwrap();
    let s = split(&env);
    assert_eq!(
        (s.round, s.root, s.total, s.count, s.proposed_at),
        (2, root, total(&list), 3, env.h.now())
    );
    assert!(!s.objected && !s.voided && !s.committed);
    assert_eq!(
        env.h.svm.get_balance(&split_address).unwrap(),
        split_lamports
    );
}

#[test]
fn commit_split_refuses() {
    let (mut env, list, _) = proposed();
    let proposed_at = split(&env).proposed_at;
    env.h.set_time(proposed_at + SPLIT_REVIEW - 1);
    assert_eq!(commit(&mut env), Err(code(PrizeError::SplitPending)));
    env.h.set_time(proposed_at + SPLIT_REVIEW);
    set_frozen(&mut env, true);
    assert_eq!(commit(&mut env), Err(code(PrizeError::Frozen)));
    set_frozen(&mut env, false);
    let before = prize(&env);
    let logs = commit(&mut env).unwrap();
    let after = prize(&env);
    let t = total(&list);
    assert_eq!(
        (after.free, after.reserved_lists),
        (before.free - t, before.reserved_lists + t)
    );
    let s = split(&env);
    assert!(s.committed);
    assert_eq!(s.committed_at, env.h.now());
    let e = &events::<SplitCommitted>(&logs)[0];
    assert_eq!(
        (e.prize, e.round, e.root, e.total, e.committed_at),
        (env.prize, 1, s.root, t, env.h.now())
    );
    env.h.warp(1);
    assert_eq!(commit(&mut env), Err(code(PrizeError::InvalidInput)));
    let stager = env.h.funded();
    let (attestation, _) = signed_split(&mut env, &stager, &entries(30, 2), 2);
    assert_eq!(
        propose(&mut env, &stager, &attestation),
        Err(code(PrizeError::InvalidInput))
    );

    let (mut env, _, _) = proposed();
    let owner = env.owner.insecure_clone();
    object(&mut env, &owner).unwrap();
    env.h.warp(SPLIT_REVIEW);
    assert_eq!(commit(&mut env), Err(code(PrizeError::SplitObjected)));

    let (mut env, _, _) = proposed();
    set_frozen(&mut env, true);
    let registrar = env.registrar.insecure_clone();
    void(&mut env, &registrar).unwrap();
    set_frozen(&mut env, false);
    env.h.warp(SPLIT_REVIEW);
    assert_eq!(commit(&mut env), Err(code(PrizeError::SplitVoided)));

    let mut env = setup();
    deposit(&mut env, 1_000);
    let last = env.window_end + BACKSTOP - SPLIT_REVIEW - 1;
    env.h.set_time(last);
    let stager = env.h.funded();
    let (attestation, _) = signed_split(&mut env, &stager, &entries(1, 3), 1);
    propose(&mut env, &stager, &attestation).unwrap();
    env.h.set_time(env.window_end + BACKSTOP);
    withdraw(&mut env, true, 1_000).unwrap();
    assert_eq!(
        commit(&mut env),
        Err(code(PrizeError::InsufficientFreeBalance))
    );
}

#[test]
fn void_only_by_registrar_while_frozen_before_commit() {
    let (mut env, _, _) = proposed();
    let registrar = env.registrar.insecure_clone();
    assert_eq!(void(&mut env, &registrar), Err(code(PrizeError::NotFrozen)));
    set_frozen(&mut env, true);
    let stranger = env.h.funded();
    assert_eq!(
        void(&mut env, &stranger),
        Err(code(PrizeError::Unauthorized))
    );
    let logs = void(&mut env, &registrar).unwrap();
    assert!(split(&env).voided);
    assert!(!prize(&env).objection_used);
    let e = &events::<SplitVoided>(&logs)[0];
    assert_eq!((e.prize, e.round), (env.prize, 1));
    env.h.warp(1);
    assert_eq!(
        void(&mut env, &registrar),
        Err(code(PrizeError::InvalidInput))
    );
    let stager = env.h.funded();
    let (attestation, _) = signed_split(&mut env, &stager, &entries(40, 2), 2);
    assert_eq!(
        propose(&mut env, &stager, &attestation),
        Err(code(PrizeError::Frozen))
    );
    set_frozen(&mut env, false);
    propose(&mut env, &stager, &attestation).unwrap();
    assert_eq!(split(&env).round, 2);
    env.h.warp(SPLIT_REVIEW);
    commit(&mut env).unwrap();
    set_frozen(&mut env, true);
    assert_eq!(
        void(&mut env, &registrar),
        Err(code(PrizeError::InvalidInput))
    );
}

#[test]
fn frozen_split_past_review_commits_after_unfreeze() {
    let (mut env, _, _) = proposed();
    set_frozen(&mut env, true);
    env.h.warp(SPLIT_REVIEW + DAY);
    assert_eq!(commit(&mut env), Err(code(PrizeError::Frozen)));
    set_frozen(&mut env, false);
    commit(&mut env).unwrap();
    assert!(split(&env).committed);
}

#[test]
fn award_commit() {
    let (mut env, list, proofs) = proposed();
    assert_eq!(
        commit_award(&mut env, &list[0], 0, &proofs[0]),
        Err(code(PrizeError::SplitNotCommitted))
    );
    env.h.warp(SPLIT_REVIEW);
    commit(&mut env).unwrap();
    let committed_at = split(&env).committed_at;
    env.h.warp(HOUR);

    let mut flipped = proofs[1].clone();
    flipped[0][0] ^= 1;
    assert_eq!(
        commit_award(&mut env, &list[1], 1, &flipped),
        Err(code(PrizeError::InvalidProof))
    );
    assert_eq!(
        commit_award(&mut env, &list[1], 2, &proofs[1]),
        Err(code(PrizeError::InvalidProof))
    );
    let mut richer = list[1];
    richer.gross += 1;
    assert_eq!(
        commit_award(&mut env, &richer, 1, &proofs[1]),
        Err(code(PrizeError::InvalidProof))
    );
    set_frozen(&mut env, true);
    assert_eq!(
        commit_award(&mut env, &list[1], 1, &proofs[1]),
        Err(code(PrizeError::Frozen))
    );
    set_frozen(&mut env, false);

    let before = prize(&env);
    let logs = commit_award(&mut env, &list[1], 1, &proofs[1]).unwrap();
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
    assert_eq!(split(&env).awarded, gross);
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
        commit_award(&mut env, &list[1], 1, &proofs[1]),
        Err(ACCOUNT_IN_USE)
    );
    assert_eq!(split(&env).awarded, gross);
}

#[test]
fn five_hundred_awards_commit_and_awarded_equals_total() {
    let mut env = setup();
    let list = entries(1, 500);
    let t = total(&list);
    deposit(&mut env, t + 77);
    env.h.set_time(env.window_end);
    let stager = env.h.funded();
    let (attestation, proofs) = signed_split(&mut env, &stager, &list, 1);
    propose(&mut env, &stager, &attestation).unwrap();
    env.h.warp(SPLIT_REVIEW);
    commit(&mut env).unwrap();
    for (i, e) in list.iter().enumerate() {
        commit_award(&mut env, e, i as u32, &proofs[i]).unwrap();
    }
    let fees: u64 = list.iter().map(|e| fee_for(e.gross)).sum();
    let s = split(&env);
    assert_eq!((s.awarded, s.total, s.count), (t, t, 500));
    let p = prize(&env);
    assert_eq!(
        (
            p.free,
            p.reserved_lists,
            p.reserved_principal,
            p.reserved_fees
        ),
        (77, 0, t - fees, fees)
    );
    for e in &list {
        assert!(env
            .h
            .exists(&award_key(&env.h, &env.prize, &e.source_digest)));
    }
}

#[test]
fn split_prize_withdrawable_from_payout_deadline_once_committed() {
    let mut env = setup();
    deposit(&mut env, 1_000);
    env.h.set_time(env.window_end);
    let list = entries(1, 5);
    let stager = env.h.funded();
    let (attestation, _) = signed_split(&mut env, &stager, &list, 1);
    propose(&mut env, &stager, &attestation).unwrap();
    env.h.warp(SPLIT_REVIEW);
    commit(&mut env).unwrap();
    env.h.set_time(env.payout_deadline - 1);
    assert_eq!(withdraw(&mut env, true, 10), Err(code(PrizeError::Locked)));
    env.h.set_time(env.payout_deadline);
    assert_eq!(withdraw(&mut env, false, 10), Err(code(PrizeError::Locked)));
    let free = 1_000 - total(&list);
    assert_eq!(
        withdraw(&mut env, true, free + 1),
        Err(code(PrizeError::InsufficientFreeBalance))
    );
    withdraw(&mut env, true, free).unwrap();
    let p = prize(&env);
    assert_eq!((p.free, p.reserved_lists), (0, total(&list)));
}

#[test]
fn release_uncommitted_split() {
    let (mut env, list, proofs) = proposed();
    let owner = env.owner.insecure_clone();
    assert_eq!(
        release(&mut env, &owner),
        Err(code(PrizeError::SplitNotCommitted))
    );
    env.h.warp(SPLIT_REVIEW);
    commit(&mut env).unwrap();
    let committed_at = split(&env).committed_at;
    commit_award(&mut env, &list[0], 0, &proofs[0]).unwrap();
    commit_award(&mut env, &list[3], 3, &proofs[3]).unwrap();
    let awarded = list[0].gross + list[3].gross;
    env.h.set_time(committed_at + UNCLAIMED_AFTER - 1);
    assert_eq!(release(&mut env, &owner), Err(code(PrizeError::TooEarly)));
    env.h.set_time(committed_at + UNCLAIMED_AFTER);
    let stranger = env.h.funded();
    assert_eq!(
        release(&mut env, &stranger),
        Err(code(PrizeError::Unauthorized))
    );
    let before = prize(&env);
    let logs = release(&mut env, &owner).unwrap();
    let after = prize(&env);
    let rest = total(&list) - awarded;
    assert_eq!(
        (after.free, after.reserved_lists),
        (before.free + rest, before.reserved_lists - rest)
    );
    assert_eq!(after.reserved_lists, 0);
    assert!(split(&env).released);
    let e = &events::<UncommittedSplitReleased>(&logs)[0];
    assert_eq!((e.prize, e.round, e.amount), (env.prize, 1, rest));
    env.h.warp(1);
    assert_eq!(
        release(&mut env, &owner),
        Err(code(PrizeError::SplitReleased))
    );
    assert_eq!(
        commit_award(&mut env, &list[1], 1, &proofs[1]),
        Err(code(PrizeError::SplitReleased))
    );
    assert_eq!(prize(&env).free, after.free);
}

#[test]
fn release_uncommitted_split_refused_while_frozen_until_the_long_stop() {
    let (mut env, list, _) = proposed();
    let owner = env.owner.insecure_clone();
    env.h.warp(SPLIT_REVIEW);
    commit(&mut env).unwrap();
    let committed_at = split(&env).committed_at;
    env.h.set_time(committed_at + UNCLAIMED_AFTER);
    set_frozen(&mut env, true);
    assert_eq!(release(&mut env, &owner), Err(code(PrizeError::Frozen)));
    env.h.set_time(committed_at + FROZEN_LONG_STOP - 1);
    assert_eq!(release(&mut env, &owner), Err(code(PrizeError::Frozen)));
    assert!(!split(&env).released);
    assert_eq!(prize(&env).reserved_lists, total(&list));
    env.h.set_time(committed_at + FROZEN_LONG_STOP);
    let stranger = env.h.funded();
    assert_eq!(
        release(&mut env, &stranger),
        Err(code(PrizeError::Unauthorized))
    );
    let before = prize(&env);
    release(&mut env, &owner).unwrap();
    let after = prize(&env);
    assert!(split(&env).released);
    assert_eq!(
        (after.free, after.reserved_lists),
        (before.free + total(&list), 0)
    );
}

#[test]
fn split_instructions_need_a_proposed_split() {
    let mut env = setup();
    let owner = env.owner.insecure_clone();
    assert_eq!(object(&mut env, &owner), Err(ACCOUNT_NOT_INITIALIZED));
    assert_eq!(commit(&mut env), Err(ACCOUNT_NOT_INITIALIZED));
    assert_eq!(release(&mut env, &owner), Err(ACCOUNT_NOT_INITIALIZED));
}
