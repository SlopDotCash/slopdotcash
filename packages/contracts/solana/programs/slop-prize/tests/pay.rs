mod common;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::program_pack::Pack;
use anchor_lang::system_program;
use anchor_spl::associated_token::{
    self as associated_token, get_associated_token_address,
    get_associated_token_address_with_program_id,
};
use anchor_spl::token::spl_token;
use anchor_spl::token_2022;
use common::prize_env::*;
use common::*;
use slop_prize::events::{AwardReclaimed, Paid};
use slop_prize::state::{payable, Award, AwardRule, Binding, Entry, Prize, Split};
use slop_prize::{
    accounts, instruction, PrizeError, FROZEN_LONG_STOP, REBIND_DELAY, UNCLAIMED_AFTER,
};
use solana_keypair::Keypair;
use solana_signer::Signer;

const ALICE: u64 = 4242;
const CONSTRAINT_TOKEN_MINT: u32 = anchor_lang::error::ErrorCode::ConstraintTokenMint as u32;
const BINDING_DELAY: i64 = 2 * DAY;

fn wallet() -> Keypair {
    keypair(0xB0)
}

#[test]
fn pay_sends_net_to_destination_ata_and_accrues_fee() {
    let (mut env, awards) = picks_awarded(BINDING_DELAY, &[(ALICE, 1_000_000)]);
    let award = awards[0];
    let w = wallet();
    env.h.set_time(env.payout_deadline);
    let first = bind(&mut env, ALICE, &w);
    cancel(&mut env, ALICE, first).unwrap();
    let second = bind(&mut env, ALICE, &w);
    assert_eq!(binding(&env, ALICE).cancel_count, 1);
    env.h.warp(REBIND_DELAY);
    let mint = env.mint;
    let ata = env.h.create_ata(&mint, &w.pubkey(), 0);
    let prize = env.prize;
    let before = prize_state(&env, &prize);
    let logs = pay_to(&mut env, &prize, &award, &w.pubkey(), second).unwrap();
    assert_eq!(env.h.token_balance(&ata), 980_000);
    let p = prize_state(&env, &prize);
    assert_eq!(p.accrued_fees, before.accrued_fees + 20_000);
    assert_eq!(p.reserved_principal, before.reserved_principal - 980_000);
    assert_eq!(p.reserved_fees, before.reserved_fees - 20_000);
    assert_eq!(p.total_paid, 980_000);
    assert_eq!(p.total_payout_fees, 20_000);
    assert_eq!(
        env.h.token_balance(&vault_key(&env.h, &prize)),
        10_000_000 - 980_000
    );
    let a: Award = env.h.account(&award);
    assert!(a.paid && !a.reclaimed);
    let b = binding(&env, ALICE);
    assert_eq!((b.paid_version, b.cancel_count), (second, 0));
    let e = &events::<Paid>(&logs)[0];
    assert_eq!(
        (e.prize, e.award, e.actor_id, e.destination, e.version),
        (prize, award, ALICE, w.pubkey(), second)
    );
    assert_eq!((e.gross, e.net, e.fee), (1_000_000, 980_000, 20_000));
}

#[test]
fn pay_creates_missing_destination_ata_at_payers_cost() {
    let (mut env, awards) = picks_awarded(0, &[(ALICE, 1_000_000)]);
    let w = wallet();
    let v = bind(&mut env, ALICE, &w);
    let ata = get_associated_token_address(&w.pubkey(), &env.mint);
    assert!(!env.h.exists(&ata));
    let payer = env.h.payer.pubkey();
    let before = env.h.svm.get_balance(&payer).unwrap();
    pay(&mut env, &awards[0], &w.pubkey(), v).unwrap();
    let rent = env.h.svm.get_balance(&ata).unwrap();
    assert!(rent > 0);
    assert_eq!(
        env.h.svm.get_balance(&payer).unwrap(),
        before - rent - 5_000
    );
    assert_eq!(env.h.svm.get_balance(&w.pubkey()).unwrap_or(0), 0);
    assert_eq!(env.h.token_balance(&ata), 980_000);
    let state =
        spl_token::state::Account::unpack_from_slice(&env.h.svm.get_account(&ata).unwrap().data)
            .unwrap();
    assert_eq!((state.owner, state.mint), (w.pubkey(), env.mint));
}

#[test]
fn pay_refuses() {
    let (mut env, awards) = picks_awarded(BINDING_DELAY, &[(ALICE, 1_000_000), (77, 500_000)]);
    let (award, bob_award) = (awards[0], awards[1]);
    let prize = env.prize;
    let w = wallet();
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), 1),
        Err(ACCOUNT_NOT_INITIALIZED)
    );
    let v = bind(&mut env, ALICE, &w);
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), v),
        Err(code(PrizeError::AwardPending))
    );
    env.h.warp(BINDING_DELAY);
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), v + 1),
        Err(code(PrizeError::InvalidBinding))
    );
    let other = keypair(0xC0);
    assert_eq!(
        pay(&mut env, &award, &other.pubkey(), v),
        Err(code(PrizeError::WrongDestination))
    );
    let mint = env.mint;
    let not_ata = env.h.create_token_account(&mint, &w.pubkey(), 0);
    let ix = pay_ix(&env, &prize, &award, &w.pubkey(), &not_ata, v);
    assert_eq!(env.h.send(&[ix], &[]), Err(NOT_ASSOCIATED));
    let others_ata = env.h.create_ata(&mint, &other.pubkey(), 0);
    let ix = pay_ix(&env, &prize, &award, &w.pubkey(), &others_ata, v);
    assert_eq!(env.h.send(&[ix], &[]), Err(CONSTRAINT_TOKEN_OWNER));
    let other_mint = env.h.create_mint(6);
    let wrong_mint_ata = env.h.create_ata(&other_mint, &w.pubkey(), 0);
    let ix = pay_ix(&env, &prize, &award, &w.pubkey(), &wrong_mint_ata, v);
    assert_eq!(env.h.send(&[ix], &[]), Err(CONSTRAINT_TOKEN_MINT));

    set_frozen(&mut env, true).unwrap();
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), v),
        Err(code(PrizeError::Frozen))
    );
    set_frozen(&mut env, false).unwrap();

    env.h.set_time(env.payout_deadline);
    let bob = bind(&mut env, 77, &other);
    cancel(&mut env, 77, bob).unwrap();
    assert_eq!(payable(&binding(&env, 77), env.h.now()), None);
    assert_eq!(
        pay(&mut env, &bob_award, &other.pubkey(), bob),
        Err(code(PrizeError::InvalidBinding))
    );

    pay(&mut env, &award, &w.pubkey(), v).unwrap();
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), v),
        Err(code(PrizeError::InvalidInput))
    );
    assert_eq!(wallet_balance(&env, &w.pubkey()), 980_000);
}

/// The synthetic Token-2022 mint of `integration/fixtures/token-2022-mint.json`: metadata
/// extensions only, no mint, freeze or update authority, 6 decimals.
fn token_2022_mint(env: &mut Env) -> Pubkey {
    let mint = anchor_lang::pubkey!("3qbR1eZRqXUWroWKKYhbDmR3FfqTHfqSU8zZSxtANzYh");
    let bytes = include_bytes!("../../../integration/fixtures/token-2022-mint.bin");
    env.h.put(mint, token_2022::ID, bytes.to_vec());
    let registrar = env.registrar.insecure_clone();
    let ix = env.h.ix(
        accounts::SetAllowedMint {
            registrar: registrar.pubkey(),
            payer: env.h.payer.pubkey(),
            config: config_key(&env.h),
            mint,
            allowed_mint: env.h.pda(&[b"mint", mint.as_ref()]),
            system_program: system_program::ID,
        },
        instruction::SetAllowedMint { allowed: true },
    );
    env.h.send(&[ix], &[&registrar]).unwrap();
    mint
}

fn token_2022_balance(env: &Env, account: &Pubkey) -> (Pubkey, Pubkey, u64) {
    let stored = env.h.svm.get_account(account).unwrap();
    assert_eq!(stored.owner, token_2022::ID);
    let state = spl_token::state::Account::unpack_from_slice(&stored.data[..165]).unwrap();
    (state.mint, state.owner, state.amount)
}

#[test]
fn pay_through_an_admitted_token_2022_mint() {
    let mut env = setup(0, AwardRule::SponsorPicks);
    let mint = token_2022_mint(&mut env);
    let owner = env.owner.insecure_clone();
    let id = [0x22; 32];
    let prize = env.h.pda(&[b"prize", owner.pubkey().as_ref(), &id]);
    let vault = vault_key(&env.h, &prize);
    let ix = env.h.ix(
        accounts::CreatePrize {
            owner: owner.pubkey(),
            config: config_key(&env.h),
            allowed_mint: env.h.pda(&[b"mint", mint.as_ref()]),
            mint,
            prize,
            vault,
            token_program: token_2022::ID,
            system_program: system_program::ID,
        },
        instruction::CreatePrize {
            prize_id: id,
            window_start: env.h.now() - DAY,
            window_end: env.window_end,
            payout_deadline: env.payout_deadline,
            rule: AwardRule::SponsorPicks,
            stated_amount: 1_000,
        },
    );
    env.h.send(&[ix], &[&owner]).unwrap();
    let funder = env.h.funded();
    let source = keypair(0xD1).pubkey();
    let mut data = vec![0u8; spl_token::state::Account::LEN];
    spl_token::state::Account::pack(
        spl_token::state::Account {
            mint,
            owner: funder.pubkey(),
            amount: 5_000_000,
            state: spl_token::state::AccountState::Initialized,
            ..Default::default()
        },
        &mut data,
    )
    .unwrap();
    env.h.put(source, token_2022::ID, data);
    let ix = env.h.ix(
        accounts::Deposit {
            depositor: funder.pubkey(),
            prize,
            mint,
            source,
            vault,
            token_program: token_2022::ID,
        },
        instruction::Deposit { amount: 5_000_000 },
    );
    env.h.send(&[ix], &[&funder]).unwrap();
    assert_eq!(token_2022_balance(&env, &vault).2, 5_000_000);

    env.h.set_time(env.window_end);
    let list = fresh_entries(&mut env, &[(ALICE, 1_000_000)]);
    let proofs = commit_picks(&mut env, &prize, 1, &list).unwrap();
    commit_pick_award(&mut env, &prize, 1, &list[0], 0, &proofs[0]).unwrap();
    let award = award_key(&env.h, &prize, &list[0].source_digest);
    let w = wallet();
    let version = bind_on(&mut env, &prize, ALICE, &w).unwrap();
    let ata = get_associated_token_address_with_program_id(&w.pubkey(), &mint, &token_2022::ID);
    assert!(!env.h.exists(&ata));
    let ix = env.h.ix(
        accounts::Pay {
            payer: env.h.payer.pubkey(),
            config: config_key(&env.h),
            prize,
            award,
            binding: binding_key(&env.h, &prize, ALICE),
            mint,
            vault,
            destination: w.pubkey(),
            destination_token: ata,
            token_program: token_2022::ID,
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        },
        instruction::Pay {
            expected_version: version,
        },
    );
    let logs = env.h.send_logs(&[ix], &[]).unwrap();
    assert_eq!(token_2022_balance(&env, &ata), (mint, w.pubkey(), 980_000));
    assert_eq!(token_2022_balance(&env, &vault).2, 5_000_000 - 980_000);
    let p = prize_state(&env, &prize);
    assert_eq!(
        (p.total_paid, p.total_payout_fees, p.accrued_fees),
        (980_000, 20_000, 20_000)
    );
    assert!(env.h.account::<Award>(&award).paid);
    let e = &events::<Paid>(&logs)[0];
    assert_eq!((e.destination, e.net, e.fee), (w.pubkey(), 980_000, 20_000));
}

#[test]
fn reclaim() {
    let (mut env, awards) = picks_awarded(0, &[(ALICE, 1_000_000), (77, 500_000)]);
    let (award, paid) = (awards[0], awards[1]);
    let prize = env.prize;
    let owner = env.owner.insecure_clone();
    let w = wallet();
    let bob = bind(&mut env, 77, &w);
    pay(&mut env, &paid, &w.pubkey(), bob).unwrap();
    let committed_at = env.h.account::<Award>(&award).committed_at;
    let stranger = env.h.funded();
    env.h.set_time(committed_at + UNCLAIMED_AFTER);
    assert_eq!(
        reclaim_on(&mut env, &prize, &stranger, &award).map(|_| ()),
        Err(code(PrizeError::Unauthorized))
    );
    env.h.set_time(committed_at + UNCLAIMED_AFTER - 1);
    assert_eq!(
        reclaim_on(&mut env, &prize, &owner, &award).map(|_| ()),
        Err(code(PrizeError::TooEarly))
    );
    env.h.set_time(committed_at + UNCLAIMED_AFTER);
    assert_eq!(
        reclaim_on(&mut env, &prize, &owner, &paid).map(|_| ()),
        Err(code(PrizeError::InvalidInput))
    );
    let before = prize_state(&env, &prize);
    let logs = reclaim_on(&mut env, &prize, &owner, &award).unwrap();
    let p = prize_state(&env, &prize);
    assert_eq!(p.free, before.free + 1_000_000);
    assert_eq!(p.reserved_principal, before.reserved_principal - 980_000);
    assert_eq!(p.reserved_fees, before.reserved_fees - 20_000);
    assert_eq!(p.accrued_fees, before.accrued_fees);
    let a: Award = env.h.account(&award);
    assert!(a.reclaimed && !a.paid);
    let e = &events::<AwardReclaimed>(&logs)[0];
    assert_eq!((e.prize, e.award, e.gross), (prize, award, 1_000_000));
    assert_eq!(
        reclaim_on(&mut env, &prize, &owner, &award).map(|_| ()),
        Err(code(PrizeError::InvalidInput))
    );
    let v = bind(&mut env, ALICE, &w);
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), v),
        Err(code(PrizeError::InvalidInput))
    );
    assert!(env.h.exists(&award));
}

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }

    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }

    fn chance(&mut self, percent: u64) -> bool {
        self.below(100) < percent
    }
}

struct Model {
    prizes: Vec<Pubkey>,
    split_lists: Vec<Option<(Vec<Entry>, Vec<Vec<[u8; 32]>>)>>,
    batches: Vec<Vec<(Vec<Entry>, Vec<Vec<[u8; 32]>>)>>,
    awards: Vec<(usize, Pubkey)>,
    wallets: Vec<Keypair>,
    stray: Vec<u64>,
    claimed: Vec<u64>,
}

/// Indexes in `Model::prizes` of the split prizes and of the picks prizes.
const SPLIT_PRIZES: [usize; 2] = [0, 2];
const PICKS_PRIZES: [usize; 2] = [1, 3];

fn propose_split(
    env: &mut Env,
    prize: &Pubkey,
    list: &[Entry],
    round: u32,
) -> Result<Vec<Vec<[u8; 32]>>, u32> {
    let owner = env.owner.insecure_clone();
    stage_on(env, prize, &owner, list);
    let (root, proofs) = tree::build(list);
    let total = list.iter().map(|e| e.gross).sum();
    let m = signed_message(
        b"slop-prize-split-v1",
        prize,
        &root,
        total,
        list.len() as u32,
        round,
    );
    let ix = env.h.ix(
        accounts::ProposeSplit {
            proposer: owner.pubkey(),
            config: config_key(&env.h),
            prize: *prize,
            staging: staging_key(&env.h, prize, &owner.pubkey()),
            split: split_key(&env.h, prize),
            instructions: anchor_lang::solana_program::sysvar::instructions::ID,
            system_program: system_program::ID,
        },
        instruction::ProposeSplit {},
    );
    env.h
        .send(&[ed25519_ix(SPLIT_SIGNER, &m), ix], &[&owner])
        .map(|_| proofs)
}

fn split_round(env: &Env, prize: &Pubkey) -> u32 {
    let key = split_key(&env.h, prize);
    if env.h.exists(&key) {
        env.h.account::<Split>(&key).round
    } else {
        0
    }
}

fn split_call(env: &mut Env, prize: &Pubkey, kind: u64) -> Result<(), u32> {
    let owner = env.owner.insecure_clone();
    let registrar = env.registrar.insecure_clone();
    let split = split_key(&env.h, prize);
    let (ix, signer) = match kind {
        0 => (
            env.h.ix(
                accounts::ObjectSplit {
                    owner: owner.pubkey(),
                    prize: *prize,
                    split,
                },
                instruction::ObjectSplit {},
            ),
            owner,
        ),
        1 => (
            env.h.ix(
                accounts::CommitSplit {
                    config: config_key(&env.h),
                    prize: *prize,
                    split,
                },
                instruction::CommitSplit {},
            ),
            env.h.payer.insecure_clone(),
        ),
        2 => (
            env.h.ix(
                accounts::VoidSplit {
                    registrar: registrar.pubkey(),
                    config: config_key(&env.h),
                    split,
                },
                instruction::VoidSplit {},
            ),
            registrar,
        ),
        _ => (
            env.h.ix(
                accounts::ReleaseUncommittedSplit {
                    owner: owner.pubkey(),
                    config: config_key(&env.h),
                    prize: *prize,
                    split,
                },
                instruction::ReleaseUncommittedSplit {},
            ),
            owner,
        ),
    };
    if !env.h.exists(&split) {
        return Err(ACCOUNT_NOT_INITIALIZED);
    }
    env.h.send(&[ix], &[&signer])
}

fn commit_split_award(
    env: &mut Env,
    prize: &Pubkey,
    entry: &Entry,
    index: u32,
    proof: &[[u8; 32]],
) -> Result<(), u32> {
    let ix = env.h.ix(
        accounts::CommitSplitAward {
            payer: env.h.payer.pubkey(),
            config: config_key(&env.h),
            prize: *prize,
            split: split_key(&env.h, prize),
            award: award_key(&env.h, prize, &entry.source_digest),
            system_program: system_program::ID,
        },
        instruction::CommitSplitAward {
            entry: *entry,
            index,
            proof: proof.to_vec(),
        },
    );
    env.h.send(&[ix], &[])
}

fn release_picks(env: &mut Env, prize: &Pubkey, batch: u32) -> Result<(), u32> {
    let owner = env.owner.insecure_clone();
    if !env.h.exists(&batch_key(&env.h, prize, batch)) {
        return Err(ACCOUNT_NOT_INITIALIZED);
    }
    let ix = env.h.ix(
        accounts::ReleaseUncommittedPicks {
            owner: owner.pubkey(),
            config: config_key(&env.h),
            prize: *prize,
            picks_batch: batch_key(&env.h, prize, batch),
        },
        instruction::ReleaseUncommittedPicks { batch },
    );
    env.h.send(&[ix], &[&owner])
}

fn stray_transfer(env: &mut Env, prize: &Pubkey, amount: u64) {
    let funder = env.h.funded();
    let mint = env.mint;
    let source = env.h.create_token_account(&mint, &funder.pubkey(), amount);
    let ix = spl_token::instruction::transfer(
        &spl_token::id(),
        &source,
        &vault_key(&env.h, prize),
        &funder.pubkey(),
        &[],
        amount,
    )
    .unwrap();
    env.h.send(&[ix], &[&funder]).unwrap();
}

fn random_list(env: &mut Env, rng: &mut Rng) -> Vec<Entry> {
    let n = 1 + rng.below(4);
    let pairs: Vec<(u64, u64)> = (0..n)
        .map(|_| (1 + rng.below(3), 1 + rng.below(300_000)))
        .collect();
    fresh_entries(env, &pairs)
}

fn check(env: &Env, model: &Model) {
    for (i, key) in model.prizes.iter().enumerate() {
        let p: Prize = env.h.account(key);
        let vault = env.h.token_balance(&vault_key(&env.h, key));
        let held =
            p.free + p.reserved_lists + p.reserved_principal + p.reserved_fees + p.accrued_fees;
        assert!(vault >= held);
        assert_eq!(vault, held + model.stray[i]);
        assert_eq!(
            p.total_deposited,
            p.free
                + p.reserved_lists
                + p.reserved_principal
                + p.reserved_fees
                + p.total_paid
                + p.total_payout_fees
                + p.total_withdrawn
        );
        assert_eq!(
            p.total_deposited,
            p.free
                + p.reserved_lists
                + p.reserved_principal
                + p.reserved_fees
                + p.accrued_fees
                + p.total_paid
                + (p.total_withdrawn - p.total_withdrawal_fees)
                + model.claimed[i]
        );
    }
}

const STEPS: i64 = 3_000;

/// The earliest clock time of call `step`: the deposit window over the first fifth of the
/// calls, the picks window over the next three tenths, the rest of the split window over the
/// next fifth, then 400 more days over the last three tenths, so reclaims and releases come due.
fn clock_target(env: &Env, step: i64) -> i64 {
    let start = env.window_end - 10 * DAY;
    let (a, b, c) = (STEPS / 5, STEPS / 2, STEPS * 7 / 10);
    if step < a {
        start + step * 10 * DAY / a
    } else if step < b {
        env.window_end + (step - a) * 14 * DAY / (b - a)
    } else if step < c {
        env.payout_deadline + (step - b) * 76 * DAY / (c - b)
    } else {
        env.window_end + 90 * DAY + (step - c) * 400 * DAY / (STEPS - c)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Action {
    Deposit,
    Propose,
    Object,
    CommitSplit,
    VoidSplit,
    ReleaseSplit,
    SplitAward,
    Picks,
    PickAward,
    Bind,
    Cancel,
    Pay,
    Withdraw,
    Reclaim,
    ReleasePicks,
    ClaimFees,
    Freeze,
    Stray,
    Warp,
}

/// Each action with its weight. Proposals, commits, releases and reclaims succeed only in narrow
/// states, so they are drawn more often than their share of real traffic.
const ACTIONS: [(Action, u64); 19] = [
    (Action::Deposit, 8),
    (Action::Propose, 10),
    (Action::Object, 3),
    (Action::CommitSplit, 6),
    (Action::VoidSplit, 2),
    (Action::ReleaseSplit, 5),
    (Action::SplitAward, 8),
    (Action::Picks, 6),
    (Action::PickAward, 8),
    (Action::Bind, 8),
    (Action::Cancel, 4),
    (Action::Pay, 10),
    (Action::Withdraw, 4),
    (Action::Reclaim, 7),
    (Action::ReleasePicks, 5),
    (Action::ClaimFees, 4),
    (Action::Freeze, 4),
    (Action::Stray, 3),
    (Action::Warp, 4),
];

/// Fewest successful calls of an action every seed must reach.
const MINIMUMS: [(Action, u32); 15] = [
    (Action::Deposit, 5),
    (Action::Propose, 3),
    (Action::CommitSplit, 2),
    (Action::ReleaseSplit, 2),
    (Action::SplitAward, 3),
    (Action::Picks, 3),
    (Action::PickAward, 5),
    (Action::Bind, 5),
    (Action::Cancel, 2),
    (Action::Pay, 5),
    (Action::Withdraw, 3),
    (Action::Reclaim, 3),
    (Action::ReleasePicks, 3),
    (Action::ClaimFees, 3),
    (Action::Freeze, 2),
];

fn draw(rng: &mut Rng) -> Action {
    let total: u64 = ACTIONS.iter().map(|(_, weight)| weight).sum();
    let mut roll = rng.below(total);
    for (action, weight) in ACTIONS {
        if roll < weight {
            return action;
        }
        roll -= weight;
    }
    unreachable!()
}

/// Runs `STEPS` random calls over two split prizes and two picks prizes, checking the
/// accounting after every call. Returns the successful calls per action.
fn campaign(seed: u64) -> Vec<u32> {
    let mut env = setup(DAY, AwardRule::Split);
    let split_a = env.prize;
    let picks_a = create_prize(&mut env, [8; 32], AwardRule::SponsorPicks);
    let split_b = create_prize(&mut env, [10; 32], AwardRule::Split);
    let picks_b = create_prize(&mut env, [11; 32], AwardRule::SponsorPicks);
    let mut model = Model {
        prizes: vec![split_a, picks_a, split_b, picks_b],
        split_lists: vec![None; 4],
        batches: vec![Vec::new(); 4],
        awards: Vec::new(),
        wallets: (0..4).map(|i| keypair(0xA0 + i)).collect(),
        stray: vec![0; 4],
        claimed: vec![0; 4],
    };
    let mut rng = Rng(seed);
    let mut ok = vec![0u32; ACTIONS.len()];
    for step in 0..STEPS {
        let target = clock_target(&env, step);
        if env.h.now() < target {
            env.h.set_time(target);
        }
        let action = draw(&mut rng);
        let which = rng.below(4) as usize;
        let prize = model.prizes[which];
        let s = SPLIT_PRIZES[rng.below(2) as usize];
        let split_prize = model.prizes[s];
        let k = PICKS_PRIZES[rng.below(2) as usize];
        let picks_prize = model.prizes[k];
        let result: Result<(), u32> = match action {
            Action::Deposit => deposit_to(&mut env, &prize, 1 + rng.below(2_000_000)),
            Action::Propose => {
                let list = random_list(&mut env, &mut rng);
                let round = split_round(&env, &split_prize) + if rng.chance(15) { 2 } else { 1 };
                let r = propose_split(&mut env, &split_prize, &list, round);
                r.map(|proofs| model.split_lists[s] = Some((list, proofs)))
            }
            Action::Object => split_call(&mut env, &split_prize, 0),
            Action::CommitSplit => split_call(&mut env, &split_prize, 1),
            Action::VoidSplit => split_call(&mut env, &split_prize, 2),
            Action::ReleaseSplit => split_call(&mut env, &split_prize, 3),
            Action::SplitAward => match model.split_lists[s].clone() {
                Some((list, proofs)) => {
                    let i = rng.below(list.len() as u64) as usize;
                    let index = if rng.chance(10) {
                        (i as u32 + 1) % 4
                    } else {
                        i as u32
                    };
                    let r = commit_split_award(&mut env, &split_prize, &list[i], index, &proofs[i]);
                    if r.is_ok() {
                        model
                            .awards
                            .push((s, award_key(&env.h, &split_prize, &list[i].source_digest)));
                    }
                    r
                }
                None => Err(u32::MAX),
            },
            Action::Picks => {
                let list = random_list(&mut env, &mut rng);
                let next = prize_state(&env, &picks_prize).picks_batches + 1;
                let batch = if rng.chance(15) { next + 1 } else { next };
                let r = commit_picks(&mut env, &picks_prize, batch, &list);
                r.map(|proofs| model.batches[k].push((list, proofs)))
            }
            Action::PickAward if model.batches[k].is_empty() => Err(u32::MAX),
            Action::PickAward => {
                let b = rng.below(model.batches[k].len() as u64) as usize;
                let (list, proofs) = model.batches[k][b].clone();
                let i = rng.below(list.len() as u64) as usize;
                let r = commit_pick_award(
                    &mut env,
                    &picks_prize,
                    b as u32 + 1,
                    &list[i],
                    i as u32,
                    &proofs[i],
                );
                if r.is_ok() {
                    model
                        .awards
                        .push((k, award_key(&env.h, &picks_prize, &list[i].source_digest)));
                }
                r
            }
            Action::Bind => {
                let actor = 1 + rng.below(3);
                let w = model.wallets[rng.below(4) as usize].insecure_clone();
                let current = latest_version(&env, &prize, actor);
                let expected = if rng.chance(15) { current + 1 } else { current };
                let identity = env.identity.insecure_clone();
                let ix = bind_ix(
                    &env,
                    &prize,
                    &identity.pubkey(),
                    &w.pubkey(),
                    actor,
                    expected,
                    [5; 32],
                    env.h.now() + HOUR,
                );
                env.h.send(&[ix], &[&identity, &w])
            }
            Action::Cancel => {
                let actor = 1 + rng.below(3);
                let key = binding_key(&env.h, &prize, actor);
                if !env.h.exists(&key) {
                    Err(ACCOUNT_NOT_INITIALIZED)
                } else {
                    let version = latest_version(&env, &prize, actor);
                    let award = if rng.chance(50) && !model.awards.is_empty() {
                        Some(model.awards[rng.below(model.awards.len() as u64) as usize].1)
                    } else {
                        None
                    };
                    let owner = env.owner.insecure_clone();
                    cancel_on(&mut env, &prize, &owner, actor, version, award).map(|_| ())
                }
            }
            Action::Pay | Action::Reclaim if model.awards.is_empty() => Err(u32::MAX),
            Action::Pay => {
                let (p, award) = model.awards[rng.below(model.awards.len() as u64) as usize];
                let prize = model.prizes[p];
                let a: Award = env.h.account(&award);
                let key = binding_key(&env.h, &prize, a.actor_id);
                let target = if env.h.exists(&key) {
                    payable(&env.h.account::<Binding>(&key), env.h.now())
                } else {
                    None
                };
                let (dest, version) = match target {
                    Some((d, v)) if !rng.chance(15) => (d, v),
                    _ => (
                        model.wallets[rng.below(4) as usize].pubkey(),
                        1 + rng.below(3),
                    ),
                };
                if env.h.exists(&key) {
                    pay_to(&mut env, &prize, &award, &dest, version).map(|_| ())
                } else {
                    Err(ACCOUNT_NOT_INITIALIZED)
                }
            }
            Action::Withdraw => {
                let free = prize_state(&env, &prize).free;
                withdraw_on(&mut env, &prize, 1 + rng.below(free + 10))
            }
            Action::Reclaim => {
                let open: Vec<(usize, Pubkey)> = model
                    .awards
                    .iter()
                    .copied()
                    .filter(|(_, a)| {
                        let award = env.h.account::<Award>(a);
                        !award.paid && !award.reclaimed
                    })
                    .collect();
                let pool = if open.is_empty() || rng.chance(30) {
                    &model.awards
                } else {
                    &open
                };
                let (p, award) = pool[rng.below(pool.len() as u64) as usize];
                let owner = env.owner.insecure_clone();
                reclaim_on(&mut env, &model.prizes[p], &owner, &award).map(|_| ())
            }
            Action::ReleasePicks => {
                let batch = 1 + rng.below(model.batches[k].len() as u64 + 1) as u32;
                release_picks(&mut env, &picks_prize, batch)
            }
            Action::ClaimFees => {
                let accrued = prize_state(&env, &prize).accrued_fees;
                let r = claim_fees_on(&mut env, &prize);
                if r.is_ok() {
                    model.claimed[which] += accrued;
                }
                r
            }
            Action::Freeze => {
                let frozen = env
                    .h
                    .account::<slop_prize::state::Config>(&config_key(&env.h))
                    .frozen;
                if !frozen && rng.chance(70) {
                    Err(u32::MAX)
                } else if frozen && rng.chance(40) {
                    let actor = 1 + rng.below(3);
                    if env.h.exists(&binding_key(&env.h, &prize, actor)) {
                        let registrar = env.registrar.insecure_clone();
                        void_on(&mut env, &prize, &registrar, actor).map(|_| ())
                    } else {
                        Err(ACCOUNT_NOT_INITIALIZED)
                    }
                } else {
                    set_frozen(&mut env, !frozen)
                }
            }
            Action::Stray => {
                let amount = 1 + rng.below(1_000);
                stray_transfer(&mut env, &prize, amount);
                model.stray[which] += amount;
                Ok(())
            }
            Action::Warp => {
                let seconds = if rng.chance(80) {
                    1 + rng.below(6 * HOUR as u64)
                } else {
                    1 + rng.below(3 * DAY as u64)
                };
                env.h.warp(seconds as i64);
                Ok(())
            }
        };
        if result.is_ok() {
            ok[action as usize] += 1;
        }
        check(&env, &model);
    }
    ok
}

#[test]
fn invariant() {
    for seed in [
        0x5107_5eed_2026_1210,
        0x0dd5_eed0_1234_5678,
        0x9e37_79b9_7f4a_7c15,
    ] {
        let ok = campaign(seed);
        for (action, least) in MINIMUMS {
            assert!(
                ok[action as usize] >= least,
                "seed {seed:#x}: {action:?} succeeded {} times, fewer than {least}",
                ok[action as usize]
            );
        }
    }
}

#[test]
fn reclaim_refused_while_frozen() {
    let (mut env, awards) = picks_awarded(0, &[(ALICE, 1_000_000)]);
    let award = awards[0];
    let prize = env.prize;
    let owner = env.owner.insecure_clone();
    let committed_at = env.h.account::<Award>(&award).committed_at;
    env.h.set_time(committed_at + UNCLAIMED_AFTER);
    set_frozen(&mut env, true).unwrap();
    assert_eq!(
        reclaim_on(&mut env, &prize, &owner, &award).map(|_| ()),
        Err(code(PrizeError::Frozen))
    );
    assert!(!env.h.account::<Award>(&award).reclaimed);
    set_frozen(&mut env, false).unwrap();
    reclaim_on(&mut env, &prize, &owner, &award).unwrap();
    assert!(env.h.account::<Award>(&award).reclaimed);
}

#[test]
fn reclaim_allowed_while_frozen_from_the_long_stop() {
    let (mut env, awards) = picks_awarded(0, &[(ALICE, 1_000_000)]);
    let award = awards[0];
    let prize = env.prize;
    let owner = env.owner.insecure_clone();
    let committed_at = env.h.account::<Award>(&award).committed_at;
    env.h.set_time(committed_at + UNCLAIMED_AFTER);
    set_frozen(&mut env, true).unwrap();
    env.h.set_time(committed_at + FROZEN_LONG_STOP - 1);
    assert_eq!(
        reclaim_on(&mut env, &prize, &owner, &award).map(|_| ()),
        Err(code(PrizeError::Frozen))
    );
    assert!(!env.h.account::<Award>(&award).reclaimed);
    env.h.set_time(committed_at + FROZEN_LONG_STOP);
    let stranger = env.h.funded();
    assert_eq!(
        reclaim_on(&mut env, &prize, &stranger, &award).map(|_| ()),
        Err(code(PrizeError::Unauthorized))
    );
    let before = env.h.account::<Prize>(&prize);
    reclaim_on(&mut env, &prize, &owner, &award).unwrap();
    let after = env.h.account::<Prize>(&prize);
    assert!(env.h.account::<Award>(&award).reclaimed);
    assert_eq!(after.free, before.free + 1_000_000);
    assert_eq!((after.reserved_principal, after.reserved_fees), (0, 0));
}
