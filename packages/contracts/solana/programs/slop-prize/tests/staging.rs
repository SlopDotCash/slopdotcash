mod common;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::system_program;
use anchor_spl::token::spl_token;
use common::*;
use slop_prize::events::*;
use slop_prize::state::{AwardRule, Entry, Staging};
use slop_prize::{accounts, instruction, merkle, PrizeError, MIN_PAYOUT_PERIOD};
use solana_keypair::Keypair;
use solana_signer::Signer;

const NETWORK: [u8; 32] = [7; 32];
const ID: [u8; 32] = [9; 32];
const ACCOUNT_NOT_INITIALIZED: u32 = anchor_lang::error::ErrorCode::AccountNotInitialized as u32;

struct Env {
    h: Harness,
    prize: Pubkey,
}

fn config_key(h: &Harness) -> Pubkey {
    h.pda(&[b"config"])
}

fn staging_key(h: &Harness, prize: &Pubkey, stager: &Pubkey) -> Pubkey {
    h.pda(&[b"staging", prize.as_ref(), stager.as_ref()])
}

fn setup() -> Env {
    let mut h = Harness::new();
    let (registrar, identity, split, fee) = (keypair(1), keypair(2), keypair(3), keypair(4));
    for k in [&registrar, &identity, &split, &fee] {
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
            identity_authority: identity.pubkey(),
            split_signer: split.pubkey(),
            fee_recipient: fee.pubkey(),
            network: NETWORK,
            binding_delay: 0,
        },
    );
    h.send(&[ix], &[&authority]).unwrap();
    let mint = h.create_mint(6);
    let allowed_mint = h.pda(&[b"mint", mint.as_ref()]);
    let ix = h.ix(
        accounts::SetAllowedMint {
            registrar: registrar.pubkey(),
            payer: h.payer.pubkey(),
            config: config_key(&h),
            mint,
            allowed_mint,
            system_program: system_program::ID,
        },
        instruction::SetAllowedMint { allowed: true },
    );
    h.send(&[ix], &[&registrar]).unwrap();
    let owner = h.funded();
    let prize = h.pda(&[b"prize", owner.pubkey().as_ref(), &ID]);
    let window_end = h.now() + 10 * DAY;
    let ix = h.ix(
        accounts::CreatePrize {
            owner: owner.pubkey(),
            config: config_key(&h),
            allowed_mint,
            mint,
            prize,
            vault: h.pda(&[b"vault", prize.as_ref()]),
            token_program: spl_token::id(),
            system_program: system_program::ID,
        },
        instruction::CreatePrize {
            prize_id: ID,
            window_start: h.now() - DAY,
            window_end,
            payout_deadline: window_end + MIN_PAYOUT_PERIOD,
            rule: AwardRule::Split,
            stated_amount: 1_000,
        },
    );
    h.send(&[ix], &[&owner]).unwrap();
    Env { h, prize }
}

fn open_ix(env: &Env, prize: &Pubkey, stager: &Pubkey) -> Instruction {
    env.h.ix(
        accounts::OpenStaging {
            stager: *stager,
            prize: *prize,
            staging: staging_key(&env.h, prize, stager),
            system_program: system_program::ID,
        },
        instruction::OpenStaging {},
    )
}

fn open(env: &mut Env, stager: &Keypair) -> Pubkey {
    let ix = open_ix(env, &env.prize, &stager.pubkey());
    env.h.send(&[ix], &[stager]).unwrap();
    staging_key(&env.h, &env.prize, &stager.pubkey())
}

fn stage_ix(env: &Env, staging: &Pubkey, stager: &Pubkey, entries: Vec<Entry>) -> Instruction {
    env.h.ix(
        accounts::StageEntries {
            stager: *stager,
            staging: *staging,
        },
        instruction::StageEntries { entries },
    )
}

fn stage(
    env: &mut Env,
    staging: &Pubkey,
    stager: &Keypair,
    entries: &[Entry],
) -> Result<Vec<String>, u32> {
    let ix = stage_ix(env, staging, &stager.pubkey(), entries.to_vec());
    env.h.send_logs(&[ix], &[stager])
}

fn close_ix(env: &Env, staging: &Pubkey, stager: &Pubkey) -> Instruction {
    env.h.ix(
        accounts::CloseStaging {
            stager: *stager,
            staging: *staging,
        },
        instruction::CloseStaging {},
    )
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

fn staged(env: &Env, key: &Pubkey) -> Staging {
    env.h.account::<Staging>(key)
}

fn staged_root(s: &Staging) -> [u8; 32] {
    merkle::root(&s.frontier, s.count).unwrap()
}

#[test]
fn open_starts_empty_and_refuses_a_second_open_or_a_missing_prize() {
    let mut env = setup();
    let stager = env.h.funded();
    let key = open(&mut env, &stager);
    let s = staged(&env, &key);
    assert_eq!(
        (
            s.prize,
            s.stager,
            s.count,
            s.total,
            s.first_source,
            s.last_source
        ),
        (env.prize, stager.pubkey(), 0, 0, [0u8; 32], [0u8; 32])
    );
    assert_eq!(s.frontier, [[0u8; 32]; merkle::LEVELS]);
    env.h.warp(1);
    let ix = open_ix(&env, &env.prize, &stager.pubkey());
    assert_eq!(env.h.send(&[ix], &[&stager]), Err(ACCOUNT_IN_USE));
    let missing = Pubkey::new_unique();
    let ix = open_ix(&env, &missing, &stager.pubkey());
    assert_eq!(env.h.send(&[ix], &[&stager]), Err(ACCOUNT_NOT_INITIALIZED));
}

#[test]
fn stage_accumulates_count_total_root() {
    let mut env = setup();
    let stager = env.h.funded();
    let key = open(&mut env, &stager);
    let all = entries(1, 37);
    let mut done = 0usize;
    for size in [15usize, 15, 7] {
        let chunk = &all[done..done + size];
        let logs = stage(&mut env, &key, &stager, chunk).unwrap();
        done += size;
        let s = staged(&env, &key);
        let total: u64 = all[..done].iter().map(|e| e.gross).sum();
        assert_eq!(
            (s.count, s.total, s.first_source, s.last_source),
            (
                done as u32,
                total,
                all[0].source_digest,
                all[done - 1].source_digest
            )
        );
        assert_eq!(staged_root(&s), tree::build(&all[..done]).0);
        let e = events::<EntriesStaged>(&logs);
        assert_eq!(
            (
                e[0].staging,
                e[0].prize,
                e[0].stager,
                e[0].added,
                e[0].count,
                e[0].total
            ),
            (
                key,
                env.prize,
                stager.pubkey(),
                size as u32,
                done as u32,
                total
            )
        );
    }
}

#[test]
fn stage_refuses() {
    let mut env = setup();
    let stager = env.h.funded();
    let key = open(&mut env, &stager);
    stage(&mut env, &key, &stager, &entries(1, 3)).unwrap();
    let before = staged(&env, &key);
    let mut zero_actor = entry(4);
    zero_actor.actor_id = 0;
    let mut zero_gross = entry(4);
    zero_gross.gross = 0;
    let mut equal = entry(4);
    equal.source_digest = source(3);
    let mut lower = entry(4);
    lower.source_digest = source(2);
    let cases = [
        (zero_actor, PrizeError::InvalidInput),
        (zero_gross, PrizeError::InvalidInput),
        (equal, PrizeError::SourceNotIncreasing),
        (lower, PrizeError::SourceNotIncreasing),
    ];
    for (bad, error) in cases {
        env.h.warp(1);
        assert_eq!(stage(&mut env, &key, &stager, &[bad]), Err(code(error)));
        let after = staged(&env, &key);
        assert_eq!(
            (
                after.count,
                after.total,
                after.first_source,
                after.last_source,
                after.frontier
            ),
            (
                before.count,
                before.total,
                before.first_source,
                before.last_source,
                before.frontier
            )
        );
    }
    env.h.warp(1);
    assert_eq!(
        stage(&mut env, &key, &stager, &[]),
        Err(code(PrizeError::InvalidInput))
    );
    assert_eq!(staged(&env, &key).count, 3);
    env.h.warp(1);
    let mut inside = entries(4, 3);
    inside[1].source_digest = source(4);
    assert_eq!(
        stage(&mut env, &key, &stager, &inside),
        Err(code(PrizeError::SourceNotIncreasing))
    );
    assert_eq!(staged(&env, &key).count, 3);

    let other = env.h.funded();
    let fresh = open(&mut env, &other);
    let zero_source = Entry {
        actor_id: 1,
        gross: 1,
        source_digest: [0u8; 32],
    };
    assert_eq!(
        stage(&mut env, &fresh, &other, &[zero_source]),
        Err(code(PrizeError::SourceNotIncreasing))
    );
    assert_eq!(staged(&env, &fresh).first_source, [0u8; 32]);
    let mut big = entry(1);
    big.gross = u64::MAX;
    stage(&mut env, &fresh, &other, &[big]).unwrap();
    assert_eq!(
        stage(&mut env, &fresh, &other, &[entry(2)]),
        Err(code(PrizeError::Arithmetic))
    );
    let s = staged(&env, &fresh);
    assert_eq!((s.total, s.first_source), (u64::MAX, source(1)));
}

#[test]
fn stage_refuses_more_than_500_entries() {
    let mut env = setup();
    let stager = env.h.funded();
    let key = open(&mut env, &stager);
    let all = entries(1, 501);
    for chunk in all[..500].chunks(15) {
        stage(&mut env, &key, &stager, chunk).unwrap();
    }
    let s = staged(&env, &key);
    assert_eq!(s.count, 500);
    assert_eq!(staged_root(&s), tree::build(&all[..500]).0);
    assert_eq!(
        stage(&mut env, &key, &stager, &all[500..]),
        Err(code(PrizeError::TooManyEntries))
    );
    assert_eq!(staged(&env, &key).count, 500);
}

#[test]
fn staging_is_per_stager() {
    let mut env = setup();
    let (a, b) = (env.h.funded(), env.h.funded());
    let key_a = open(&mut env, &a);
    let key_b = open(&mut env, &b);
    assert_ne!(key_a, key_b);
    stage(&mut env, &key_a, &a, &entries(1, 5)).unwrap();
    stage(&mut env, &key_b, &b, &entries(1, 3)).unwrap();
    let ix = stage_ix(&env, &key_b, &a.pubkey(), entries(4, 1));
    assert_eq!(
        env.h.send(&[ix], &[&a]),
        Err(code(PrizeError::Unauthorized))
    );
    let (sa, sb) = (staged(&env, &key_a), staged(&env, &key_b));
    assert_eq!((sa.count, sb.count), (5, 3));
    assert_eq!(staged_root(&sa), tree::build(&entries(1, 5)).0);
    assert_eq!(staged_root(&sb), tree::build(&entries(1, 3)).0);
    assert_eq!((sa.stager, sb.stager), (a.pubkey(), b.pubkey()));
}

#[test]
fn close_returns_rent_to_stager_only() {
    let mut env = setup();
    let stager = env.h.funded();
    let key = open(&mut env, &stager);
    stage(&mut env, &key, &stager, &entries(1, 2)).unwrap();
    let rent = env.h.svm.get_account(&key).unwrap().lamports;
    let stranger = env.h.funded();
    let ix = close_ix(&env, &key, &stranger.pubkey());
    assert_eq!(
        env.h.send(&[ix], &[&stranger]),
        Err(code(PrizeError::Unauthorized))
    );
    assert!(env.h.exists(&key));
    let before = env.h.svm.get_balance(&stager.pubkey()).unwrap();
    let ix = close_ix(&env, &key, &stager.pubkey());
    let logs = env.h.send_logs(&[ix], &[&stager]).unwrap();
    assert!(!env.h.exists(&key));
    assert_eq!(
        env.h.svm.get_balance(&stager.pubkey()).unwrap(),
        before + rent
    );
    let e = events::<StagingClosed>(&logs);
    assert_eq!(
        (e[0].staging, e[0].prize, e[0].stager),
        (key, env.prize, stager.pubkey())
    );
    let key = open(&mut env, &stager);
    assert_eq!(staged(&env, &key).count, 0);
}
