mod common;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::program_pack::Pack;
use anchor_lang::system_program;
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::spl_token;
use common::prize_env::*;
use common::*;
use slop_prize::events::{AwardReclaimed, Paid};
use slop_prize::state::{payable, Award, AwardRule, Binding, Entry, Prize, Split};
use slop_prize::{accounts, instruction, PrizeError, REBIND_DELAY, UNCLAIMED_AFTER};
use solana_keypair::Keypair;
use solana_signer::Signer;

const ALICE: u64 = 4242;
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
    prizes: [Pubkey; 2],
    split_list: Option<(Vec<Entry>, Vec<Vec<[u8; 32]>>)>,
    batches: Vec<(Vec<Entry>, Vec<Vec<[u8; 32]>>)>,
    awards: Vec<(usize, Pubkey)>,
    wallets: Vec<Keypair>,
    stray: [u64; 2],
    claimed: [u64; 2],
}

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

/// The earliest clock time of call `step`: the deposit window over calls 0 to 399, the picks
/// window over 400 to 999, the rest of the split window over 1,000 to 1,399, then 400 more days
/// over the last 600 calls, so reclaims and releases come due.
fn clock_target(env: &Env, step: i64) -> i64 {
    let start = env.window_end - 10 * DAY;
    match step {
        0..=399 => start + step * 10 * DAY / 400,
        400..=999 => env.window_end + (step - 400) * 14 * DAY / 600,
        1_000..=1_399 => env.payout_deadline + (step - 1_000) * 76 * DAY / 400,
        _ => env.window_end + 90 * DAY + (step - 1_400) * 400 * DAY / 600,
    }
}

#[test]
fn invariant() {
    let mut env = setup(DAY, AwardRule::Split);
    let split_prize = env.prize;
    let picks_prize = create_prize(&mut env, [8; 32], AwardRule::SponsorPicks);
    let mut model = Model {
        prizes: [split_prize, picks_prize],
        split_list: None,
        batches: Vec::new(),
        awards: Vec::new(),
        wallets: (0..4).map(|i| keypair(0xA0 + i)).collect(),
        stray: [0; 2],
        claimed: [0; 2],
    };
    let mut rng = Rng(0x5107_5eed_2026_1210);
    let mut ok = [0u32; 20];
    let mut calls = 0u32;
    for step in 0..2_000i64 {
        let target = clock_target(&env, step);
        if env.h.now() < target {
            env.h.set_time(target);
        }
        let kind = rng.below(20) as usize;
        let which = rng.below(2) as usize;
        let prize = model.prizes[which];
        let result: Result<(), u32> = match kind {
            0 => deposit_to(&mut env, &prize, 1 + rng.below(2_000_000)),
            1 => {
                let list = random_list(&mut env, &mut rng);
                let round = split_round(&env, &split_prize) + if rng.chance(15) { 2 } else { 1 };
                let r = propose_split(&mut env, &split_prize, &list, round);
                r.map(|proofs| model.split_list = Some((list, proofs)))
            }
            2 => split_call(&mut env, &split_prize, rng.below(4)),
            3 => match model.split_list.clone() {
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
                            .push((0, award_key(&env.h, &split_prize, &list[i].source_digest)));
                    }
                    r
                }
                None => Err(u32::MAX),
            },
            4 => {
                let list = random_list(&mut env, &mut rng);
                let next = prize_state(&env, &picks_prize).picks_batches + 1;
                let batch = if rng.chance(15) { next + 1 } else { next };
                let r = commit_picks(&mut env, &picks_prize, batch, &list);
                r.map(|proofs| model.batches.push((list, proofs)))
            }
            5 if model.batches.is_empty() => Err(u32::MAX),
            5 => {
                let b = rng.below(model.batches.len() as u64) as usize;
                let (list, proofs) = model.batches[b].clone();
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
                        .push((1, award_key(&env.h, &picks_prize, &list[i].source_digest)));
                }
                r
            }
            6 | 7 => {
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
            8 => {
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
            9..=11 | 13 if model.awards.is_empty() => Err(u32::MAX),
            9..=11 => {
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
            12 => {
                let free = prize_state(&env, &prize).free;
                withdraw_on(&mut env, &prize, 1 + rng.below(free + 10))
            }
            13 => {
                let open: Vec<(usize, Pubkey)> = model
                    .awards
                    .iter()
                    .copied()
                    .filter(|(_, a)| !env.h.account::<Award>(a).paid)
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
            14 => {
                let batch = 1 + rng.below(model.batches.len() as u64 + 1) as u32;
                release_picks(&mut env, &picks_prize, batch)
            }
            15 => {
                let accrued = prize_state(&env, &prize).accrued_fees;
                let r = claim_fees_on(&mut env, &prize);
                if r.is_ok() {
                    model.claimed[which] += accrued;
                }
                r
            }
            16 => {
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
            17 => {
                let amount = 1 + rng.below(1_000);
                stray_transfer(&mut env, &prize, amount);
                model.stray[which] += amount;
                Ok(())
            }
            _ => {
                let seconds = if rng.chance(80) {
                    1 + rng.below(6 * HOUR as u64)
                } else {
                    1 + rng.below(3 * DAY as u64)
                };
                env.h.warp(seconds as i64);
                Ok(())
            }
        };
        calls += 1;
        if result.is_ok() {
            ok[kind] += 1;
        }
        check(&env, &model);
    }
    assert!(calls >= 2_000);
    println!("successful calls by kind: {ok:?}");
    for (kind, name) in [
        (0, "deposit"),
        (1, "propose"),
        (3, "split award"),
        (4, "picks"),
        (5, "pick award"),
        (8, "cancel"),
        (12, "withdraw"),
        (13, "reclaim"),
        (14, "release picks"),
        (15, "claim fees"),
        (16, "freeze"),
    ] {
        assert!(ok[kind] > 0, "no successful {name}");
    }
    assert!(ok[6] + ok[7] > 0, "no successful bind");
    assert!(ok[9] + ok[10] + ok[11] > 0, "no successful pay");
}
