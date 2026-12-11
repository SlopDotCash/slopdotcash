mod common;

use anchor_lang::prelude::Pubkey;
use anchor_lang::system_program;
use common::prize_env::*;
use common::*;
use slop_prize::events::{BindingCancelled, BindingVoided, DestinationBound};
use slop_prize::state::{payable, Award, AwardRule, Binding, BindingSlot, Entry};
use slop_prize::{accounts, instruction, PrizeError, MAX_CANCELS_BETWEEN_PAYMENTS, REBIND_DELAY};
use solana_keypair::Keypair;
use solana_signer::Signer;

const ALICE: u64 = 4242;
const BINDING_DELAY: i64 = 2 * DAY;
const E6: u64 = 1_000_000;

fn wallet() -> Keypair {
    keypair(0xB0)
}

fn evil() -> Keypair {
    keypair(0xE1)
}

fn base() -> Env {
    let mut env = setup(BINDING_DELAY, AwardRule::SponsorPicks);
    let prize = env.prize;
    deposit_to(&mut env, &prize, 10_000 * E6).unwrap();
    env
}

/// Commits one award to `actor` of `gross` at the current time, which must be inside the
/// picks window.
fn commit_award(env: &mut Env, actor: u64, gross: u64) -> Pubkey {
    award_picks(env, &[(actor, gross)])[0]
}

fn payable_now(env: &Env, actor: u64) -> Option<(Pubkey, u64)> {
    payable(&binding(env, actor), env.h.now())
}

fn stage_raw(env: &mut Env, entry: Entry) -> Result<(), u32> {
    let (prize, owner) = (env.prize, env.owner.insecure_clone());
    let staging = staging_key(&env.h, &prize, &owner.pubkey());
    if !env.h.exists(&staging) {
        let ix = env.h.ix(
            accounts::OpenStaging {
                stager: owner.pubkey(),
                prize,
                staging,
                system_program: system_program::ID,
            },
            instruction::OpenStaging {},
        );
        env.h.send(&[ix], &[&owner]).unwrap();
    }
    let ix = env.h.ix(
        accounts::StageEntries {
            stager: owner.pubkey(),
            staging,
        },
        instruction::StageEntries {
            entries: vec![entry],
        },
    );
    env.h.send(&[ix], &[&owner])
}

#[test]
fn commit_reserves_principal_and_fee() {
    let mut env = base();
    env.h.set_time(env.window_end);
    let award = commit_award(&mut env, ALICE, 100 * E6);
    let a: Award = env.h.account(&award);
    assert_eq!((a.actor_id, a.gross, a.fee), (ALICE, 100 * E6, 2 * E6));
    let p = prize_state(&env, &env.prize);
    assert_eq!((p.reserved_principal, p.reserved_fees), (98 * E6, 2 * E6));
    assert_eq!(p.free, 9_900 * E6);
}

#[test]
fn commit_refuses_duplicate_and_zero_and_overdraw() {
    let mut env = base();
    env.h.set_time(env.window_end);
    let prize = env.prize;
    let list = fresh_entries(&mut env, &[(ALICE, 100 * E6)]);
    let proofs = commit_picks(&mut env, &prize, 1, &list).unwrap();
    commit_pick_award(&mut env, &prize, 1, &list[0], 0, &proofs[0]).unwrap();
    assert_eq!(
        commit_pick_award(&mut env, &prize, 1, &list[0], 0, &proofs[0]),
        Err(ACCOUNT_IN_USE)
    );
    let zero_actor = Entry {
        actor_id: 0,
        gross: E6,
        source_digest: source(1_000),
    };
    assert_eq!(
        stage_raw(&mut env, zero_actor),
        Err(code(PrizeError::InvalidInput))
    );
    let zero_gross = Entry {
        actor_id: ALICE,
        gross: 0,
        source_digest: source(1_000),
    };
    assert_eq!(
        stage_raw(&mut env, zero_gross),
        Err(code(PrizeError::InvalidInput))
    );
    let zero_source = Entry {
        actor_id: ALICE,
        gross: E6,
        source_digest: [0; 32],
    };
    assert_eq!(
        stage_raw(&mut env, zero_source),
        Err(code(PrizeError::SourceNotIncreasing))
    );
    let overdraw = fresh_entries(&mut env, &[(ALICE, 9_901 * E6)]);
    assert_eq!(
        commit_picks(&mut env, &prize, 2, &overdraw).map(|_| ()),
        Err(code(PrizeError::InsufficientFreeBalance))
    );
}

#[test]
fn bind_requires_identity_authority() {
    let mut env = base();
    let prize = env.prize;
    let stranger = env.h.funded();
    let w = wallet();
    let ix = bind_ix(
        &env,
        &prize,
        &stranger.pubkey(),
        &w.pubkey(),
        ALICE,
        0,
        [5; 32],
        env.h.now() + 1,
    );
    assert_eq!(
        env.h.send(&[ix], &[&stranger, &w]),
        Err(code(PrizeError::Unauthorized))
    );
}

#[test]
fn bind_requires_wallet_signature() {
    let mut env = base();
    let prize = env.prize;
    let identity = env.identity.insecure_clone();
    let mut ix = bind_ix(
        &env,
        &prize,
        &identity.pubkey(),
        &wallet().pubkey(),
        ALICE,
        0,
        [5; 32],
        env.h.now() + DAY,
    );
    ix.accounts[1].is_signer = false;
    assert_eq!(env.h.send(&[ix], &[&identity]), Err(ACCOUNT_NOT_SIGNER));
}

#[test]
fn bind_needs_both_identity_authority_and_destination_signatures() {
    let mut env = base();
    let prize = env.prize;
    let identity = env.identity.insecure_clone();
    let w = wallet();
    let mut ix = bind_ix(
        &env,
        &prize,
        &identity.pubkey(),
        &w.pubkey(),
        ALICE,
        0,
        [5; 32],
        env.h.now() + DAY,
    );
    ix.accounts[0].is_signer = false;
    assert_eq!(env.h.send(&[ix], &[&w]), Err(ACCOUNT_NOT_SIGNER));
    let mut ix = bind_ix(
        &env,
        &prize,
        &identity.pubkey(),
        &w.pubkey(),
        ALICE,
        0,
        [5; 32],
        env.h.now() + DAY,
    );
    ix.accounts[1].is_signer = false;
    assert_eq!(env.h.send(&[ix], &[&identity]), Err(ACCOUNT_NOT_SIGNER));
    assert!(!env.h.exists(&binding_key(&env.h, &prize, ALICE)));
    assert_eq!(bind(&mut env, ALICE, &w), 1);
}

#[test]
fn bind_stale_version_and_expiry_refuse() {
    let mut env = base();
    let prize = env.prize;
    let identity = env.identity.insecure_clone();
    let w = wallet();
    bind(&mut env, ALICE, &w);
    let now = env.h.now();
    let stale = bind_ix(
        &env,
        &prize,
        &identity.pubkey(),
        &w.pubkey(),
        ALICE,
        0,
        [5; 32],
        now + DAY,
    );
    assert_eq!(
        env.h.send(&[stale], &[&identity, &w]),
        Err(code(PrizeError::InvalidBinding))
    );
    let expired = bind_ix(
        &env,
        &prize,
        &identity.pubkey(),
        &w.pubkey(),
        ALICE,
        1,
        [5; 32],
        now - 1,
    );
    assert_eq!(
        env.h.send(&[expired], &[&identity, &w]),
        Err(code(PrizeError::InvalidBinding))
    );
    let ahead = bind_ix(
        &env,
        &prize,
        &identity.pubkey(),
        &w.pubkey(),
        ALICE,
        2,
        [5; 32],
        now + DAY,
    );
    assert_eq!(
        env.h.send(&[ahead], &[&identity, &w]),
        Err(code(PrizeError::InvalidBinding))
    );
    let at_now = bind_ix(
        &env,
        &prize,
        &identity.pubkey(),
        &w.pubkey(),
        ALICE,
        1,
        [5; 32],
        now,
    );
    env.h.send(&[at_now], &[&identity, &w]).unwrap();
    assert_eq!(binding(&env, ALICE).latest.version, 2);
}

#[test]
fn bind_refuses_zero_actor_zero_claim_and_identity_authority_as_destination() {
    let mut env = base();
    let prize = env.prize;
    let identity = env.identity.insecure_clone();
    let w = wallet();
    let now = env.h.now();
    let zero_actor = bind_ix(
        &env,
        &prize,
        &identity.pubkey(),
        &w.pubkey(),
        0,
        0,
        [5; 32],
        now + DAY,
    );
    assert_eq!(
        env.h.send(&[zero_actor], &[&identity, &w]),
        Err(code(PrizeError::InvalidBinding))
    );
    let zero_claim = bind_ix(
        &env,
        &prize,
        &identity.pubkey(),
        &w.pubkey(),
        ALICE,
        0,
        [0; 32],
        now + DAY,
    );
    assert_eq!(
        env.h.send(&[zero_claim], &[&identity, &w]),
        Err(code(PrizeError::InvalidBinding))
    );
    let to_identity = bind_ix(
        &env,
        &prize,
        &identity.pubkey(),
        &identity.pubkey(),
        ALICE,
        0,
        [5; 32],
        now + DAY,
    );
    assert_eq!(
        env.h.send(&[to_identity], &[&identity]),
        Err(code(PrizeError::InvalidBinding))
    );
    assert!(!env.h.exists(&binding_key(&env.h, &prize, ALICE)));
}

#[test]
fn bind_refused_while_frozen() {
    let mut env = base();
    let prize = env.prize;
    set_frozen(&mut env, true).unwrap();
    assert_eq!(
        bind_on(&mut env, &prize, ALICE, &wallet()),
        Err(code(PrizeError::Frozen))
    );
    set_frozen(&mut env, false).unwrap();
    assert_eq!(bind(&mut env, ALICE, &wallet()), 1);
}

#[test]
fn first_binding_active_at_once() {
    let mut env = base();
    let prize = env.prize;
    let identity = env.identity.insecure_clone();
    let w = wallet();
    let before = env.h.svm.get_balance(&identity.pubkey()).unwrap();
    let ix = bind_ix(
        &env,
        &prize,
        &identity.pubkey(),
        &w.pubkey(),
        ALICE,
        0,
        [5; 32],
        env.h.now() + DAY,
    );
    let logs = env.h.send_logs(&[ix], &[&identity, &w]).unwrap();
    let key = binding_key(&env.h, &prize, ALICE);
    let rent = env.h.svm.get_balance(&key).unwrap();
    assert_eq!(
        env.h.svm.get_balance(&identity.pubkey()).unwrap(),
        before - rent
    );
    let b = binding(&env, ALICE);
    assert_eq!(
        (b.prize, b.actor_id, b.paid_version, b.cancel_count),
        (prize, ALICE, 0, 0)
    );
    assert_eq!(
        b.latest,
        BindingSlot {
            destination: w.pubkey(),
            version: 1,
            claim_digest: [5; 32],
            activates_at: env.h.now(),
            cancelled: false,
        }
    );
    assert_eq!(b.prior, BindingSlot::default());
    assert_eq!(payable_now(&env, ALICE), Some((w.pubkey(), 1)));
    let e = &events::<DestinationBound>(&logs)[0];
    assert_eq!(
        (
            e.prize,
            e.actor_id,
            e.destination,
            e.version,
            e.claim_digest,
            e.activates_at
        ),
        (prize, ALICE, w.pubkey(), 1, [5; 32], env.h.now())
    );
}

#[test]
fn replacement_activates_after_3_days_and_prior_stays_payable() {
    let mut env = base();
    env.h.set_time(env.window_end);
    let award = commit_award(&mut env, ALICE, 100 * E6);
    let w = wallet();
    let first = bind(&mut env, ALICE, &w);
    let bound_at = env.h.now();
    let second = bind(&mut env, ALICE, &evil());
    let b = binding(&env, ALICE);
    assert_eq!(b.latest.activates_at, bound_at + REBIND_DELAY);
    assert_eq!(b.prior.version, first);
    env.h.warp(BINDING_DELAY);
    assert_eq!(payable_now(&env, ALICE), Some((w.pubkey(), first)));
    assert_eq!(
        pay(&mut env, &award, &evil().pubkey(), second),
        Err(code(PrizeError::InvalidBinding))
    );
    pay(&mut env, &award, &w.pubkey(), first).unwrap();
    assert_eq!(wallet_balance(&env, &w.pubkey()), 98 * E6);
    env.h.set_time(bound_at + REBIND_DELAY);
    assert_eq!(payable_now(&env, ALICE), Some((evil().pubkey(), second)));
}

#[test]
fn pay_waits_binding_delay_then_sends_net_and_accrues_fee() {
    let mut env = base();
    env.h.set_time(env.window_end);
    let w = wallet();
    let v = bind(&mut env, ALICE, &w);
    let award = commit_award(&mut env, ALICE, 100 * E6);
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), v),
        Err(code(PrizeError::AwardPending))
    );
    env.h.warp(BINDING_DELAY - 1);
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), v),
        Err(code(PrizeError::AwardPending))
    );
    env.h.warp(1);
    pay(&mut env, &award, &w.pubkey(), v).unwrap();
    assert_eq!(wallet_balance(&env, &w.pubkey()), 98 * E6);
    let p = prize_state(&env, &env.prize);
    assert_eq!((p.reserved_principal, p.reserved_fees), (0, 0));
    assert_eq!(
        (p.total_paid, p.total_payout_fees, p.accrued_fees),
        (98 * E6, 2 * E6, 2 * E6)
    );
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), v),
        Err(code(PrizeError::InvalidInput))
    );
}

#[test]
fn pay_stale_or_missing_binding_refuses() {
    let mut env = base();
    env.h.set_time(env.window_end);
    let award = commit_award(&mut env, ALICE, 100 * E6);
    env.h.warp(BINDING_DELAY);
    let w = wallet();
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), 0),
        Err(ACCOUNT_NOT_INITIALIZED)
    );
    let v = bind(&mut env, ALICE, &w);
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), v + 1),
        Err(code(PrizeError::InvalidBinding))
    );
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), 0),
        Err(code(PrizeError::InvalidBinding))
    );
    pay(&mut env, &award, &w.pubkey(), v).unwrap();
}

#[test]
fn claim_fees_sends_to_fee_recipient() {
    let mut env = base();
    env.h.set_time(env.window_end);
    let w = wallet();
    let v = bind(&mut env, ALICE, &w);
    let award = commit_award(&mut env, ALICE, 100 * E6);
    env.h.warp(BINDING_DELAY);
    pay(&mut env, &award, &w.pubkey(), v).unwrap();
    let prize = env.prize;
    claim_fees_on(&mut env, &prize).unwrap();
    assert_eq!(wallet_balance(&env, &keypair(4).pubkey()), 2 * E6);
    assert_eq!(prize_state(&env, &prize).accrued_fees, 0);
    assert_eq!(
        claim_fees_on(&mut env, &prize),
        Err(code(PrizeError::InvalidInput))
    );
}

#[test]
fn cancel_binding_refused_before_payout_deadline() {
    let mut env = base();
    let v = bind(&mut env, ALICE, &wallet());
    assert_eq!(cancel(&mut env, ALICE, v), Err(code(PrizeError::Locked)));
    env.h.set_time(env.payout_deadline - 1);
    assert_eq!(cancel(&mut env, ALICE, v), Err(code(PrizeError::Locked)));
}

#[test]
fn cancel_binding_allowed_after_payout_deadline_inside_window() {
    let mut env = base();
    env.h.set_time(env.payout_deadline);
    let v = bind(&mut env, ALICE, &wallet());
    let (prize, owner) = (env.prize, env.owner.insecure_clone());
    let logs = cancel_on(&mut env, &prize, &owner, ALICE, v, None).unwrap();
    assert_eq!(payable_now(&env, ALICE), None);
    let b = binding(&env, ALICE);
    assert!(b.latest.cancelled);
    assert_eq!(b.cancel_count, 1);
    let e = &events::<BindingCancelled>(&logs)[0];
    assert_eq!((e.prize, e.actor_id, e.version), (prize, ALICE, v));
}

#[test]
fn cancel_binding_only_owner_and_limited() {
    let mut env = base();
    env.h.set_time(env.payout_deadline);
    let w = wallet();
    let mut v = bind(&mut env, ALICE, &w);
    let prize = env.prize;
    let stranger = env.h.funded();
    assert_eq!(
        cancel_on(&mut env, &prize, &stranger, ALICE, v, None).map(|_| ()),
        Err(code(PrizeError::Unauthorized))
    );
    for _ in 0..MAX_CANCELS_BETWEEN_PAYMENTS {
        cancel(&mut env, ALICE, v).unwrap();
        v = bind(&mut env, ALICE, &w);
        env.h.warp(REBIND_DELAY);
    }
    assert_eq!(binding(&env, ALICE).cancel_count, 3);
    assert_eq!(
        cancel(&mut env, ALICE, v),
        Err(code(PrizeError::CancelLimit))
    );
}

#[test]
fn rebind_compromised_authority_cannot_redirect_committed_award() {
    let mut env = base();
    env.h.set_time(env.window_end);
    let award = commit_award(&mut env, ALICE, 500 * E6);
    let w = wallet();
    let good = bind(&mut env, ALICE, &w);
    let bad = bind(&mut env, ALICE, &evil());
    assert_eq!(payable_now(&env, ALICE), Some((w.pubkey(), good)));
    env.h.warp(BINDING_DELAY);
    assert_eq!(
        pay(&mut env, &award, &evil().pubkey(), bad),
        Err(code(PrizeError::InvalidBinding))
    );
    cancel(&mut env, ALICE, bad).unwrap();
    env.h.warp(REBIND_DELAY);
    assert_eq!(
        pay(&mut env, &award, &evil().pubkey(), bad),
        Err(code(PrizeError::InvalidBinding))
    );
    pay(&mut env, &award, &w.pubkey(), good).unwrap();
    assert_eq!(wallet_balance(&env, &w.pubkey()), 490 * E6);
    assert_eq!(wallet_balance(&env, &evil().pubkey()), 0);
}

#[test]
fn rebind_first_binding_immediate_replacement_after_three_days() {
    let mut env = base();
    let first = bind(&mut env, ALICE, &wallet());
    assert_eq!(payable_now(&env, ALICE).map(|p| p.1), Some(first));
    assert_eq!(binding(&env, ALICE).latest.activates_at, env.h.now());
    let second = bind(&mut env, ALICE, &evil());
    let b = binding(&env, ALICE);
    assert_eq!(b.latest.activates_at, env.h.now() + 3 * DAY);
    assert_eq!(b.prior.version, first);
    env.h.warp(3 * DAY - 1);
    assert_eq!(payable_now(&env, ALICE).map(|p| p.1), Some(first));
    env.h.warp(1);
    assert_eq!(payable_now(&env, ALICE), Some((evil().pubkey(), second)));
}

#[test]
fn rebind_replacing_a_pending_replacement_keeps_the_active_binding() {
    let mut env = base();
    let first = bind(&mut env, ALICE, &wallet());
    bind(&mut env, ALICE, &evil());
    env.h.warp(DAY);
    let third = bind(&mut env, ALICE, &keypair(0xE2));
    assert_eq!(payable_now(&env, ALICE).map(|p| p.1), Some(first));
    assert_eq!(binding(&env, ALICE).prior.version, first);
    env.h.warp(3 * DAY);
    assert_eq!(payable_now(&env, ALICE).map(|p| p.1), Some(third));
}

#[test]
fn rebind_owner_cancels_pending_replacement_during_lock() {
    let mut env = base();
    let w = wallet();
    let first = bind(&mut env, ALICE, &w);
    let second = bind(&mut env, ALICE, &evil());
    let prize = env.prize;
    let stranger = env.h.funded();
    assert_eq!(
        cancel_on(&mut env, &prize, &stranger, ALICE, second, None).map(|_| ()),
        Err(code(PrizeError::Unauthorized))
    );
    cancel(&mut env, ALICE, second).unwrap();
    assert_eq!(binding(&env, ALICE).latest.activates_at, i64::MAX);
    assert_eq!(
        cancel(&mut env, ALICE, second),
        Err(code(PrizeError::InvalidBinding))
    );
    env.h.warp(30 * DAY);
    assert_eq!(payable_now(&env, ALICE), Some((w.pubkey(), first)));
    assert_eq!(binding(&env, ALICE).cancel_count, 1);
    assert_eq!(
        cancel(&mut env, ALICE, first),
        Err(code(PrizeError::InvalidBinding))
    );
    let third = bind(&mut env, ALICE, &w);
    assert_eq!(third, 3);
    env.h.warp(3 * DAY);
    assert_eq!(payable_now(&env, ALICE).map(|p| p.1), Some(third));
}

#[test]
fn rebind_after_cancelled_active_binding_waits_and_pays_nothing_meanwhile() {
    let mut env = base();
    env.h.set_time(env.payout_deadline);
    let w = wallet();
    let first = bind(&mut env, ALICE, &w);
    cancel(&mut env, ALICE, first).unwrap();
    let second = bind(&mut env, ALICE, &w);
    assert_eq!(binding(&env, ALICE).prior, BindingSlot::default());
    assert_eq!(payable_now(&env, ALICE), None);
    env.h.warp(3 * DAY);
    assert_eq!(payable_now(&env, ALICE).map(|p| p.1), Some(second));
}

#[test]
fn cancel_binding_refused_outside_window() {
    let mut env = base();
    env.h.set_time(env.payout_deadline);
    let v = bind(&mut env, ALICE, &wallet());
    env.h.warp(BINDING_DELAY);
    assert_eq!(
        cancel(&mut env, ALICE, v),
        Err(code(PrizeError::InvalidBinding))
    );
}

#[test]
fn cancel_rules() {
    const BOB: u64 = 77;
    let mut env = base();
    let prize = env.prize;
    let owner = env.owner.insecure_clone();
    let w = wallet();
    bind(&mut env, ALICE, &w);
    let second = bind(&mut env, ALICE, &evil());
    cancel(&mut env, ALICE, second).unwrap();
    assert_eq!(binding(&env, ALICE).cancel_count, 1);
    let bob = bind(&mut env, BOB, &w);

    env.h.set_time(env.payout_deadline - 1);
    let award = commit_award(&mut env, BOB, 10 * E6);
    let other_actor = commit_award(&mut env, ALICE, 10 * E6);
    let mut env2 = base();
    env2.h.set_time(env2.window_end);
    let foreign = commit_award(&mut env2, BOB, 10 * E6);
    let foreign_account = env2.h.svm.get_account(&foreign).unwrap();
    env.h.svm.set_account(foreign, foreign_account).unwrap();

    env.h.set_time(env.payout_deadline);
    assert_eq!(
        cancel(&mut env, BOB, bob),
        Err(code(PrizeError::InvalidBinding))
    );
    assert_eq!(
        cancel_on(&mut env, &prize, &owner, BOB, bob, Some(foreign)).map(|_| ()),
        Err(code(PrizeError::InvalidInput))
    );
    assert_eq!(
        cancel_on(&mut env, &prize, &owner, BOB, bob, Some(other_actor)).map(|_| ()),
        Err(code(PrizeError::InvalidInput))
    );
    let committed_at = env.h.account::<Award>(&award).committed_at;
    env.h.set_time(committed_at + BINDING_DELAY);
    assert_eq!(
        cancel_on(&mut env, &prize, &owner, BOB, bob, Some(award)).map(|_| ()),
        Err(code(PrizeError::InvalidBinding))
    );
    env.h.set_time(committed_at + BINDING_DELAY - 1);
    cancel_on(&mut env, &prize, &owner, BOB, bob, Some(award)).unwrap();
    assert_eq!(binding(&env, BOB).cancel_count, 1);
    assert_eq!(payable_now(&env, BOB), None);
}

#[test]
fn cancels_are_limited_between_payments_and_not_counted_during_identity_rotation() {
    let mut env = base();
    env.h.set_time(env.payout_deadline - 1);
    let award = commit_award(&mut env, ALICE, 10 * E6);
    env.h.set_time(env.payout_deadline);
    let w = wallet();
    let mut v = bind(&mut env, ALICE, &w);
    for _ in 0..3 {
        cancel(&mut env, ALICE, v).unwrap();
        v = bind(&mut env, ALICE, &w);
        env.h.warp(REBIND_DELAY);
    }
    assert_eq!(
        cancel(&mut env, ALICE, v),
        Err(code(PrizeError::CancelLimit))
    );

    let registrar = env.registrar.insecure_clone();
    let propose = env.h.ix(
        accounts::RegistrarOnly {
            registrar: registrar.pubkey(),
            config: config_key(&env.h),
        },
        instruction::ProposeIdentityAuthority {
            next: keypair(9).pubkey(),
        },
    );
    env.h.send(&[propose], &[&registrar]).unwrap();
    cancel(&mut env, ALICE, v).unwrap();
    assert_eq!(binding(&env, ALICE).cancel_count, 3);
    v = bind(&mut env, ALICE, &w);
    env.h.warp(REBIND_DELAY);
    let withdraw_rotation = env.h.ix(
        accounts::RegistrarOnly {
            registrar: registrar.pubkey(),
            config: config_key(&env.h),
        },
        instruction::CancelIdentityAuthority {},
    );
    env.h.send(&[withdraw_rotation], &[&registrar]).unwrap();
    assert_eq!(
        cancel(&mut env, ALICE, v),
        Err(code(PrizeError::CancelLimit))
    );

    pay(&mut env, &award, &w.pubkey(), v).unwrap();
    let b = binding(&env, ALICE);
    assert_eq!((b.paid_version, b.cancel_count), (v, 0));
    assert_eq!(
        cancel(&mut env, ALICE, v),
        Err(code(PrizeError::InvalidBinding))
    );
    let next = bind(&mut env, ALICE, &w);
    env.h.warp(REBIND_DELAY);
    cancel(&mut env, ALICE, next).unwrap();
    assert_eq!(binding(&env, ALICE).cancel_count, 1);
}

#[test]
fn void_binding_only_registrar_while_frozen() {
    let mut env = base();
    env.h.set_time(env.window_end);
    let award = commit_award(&mut env, ALICE, 100 * E6);
    let prize = env.prize;
    let registrar = env.registrar.insecure_clone();
    let w = wallet();
    let first = bind(&mut env, ALICE, &w);
    let second = bind(&mut env, ALICE, &evil());
    assert_eq!(
        void_on(&mut env, &prize, &registrar, ALICE).map(|_| ()),
        Err(code(PrizeError::NotFrozen))
    );
    set_frozen(&mut env, true).unwrap();
    let stranger = env.h.funded();
    assert_eq!(
        void_on(&mut env, &prize, &stranger, ALICE).map(|_| ()),
        Err(code(PrizeError::Unauthorized))
    );
    assert_eq!(
        void_on(&mut env, &prize, &registrar, ALICE + 1).map(|_| ()),
        Err(ACCOUNT_NOT_INITIALIZED)
    );
    let logs = void_on(&mut env, &prize, &registrar, ALICE).unwrap();
    let e = &events::<BindingVoided>(&logs)[0];
    assert_eq!((e.prize, e.actor_id, e.version), (prize, ALICE, second));
    let b: Binding = binding(&env, ALICE);
    assert!(b.latest.cancelled);
    assert_eq!(b.latest.activates_at, env.h.now());
    assert_eq!(b.prior, BindingSlot::default());
    assert_eq!(payable_now(&env, ALICE), None);
    assert_eq!(
        void_on(&mut env, &prize, &registrar, ALICE).map(|_| ()),
        Err(code(PrizeError::InvalidInput))
    );
    let _ = first;
    set_frozen(&mut env, false).unwrap();
    env.h.warp(BINDING_DELAY);
    assert_eq!(
        pay(&mut env, &award, &w.pubkey(), first),
        Err(code(PrizeError::InvalidBinding))
    );
    let third = bind(&mut env, ALICE, &w);
    assert_eq!(
        binding(&env, ALICE).latest.activates_at,
        env.h.now() + REBIND_DELAY
    );
    assert_eq!(payable_now(&env, ALICE), None);
    env.h.warp(REBIND_DELAY);
    pay(&mut env, &award, &w.pubkey(), third).unwrap();
    assert_eq!(wallet_balance(&env, &w.pubkey()), 98 * E6);
}

#[test]
fn replacement_cancels_count_while_prior_live_and_reset_on_payment() {
    let mut env = base();
    env.h.set_time(env.window_end);
    let award = commit_award(&mut env, ALICE, 100 * E6);
    let w = wallet();
    let first = bind(&mut env, ALICE, &w);
    for n in 1..=MAX_CANCELS_BETWEEN_PAYMENTS {
        let replacement = bind(&mut env, ALICE, &evil());
        cancel(&mut env, ALICE, replacement).unwrap();
        let b = binding(&env, ALICE);
        assert_eq!((b.prior.version, b.cancel_count), (first, n));
    }
    let fourth = bind(&mut env, ALICE, &evil());
    assert_eq!(
        cancel(&mut env, ALICE, fourth),
        Err(code(PrizeError::CancelLimit))
    );
    assert!(!binding(&env, ALICE).latest.cancelled);
    env.h.warp(BINDING_DELAY);
    assert_eq!(payable_now(&env, ALICE), Some((w.pubkey(), first)));
    pay(&mut env, &award, &w.pubkey(), first).unwrap();
    assert_eq!(binding(&env, ALICE).cancel_count, 0);
    cancel(&mut env, ALICE, fourth).unwrap();
    assert_eq!(binding(&env, ALICE).cancel_count, 1);
    let fifth = bind(&mut env, ALICE, &evil());
    let bound_at = env.h.now();
    env.h.set_time(bound_at + REBIND_DELAY - 1);
    assert_eq!(payable_now(&env, ALICE), Some((w.pubkey(), first)));
    env.h.set_time(bound_at + REBIND_DELAY);
    assert_eq!(payable_now(&env, ALICE), Some((evil().pubkey(), fifth)));
}
