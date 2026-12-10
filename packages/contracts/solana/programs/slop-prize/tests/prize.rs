mod common;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::{system_program, AccountSerialize, Space};
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::spl_token;
use common::*;
use slop_prize::events::*;
use slop_prize::state::{AwardRule, Prize, Split};
use slop_prize::{
    accounts, instruction, PrizeError, BACKSTOP, MAX_PAYOUT_PERIOD, MIN_PAYOUT_PERIOD,
};
use solana_keypair::Keypair;
use solana_signer::Signer;

const NETWORK: [u8; 32] = [7; 32];
const ID: [u8; 32] = [9; 32];
const CONSTRAINT_TOKEN_OWNER: u32 = anchor_lang::error::ErrorCode::ConstraintTokenOwner as u32;

struct Env {
    h: Harness,
    registrar: Keypair,
    identity: Keypair,
    split: Keypair,
    fee: Keypair,
    mint: Pubkey,
    owner: Keypair,
}

fn config_key(h: &Harness) -> Pubkey {
    h.pda(&[b"config"])
}

fn prize_key(h: &Harness, owner: &Pubkey, id: &[u8; 32]) -> Pubkey {
    h.pda(&[b"prize", owner.as_ref(), id])
}

fn vault_key(h: &Harness, prize: &Pubkey) -> Pubkey {
    h.pda(&[b"vault", prize.as_ref()])
}

fn split_key(h: &Harness, prize: &Pubkey) -> Pubkey {
    h.pda(&[b"split", prize.as_ref()])
}

fn allow_ix(env: &Env, mint: &Pubkey, allowed: bool) -> Instruction {
    env.h.ix(
        accounts::SetAllowedMint {
            registrar: env.registrar.pubkey(),
            payer: env.h.payer.pubkey(),
            config: config_key(&env.h),
            mint: *mint,
            allowed_mint: env.h.pda(&[b"mint", mint.as_ref()]),
            system_program: system_program::ID,
        },
        instruction::SetAllowedMint { allowed },
    )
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
    let owner = h.funded();
    let mut env = Env {
        h,
        registrar,
        identity,
        split,
        fee,
        mint,
        owner,
    };
    let ix = allow_ix(&env, &mint, true);
    let registrar = env.registrar.insecure_clone();
    env.h.send(&[ix], &[&registrar]).unwrap();
    env
}

#[derive(Clone, Copy)]
struct Terms {
    id: [u8; 32],
    window_start: i64,
    window_end: i64,
    payout_deadline: i64,
    rule: AwardRule,
    stated_amount: u64,
}

fn terms(h: &Harness, rule: AwardRule) -> Terms {
    let window_end = h.now() + 10 * DAY;
    Terms {
        id: ID,
        window_start: h.now() - DAY,
        window_end,
        payout_deadline: window_end + MIN_PAYOUT_PERIOD,
        rule,
        stated_amount: 1_000,
    }
}

fn create_ix(env: &Env, owner: &Pubkey, mint: &Pubkey, t: Terms) -> Instruction {
    let prize = prize_key(&env.h, owner, &t.id);
    env.h.ix(
        accounts::CreatePrize {
            owner: *owner,
            config: config_key(&env.h),
            allowed_mint: env.h.pda(&[b"mint", mint.as_ref()]),
            mint: *mint,
            prize,
            vault: vault_key(&env.h, &prize),
            token_program: spl_token::id(),
            system_program: system_program::ID,
        },
        instruction::CreatePrize {
            prize_id: t.id,
            window_start: t.window_start,
            window_end: t.window_end,
            payout_deadline: t.payout_deadline,
            rule: t.rule,
            stated_amount: t.stated_amount,
        },
    )
}

fn create(env: &mut Env, t: Terms) -> Pubkey {
    let owner = env.owner.insecure_clone();
    let ix = create_ix(env, &owner.pubkey(), &env.mint, t);
    env.h.send(&[ix], &[&owner]).unwrap();
    prize_key(&env.h, &owner.pubkey(), &t.id)
}

fn deposit_ix(
    env: &Env,
    prize: &Pubkey,
    depositor: &Pubkey,
    source: &Pubkey,
    amount: u64,
) -> Instruction {
    env.h.ix(
        accounts::Deposit {
            depositor: *depositor,
            prize: *prize,
            mint: env.mint,
            source: *source,
            vault: vault_key(&env.h, prize),
            token_program: spl_token::id(),
        },
        instruction::Deposit { amount },
    )
}

fn deposit(env: &mut Env, prize: &Pubkey, amount: u64) -> (Keypair, Pubkey) {
    let funder = env.h.funded();
    let source = env
        .h
        .create_token_account(&env.mint, &funder.pubkey(), amount);
    let ix = deposit_ix(env, prize, &funder.pubkey(), &source, amount);
    env.h.send(&[ix], &[&funder]).unwrap();
    (funder, source)
}

fn withdraw_ix(
    env: &Env,
    prize: &Pubkey,
    owner: &Pubkey,
    destination: &Pubkey,
    split: Option<Pubkey>,
    gross: u64,
) -> Instruction {
    env.h.ix(
        accounts::WithdrawUnused {
            owner: *owner,
            prize: *prize,
            mint: env.mint,
            vault: vault_key(&env.h, prize),
            destination: *destination,
            token_program: spl_token::id(),
            split,
        },
        instruction::WithdrawUnused { gross },
    )
}

fn withdraw(
    env: &mut Env,
    prize: &Pubkey,
    split: Option<Pubkey>,
    gross: u64,
) -> Result<Vec<String>, u32> {
    let owner = env.owner.insecure_clone();
    let destination = get_associated_token_address(&owner.pubkey(), &env.mint);
    if !env.h.exists(&destination) {
        env.h.create_ata(&env.mint.clone(), &owner.pubkey(), 0);
    }
    let ix = withdraw_ix(env, prize, &owner.pubkey(), &destination, split, gross);
    env.h.send_logs(&[ix], &[&owner])
}

fn claim_ix(env: &Env, prize: &Pubkey, fee_account: &Pubkey) -> Instruction {
    env.h.ix(
        accounts::ClaimFees {
            config: config_key(&env.h),
            prize: *prize,
            mint: env.mint,
            vault: vault_key(&env.h, prize),
            fee_account: *fee_account,
            token_program: spl_token::id(),
        },
        instruction::ClaimFees {},
    )
}

fn prize(env: &Env, key: &Pubkey) -> Prize {
    env.h.account(key)
}

fn put_split(env: &mut Env, prize: &Pubkey, committed: bool) -> Pubkey {
    let key = split_key(&env.h, prize);
    let split = Split {
        prize: *prize,
        root: [1; 32],
        total: 10,
        count: 1,
        round: 1,
        proposed_at: env.h.now(),
        committed_at: if committed { env.h.now() } else { 0 },
        awarded: 0,
        objected: false,
        voided: false,
        committed,
        released: false,
        bump: 255,
    };
    let mut data = Vec::new();
    split.try_serialize(&mut data).unwrap();
    data.resize(8 + Split::INIT_SPACE, 0);
    let program_id = env.h.program_id;
    env.h.put(key, program_id, data);
    key
}

#[test]
fn create_stores_terms_and_emits() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::SponsorPicks);
    let owner = env.owner.insecure_clone();
    let ix = create_ix(&env, &owner.pubkey(), &env.mint, t);
    let logs = env.h.send_logs(&[ix], &[&owner]).unwrap();
    let key = prize_key(&env.h, &owner.pubkey(), &ID);
    let p = prize(&env, &key);
    assert_eq!(p.owner, owner.pubkey());
    assert_eq!(p.prize_id, ID);
    assert_eq!(p.mint, env.mint);
    assert_eq!(p.rule, AwardRule::SponsorPicks);
    assert_eq!(
        (
            p.window_start,
            p.window_end,
            p.payout_deadline,
            p.stated_amount
        ),
        (t.window_start, t.window_end, t.payout_deadline, 1_000)
    );
    assert_eq!((p.free, p.accrued_fees, p.total_deposited), (0, 0, 0));
    assert_eq!(env.h.token_balance(&vault_key(&env.h, &key)), 0);
    let e = events::<PrizeCreated>(&logs);
    assert_eq!(e.len(), 1);
    assert_eq!(
        (
            e[0].prize,
            e[0].owner,
            e[0].prize_id,
            e[0].mint,
            e[0].rule,
            e[0].stated_amount
        ),
        (
            key,
            owner.pubkey(),
            ID,
            env.mint,
            AwardRule::SponsorPicks,
            1_000
        )
    );
    assert_eq!(
        (e[0].window_start, e[0].window_end, e[0].payout_deadline),
        (t.window_start, t.window_end, t.payout_deadline)
    );
}

#[test]
fn create_refuses() {
    let mut env = setup();
    let owner = env.owner.insecure_clone();
    let base = terms(&env.h, AwardRule::Split);
    let try_create = |env: &mut Env, t: Terms| {
        let ix = create_ix(env, &owner.pubkey(), &env.mint, t);
        env.h.send(&[ix], &[&owner])
    };
    let invalid = Err(code(PrizeError::InvalidInput));

    let unknown = env.h.create_mint(6);
    let ix = create_ix(&env, &owner.pubkey(), &unknown, base);
    assert_eq!(env.h.send(&[ix], &[&owner]), Err(3012));
    let registrar = env.registrar.insecure_clone();
    let ix = allow_ix(&env, &env.mint, false);
    env.h.send(&[ix], &[&registrar]).unwrap();
    assert_eq!(
        try_create(&mut env, base),
        Err(code(PrizeError::MintNotAllowed))
    );
    let ix = allow_ix(&env, &env.mint, true);
    env.h.send(&[ix], &[&registrar]).unwrap();

    let now = env.h.now();
    let mut t = base;
    t.window_end = now;
    t.payout_deadline = now + MIN_PAYOUT_PERIOD;
    assert_eq!(try_create(&mut env, t), invalid);
    let mut t = base;
    t.window_start = t.window_end;
    assert_eq!(try_create(&mut env, t), invalid);
    let mut t = base;
    t.window_start = t.window_end + 1;
    assert_eq!(try_create(&mut env, t), invalid);
    let mut t = base;
    t.payout_deadline = t.window_end + MIN_PAYOUT_PERIOD - 1;
    assert_eq!(try_create(&mut env, t), invalid);
    let mut t = base;
    t.payout_deadline = t.window_end + MAX_PAYOUT_PERIOD + 1;
    assert_eq!(try_create(&mut env, t), invalid);
    let mut t = base;
    t.stated_amount = 0;
    assert_eq!(try_create(&mut env, t), invalid);
    let mut t = base;
    t.id = [0; 32];
    assert_eq!(try_create(&mut env, t), invalid);
    let mut t = base;
    t.window_end = i64::MAX;
    t.payout_deadline = i64::MAX;
    assert_eq!(try_create(&mut env, t), Err(code(PrizeError::Arithmetic)));

    for key in [
        env.registrar.insecure_clone(),
        env.identity.insecure_clone(),
        env.split.insecure_clone(),
        env.fee.insecure_clone(),
    ] {
        let ix = create_ix(&env, &key.pubkey(), &env.mint, base);
        assert_eq!(
            env.h.send(&[ix], &[&key]),
            Err(code(PrizeError::InvalidKey))
        );
    }

    let mut t = base;
    t.payout_deadline = t.window_end + MAX_PAYOUT_PERIOD;
    try_create(&mut env, t).unwrap();
    let mut again = base;
    again.payout_deadline = base.window_end + MIN_PAYOUT_PERIOD;
    assert_eq!(try_create(&mut env, again), Err(ACCOUNT_IN_USE));

    let other = env.h.funded();
    let ix = create_ix(&env, &other.pubkey(), &env.mint, base);
    env.h.send(&[ix], &[&other]).unwrap();
    assert_eq!(
        prize(&env, &prize_key(&env.h, &other.pubkey(), &ID)).owner,
        other.pubkey()
    );
    let mut t = base;
    t.id = [8; 32];
    t.payout_deadline = t.window_end + MIN_PAYOUT_PERIOD;
    try_create(&mut env, t).unwrap();
}

#[test]
fn deposit_credits_free_and_total() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::Split);
    let key = create(&mut env, t);
    let funder = env.h.funded();
    let source = env.h.create_token_account(&env.mint, &funder.pubkey(), 700);
    let ix = deposit_ix(&env, &key, &funder.pubkey(), &source, 400);
    let logs = env.h.send_logs(&[ix], &[&funder]).unwrap();
    let e = events::<Deposited>(&logs);
    assert_eq!(
        (e[0].prize, e[0].depositor, e[0].amount),
        (key, funder.pubkey(), 400)
    );
    deposit(&mut env, &key, 250);
    let p = prize(&env, &key);
    assert_eq!((p.free, p.total_deposited), (650, 650));
    assert_eq!(env.h.token_balance(&vault_key(&env.h, &key)), 650);
    assert_eq!(env.h.token_balance(&source), 300);
}

#[test]
fn deposit_zero_refused() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::Split);
    let key = create(&mut env, t);
    let funder = env.h.funded();
    let source = env.h.create_token_account(&env.mint, &funder.pubkey(), 10);
    let ix = deposit_ix(&env, &key, &funder.pubkey(), &source, 0);
    assert_eq!(
        env.h.send(&[ix], &[&funder]),
        Err(code(PrizeError::InvalidInput))
    );
}

#[test]
fn deposit_at_or_after_window_end_refused() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::Split);
    let key = create(&mut env, t);
    env.h.set_time(t.window_end - 1);
    deposit(&mut env, &key, 5);
    let funder = env.h.funded();
    let source = env.h.create_token_account(&env.mint, &funder.pubkey(), 10);
    env.h.set_time(t.window_end);
    let ix = deposit_ix(&env, &key, &funder.pubkey(), &source, 5);
    assert_eq!(
        env.h.send(&[ix], &[&funder]),
        Err(code(PrizeError::WindowClosed))
    );
    env.h.warp(DAY);
    let ix = deposit_ix(&env, &key, &funder.pubkey(), &source, 5);
    assert_eq!(
        env.h.send(&[ix], &[&funder]),
        Err(code(PrizeError::WindowClosed))
    );
    assert_eq!(prize(&env, &key).free, 5);
}

#[test]
fn plain_transfer_to_vault_is_not_credited() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::SponsorPicks);
    let key = create(&mut env, t);
    deposit(&mut env, &key, 100);
    let funder = env.h.funded();
    let source = env.h.create_token_account(&env.mint, &funder.pubkey(), 50);
    let vault = vault_key(&env.h, &key);
    let ix = spl_token::instruction::transfer(
        &spl_token::id(),
        &source,
        &vault,
        &funder.pubkey(),
        &[],
        50,
    )
    .unwrap();
    env.h.send(&[ix], &[&funder]).unwrap();
    assert_eq!(env.h.token_balance(&vault), 150);
    assert_eq!(prize(&env, &key).free, 100);
    env.h.set_time(t.payout_deadline);
    assert_eq!(
        withdraw(&mut env, &key, None, 101),
        Err(code(PrizeError::InsufficientFreeBalance))
    );
    withdraw(&mut env, &key, None, 100).unwrap();
    assert_eq!(prize(&env, &key).free, 0);
    assert_eq!(env.h.token_balance(&vault), 52);
}

#[test]
fn withdraw_refused_when_vault_short_of_held() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::SponsorPicks);
    let key = create(&mut env, t);
    deposit(&mut env, &key, 100);
    let vault = vault_key(&env.h, &key);
    let mint = env.mint;
    env.h.create_token_account_at(vault, &mint, &key, 99);
    env.h.set_time(t.payout_deadline);
    assert_eq!(
        withdraw(&mut env, &key, None, 1),
        Err(code(PrizeError::InsufficientFreeBalance))
    );
}

#[test]
fn withdraw_zero_refused() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::SponsorPicks);
    let key = create(&mut env, t);
    deposit(&mut env, &key, 100);
    env.h.set_time(t.payout_deadline);
    assert_eq!(
        withdraw(&mut env, &key, None, 0),
        Err(code(PrizeError::InvalidInput))
    );
}

#[test]
fn withdraw_locked_before_payout_deadline() {
    for rule in [AwardRule::Split, AwardRule::SponsorPicks] {
        let mut env = setup();
        let t = terms(&env.h, rule);
        let key = create(&mut env, t);
        deposit(&mut env, &key, 100);
        assert_eq!(
            withdraw(&mut env, &key, None, 10),
            Err(code(PrizeError::Locked))
        );
        env.h.set_time(t.payout_deadline - 1);
        assert_eq!(
            withdraw(&mut env, &key, None, 10),
            Err(code(PrizeError::Locked))
        );
        let split = put_split(&mut env, &key, true);
        assert_eq!(
            withdraw(&mut env, &key, Some(split), 10),
            Err(code(PrizeError::Locked))
        );
    }
}

#[test]
fn picks_prize_withdrawable_from_payout_deadline() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::SponsorPicks);
    let key = create(&mut env, t);
    deposit(&mut env, &key, 100);
    env.h.set_time(t.payout_deadline);
    withdraw(&mut env, &key, None, 10).unwrap();
    assert_eq!(prize(&env, &key).free, 90);
}

#[test]
fn split_prize_locked_at_payout_deadline_without_committed_split() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::Split);
    let key = create(&mut env, t);
    deposit(&mut env, &key, 100);
    env.h.set_time(t.payout_deadline);
    assert_eq!(
        withdraw(&mut env, &key, None, 10),
        Err(code(PrizeError::Locked))
    );
    let split = split_key(&env.h, &key);
    assert_eq!(
        withdraw(&mut env, &key, Some(split), 10),
        Err(code(PrizeError::Locked))
    );
    put_split(&mut env, &key, false);
    assert_eq!(
        withdraw(&mut env, &key, Some(split), 10),
        Err(code(PrizeError::Locked))
    );
    let wrong = keypair(40).pubkey();
    assert_eq!(withdraw(&mut env, &key, Some(wrong), 10), Err(2006));
    put_split(&mut env, &key, true);
    withdraw(&mut env, &key, Some(split), 10).unwrap();
    assert_eq!(prize(&env, &key).free, 90);
}

#[test]
fn any_prize_withdrawable_from_window_end_plus_90_days() {
    let mut env = setup();
    let mut t = terms(&env.h, AwardRule::Split);
    t.payout_deadline = t.window_end + MAX_PAYOUT_PERIOD;
    let key = create(&mut env, t);
    deposit(&mut env, &key, 100);
    env.h.set_time(t.window_end + BACKSTOP - 1);
    assert_eq!(
        withdraw(&mut env, &key, None, 10),
        Err(code(PrizeError::Locked))
    );
    env.h.set_time(t.window_end + BACKSTOP);
    withdraw(&mut env, &key, None, 10).unwrap();
    assert_eq!(prize(&env, &key).free, 90);
}

#[test]
fn withdraw_takes_2_percent_rounded_up() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::SponsorPicks);
    let key = create(&mut env, t);
    deposit(&mut env, &key, 1_000);
    env.h.set_time(t.payout_deadline);
    let logs = withdraw(&mut env, &key, None, 101).unwrap();
    let destination = get_associated_token_address(&env.owner.pubkey(), &env.mint);
    assert_eq!(env.h.token_balance(&destination), 98);
    assert_eq!(env.h.token_balance(&vault_key(&env.h, &key)), 902);
    let p = prize(&env, &key);
    assert_eq!(
        (
            p.free,
            p.accrued_fees,
            p.total_withdrawn,
            p.total_withdrawal_fees
        ),
        (899, 3, 101, 3)
    );
    let e = events::<UnusedWithdrawn>(&logs);
    assert_eq!(
        (e[0].prize, e[0].destination, e[0].gross, e[0].net, e[0].fee),
        (key, destination, 101, 98, 3)
    );
    assert_eq!(slop_prize::math::fee_for(1), 1);
    assert_eq!(slop_prize::math::fee_for(50), 1);
    assert_eq!(slop_prize::math::fee_for(51), 2);
    withdraw(&mut env, &key, None, 1).unwrap();
    let p = prize(&env, &key);
    assert_eq!((p.free, p.accrued_fees), (898, 4));
    assert_eq!(env.h.token_balance(&destination), 98);
}

#[test]
fn only_owner_withdraws() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::SponsorPicks);
    let key = create(&mut env, t);
    deposit(&mut env, &key, 100);
    env.h.set_time(t.payout_deadline);
    let stranger = env.h.funded();
    let destination = env.h.create_token_account(&env.mint, &stranger.pubkey(), 0);
    let ix = withdraw_ix(&env, &key, &stranger.pubkey(), &destination, None, 10);
    assert_eq!(
        env.h.send(&[ix], &[&stranger]),
        Err(code(PrizeError::Unauthorized))
    );
    let owner = env.owner.pubkey();
    let foreign = env.h.create_token_account(&env.mint, &stranger.pubkey(), 0);
    let ix = withdraw_ix(&env, &key, &owner, &foreign, None, 10);
    let signer = env.owner.insecure_clone();
    assert_eq!(env.h.send(&[ix], &[&signer]), Err(CONSTRAINT_TOKEN_OWNER));
    assert_eq!(prize(&env, &key).free, 100);
}

#[test]
fn claim_fees_sends_accrued_to_fee_recipient_ata_and_zeroes() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::SponsorPicks);
    let key = create(&mut env, t);
    deposit(&mut env, &key, 1_000);
    env.h.set_time(t.payout_deadline);
    withdraw(&mut env, &key, None, 101).unwrap();
    let fee = env.fee.pubkey();
    let mint = env.mint;
    let fee_ata = env.h.create_ata(&mint, &fee, 0);
    let stranger_account = env.h.create_token_account(&mint, &keypair(41).pubkey(), 0);
    let ix = claim_ix(&env, &key, &stranger_account);
    assert_eq!(env.h.send(&[ix], &[]), Err(code(PrizeError::Unauthorized)));
    let ix = claim_ix(&env, &key, &fee_ata);
    let logs = env.h.send_logs(&[ix], &[]).unwrap();
    assert_eq!(env.h.token_balance(&fee_ata), 3);
    assert_eq!(env.h.token_balance(&vault_key(&env.h, &key)), 899);
    assert_eq!(prize(&env, &key).accrued_fees, 0);
    let e = events::<FeesClaimed>(&logs);
    assert_eq!(
        (e[0].prize, e[0].fee_account, e[0].amount),
        (key, fee_ata, 3)
    );
}

#[test]
fn claim_fees_with_zero_refused() {
    let mut env = setup();
    let t = terms(&env.h, AwardRule::SponsorPicks);
    let key = create(&mut env, t);
    let fee = env.fee.pubkey();
    let mint = env.mint;
    let fee_ata = env.h.create_ata(&mint, &fee, 0);
    let ix = claim_ix(&env, &key, &fee_ata);
    assert_eq!(env.h.send(&[ix], &[]), Err(code(PrizeError::InvalidInput)));
}
