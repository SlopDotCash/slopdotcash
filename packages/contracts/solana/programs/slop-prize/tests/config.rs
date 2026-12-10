mod common;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::system_program;
use anchor_spl::token_2022;
use common::*;
use slop_prize::events::*;
use slop_prize::state::{AllowedMint, Config};
use slop_prize::{accounts, instruction, PrizeError, MAX_BINDING_DELAY, ROTATION_DELAY};
use solana_keypair::Keypair;
use solana_signer::Signer;

const NETWORK: [u8; 32] = [7; 32];

struct Keys {
    registrar: Keypair,
    identity: Keypair,
    split: Keypair,
    fee: Pubkey,
}

fn keys() -> Keys {
    Keys {
        registrar: keypair(1),
        identity: keypair(2),
        split: keypair(3),
        fee: keypair(4).pubkey(),
    }
}

fn config_key(h: &Harness) -> Pubkey {
    h.pda(&[b"config"])
}

fn init_ix(
    h: &Harness,
    authority: &Pubkey,
    registrar: Pubkey,
    identity: Pubkey,
    split: Pubkey,
    fee: Pubkey,
    binding_delay: i64,
) -> Instruction {
    h.ix(
        accounts::InitializeConfig {
            authority: *authority,
            config: config_key(h),
            program: h.program_id,
            program_data: program_data_address(&h.program_id),
            system_program: system_program::ID,
        },
        instruction::InitializeConfig {
            registrar,
            identity_authority: identity,
            split_signer: split,
            fee_recipient: fee,
            network: NETWORK,
            binding_delay,
        },
    )
}

fn setup() -> (Harness, Keys) {
    let mut h = Harness::new();
    let k = keys();
    h.fund(&k.registrar.pubkey());
    let authority = h.upgrade_authority.pubkey();
    let ix = init_ix(
        &h,
        &authority,
        k.registrar.pubkey(),
        k.identity.pubkey(),
        k.split.pubkey(),
        k.fee,
        0,
    );
    let signer = h.upgrade_authority.insecure_clone();
    h.send(&[ix], &[&signer]).unwrap();
    (h, k)
}

fn config(h: &Harness) -> Config {
    h.account(&config_key(h))
}

fn registrar_ix(
    h: &Harness,
    signer: &Pubkey,
    data: impl anchor_lang::InstructionData,
) -> Instruction {
    h.ix(
        accounts::RegistrarOnly {
            registrar: *signer,
            config: config_key(h),
        },
        data,
    )
}

fn execute_ix(h: &Harness, data: impl anchor_lang::InstructionData) -> Instruction {
    h.ix(
        accounts::ExecuteRotation {
            config: config_key(h),
        },
        data,
    )
}

fn accept_ix(h: &Harness, next: &Pubkey) -> Instruction {
    h.ix(
        accounts::AcceptRegistrar {
            next: *next,
            config: config_key(h),
        },
        instruction::AcceptRegistrar {},
    )
}

fn set_mint_ix(h: &Harness, registrar: &Pubkey, mint: &Pubkey, allowed: bool) -> Instruction {
    h.ix(
        accounts::SetAllowedMint {
            registrar: *registrar,
            payer: h.payer.pubkey(),
            config: config_key(h),
            mint: *mint,
            allowed_mint: h.pda(&[b"mint", mint.as_ref()]),
            system_program: system_program::ID,
        },
        instruction::SetAllowedMint { allowed },
    )
}

#[derive(Clone, Copy)]
enum Family {
    Identity,
    Split,
}

impl Family {
    fn propose(self, h: &Harness, signer: &Pubkey, next: Pubkey) -> Instruction {
        match self {
            Family::Identity => {
                registrar_ix(h, signer, instruction::ProposeIdentityAuthority { next })
            }
            Family::Split => registrar_ix(h, signer, instruction::ProposeSplitSigner { next }),
        }
    }
    fn cancel(self, h: &Harness, signer: &Pubkey) -> Instruction {
        match self {
            Family::Identity => registrar_ix(h, signer, instruction::CancelIdentityAuthority {}),
            Family::Split => registrar_ix(h, signer, instruction::CancelSplitSigner {}),
        }
    }
    fn execute(self, h: &Harness) -> Instruction {
        match self {
            Family::Identity => execute_ix(h, instruction::ExecuteIdentityAuthority {}),
            Family::Split => execute_ix(h, instruction::ExecuteSplitSigner {}),
        }
    }
    fn current(self, c: &Config) -> Pubkey {
        match self {
            Family::Identity => c.identity_authority,
            Family::Split => c.split_signer,
        }
    }
    fn pending(self, c: &Config) -> (Pubkey, i64) {
        match self {
            Family::Identity => (c.pending_identity_authority, c.identity_authority_at),
            Family::Split => (c.pending_split_signer, c.split_signer_at),
        }
    }
}

#[test]
fn initialize_only_by_upgrade_authority() {
    let mut h = Harness::new();
    let k = keys();
    let stranger = h.funded();
    let ix = init_ix(
        &h,
        &stranger.pubkey(),
        k.registrar.pubkey(),
        k.identity.pubkey(),
        k.split.pubkey(),
        k.fee,
        0,
    );
    assert_eq!(
        h.send(&[ix], &[&stranger]),
        Err(code(PrizeError::NotUpgradeAuthority))
    );
    assert!(!h.exists(&config_key(&h)));

    let authority = h.upgrade_authority.insecure_clone();
    let ix = init_ix(
        &h,
        &authority.pubkey(),
        k.registrar.pubkey(),
        k.identity.pubkey(),
        k.split.pubkey(),
        k.fee,
        DAY,
    );
    let logs = h.send_logs(&[ix], &[&authority]).unwrap();
    let c = config(&h);
    assert_eq!(c.registrar, k.registrar.pubkey());
    assert_eq!(c.identity_authority, k.identity.pubkey());
    assert_eq!(c.split_signer, k.split.pubkey());
    assert_eq!(c.fee_recipient, k.fee);
    assert_eq!(c.network, NETWORK);
    assert_eq!(c.binding_delay, DAY);
    assert!(!c.frozen);
    assert_eq!(c.pending_registrar, Pubkey::default());
    assert_eq!(c.pending_identity_authority, Pubkey::default());
    assert_eq!(c.pending_split_signer, Pubkey::default());
    let emitted = events::<ConfigInitialized>(&logs);
    assert_eq!(emitted.len(), 1);
    assert_eq!(emitted[0].registrar, k.registrar.pubkey());
    assert_eq!(emitted[0].binding_delay, DAY);
}

#[test]
fn initialize_once() {
    let (mut h, k) = setup();
    let authority = h.upgrade_authority.insecure_clone();
    let other = keypair(9).pubkey();
    let ix = init_ix(
        &h,
        &authority.pubkey(),
        other,
        k.identity.pubkey(),
        k.split.pubkey(),
        k.fee,
        0,
    );
    assert_eq!(h.send(&[ix], &[&authority]), Err(ACCOUNT_IN_USE));
    assert_eq!(config(&h).registrar, k.registrar.pubkey());
}

#[test]
fn initialize_refuses_duplicate_or_default_keys() {
    let mut h = Harness::new();
    let authority = h.upgrade_authority.insecure_clone();
    let good = [
        keypair(1).pubkey(),
        keypair(2).pubkey(),
        keypair(3).pubkey(),
        keypair(4).pubkey(),
    ];
    let mut cases: Vec<[Pubkey; 4]> = Vec::new();
    for i in 0..4 {
        let mut set = good;
        set[i] = Pubkey::default();
        cases.push(set);
    }
    for i in 0..4 {
        for j in (i + 1)..4 {
            let mut set = good;
            set[j] = set[i];
            cases.push(set);
        }
    }
    assert_eq!(cases.len(), 10);
    for set in cases {
        let ix = init_ix(&h, &authority.pubkey(), set[0], set[1], set[2], set[3], 0);
        assert_eq!(
            h.send(&[ix], &[&authority]),
            Err(code(PrizeError::InvalidKey)),
            "{set:?}"
        );
    }
    let ix = init_ix(
        &h,
        &authority.pubkey(),
        good[0],
        good[1],
        good[2],
        good[3],
        0,
    );
    h.send(&[ix], &[&authority]).unwrap();
}

#[test]
fn initialize_refuses_binding_delay_above_14_days() {
    let mut h = Harness::new();
    let authority = h.upgrade_authority.insecure_clone();
    let k = keys();
    assert_eq!(MAX_BINDING_DELAY, 14 * DAY);
    for delay in [14 * DAY + 1, -1, i64::MAX, i64::MIN] {
        let ix = init_ix(
            &h,
            &authority.pubkey(),
            k.registrar.pubkey(),
            k.identity.pubkey(),
            k.split.pubkey(),
            k.fee,
            delay,
        );
        assert_eq!(
            h.send(&[ix], &[&authority]),
            Err(code(PrizeError::InvalidDelay)),
            "{delay}"
        );
    }
    let ix = init_ix(
        &h,
        &authority.pubkey(),
        k.registrar.pubkey(),
        k.identity.pubkey(),
        k.split.pubkey(),
        k.fee,
        14 * DAY,
    );
    h.send(&[ix], &[&authority]).unwrap();
    assert_eq!(config(&h).binding_delay, 14 * DAY);
}

#[test]
fn only_registrar_sets_mint_freezes_or_proposes() {
    let (mut h, k) = setup();
    let mint = h.create_mint(6);
    let stranger = h.funded();
    let s = stranger.pubkey();
    let next = keypair(20).pubkey();
    let unauthorized = Err(code(PrizeError::Unauthorized));
    let refused = [
        set_mint_ix(&h, &s, &mint, true),
        registrar_ix(&h, &s, instruction::Freeze {}),
        registrar_ix(&h, &s, instruction::ProposeRegistrar { next }),
        registrar_ix(&h, &s, instruction::ProposeIdentityAuthority { next }),
        registrar_ix(&h, &s, instruction::ProposeSplitSigner { next }),
    ];
    for ix in refused {
        assert_eq!(h.send(&[ix], &[&stranger]), unauthorized);
    }
    for signer in [&k.identity, &k.split] {
        h.fund(&signer.pubkey());
        let ix = registrar_ix(&h, &signer.pubkey(), instruction::Freeze {});
        assert_eq!(h.send(&[ix], &[signer]), unauthorized);
    }
    assert!(!h.exists(&h.pda(&[b"mint", mint.as_ref()])));
    assert!(!config(&h).frozen);

    let logs = h
        .send_logs(
            &[set_mint_ix(&h, &k.registrar.pubkey(), &mint, true)],
            &[&k.registrar],
        )
        .unwrap();
    let allowed: AllowedMint = h.account(&h.pda(&[b"mint", mint.as_ref()]));
    assert!(allowed.allowed);
    assert_eq!(allowed.mint, mint);
    let emitted = events::<MintAllowed>(&logs);
    assert_eq!(
        (emitted.len(), emitted[0].mint, emitted[0].allowed),
        (1, mint, true)
    );

    h.send(
        &[set_mint_ix(&h, &k.registrar.pubkey(), &mint, false)],
        &[&k.registrar],
    )
    .unwrap();
    let allowed: AllowedMint = h.account(&h.pda(&[b"mint", mint.as_ref()]));
    assert!(!allowed.allowed);

    h.send(
        &[registrar_ix(
            &h,
            &k.registrar.pubkey(),
            instruction::ProposeRegistrar { next },
        )],
        &[&k.registrar],
    )
    .unwrap();
    for ix in [
        registrar_ix(&h, &s, instruction::CancelRegistrar {}),
        registrar_ix(&h, &s, instruction::Unfreeze {}),
    ] {
        assert_eq!(h.send(&[ix], &[&stranger]), unauthorized);
    }
}

#[test]
fn set_allowed_mint_refuses_unadmitted_mints() {
    let (mut h, k) = setup();
    let fake = keypair(30).pubkey();
    h.put(fake, system_program::ID, vec![0u8; 82]);
    let ix = set_mint_ix(&h, &k.registrar.pubkey(), &fake, true);
    assert_eq!(h.send(&[ix], &[&k.registrar]), Err(3007));

    let classic = h.create_mint(6);
    let mut state = h.mint_state(&classic);
    state.mint_authority =
        anchor_lang::solana_program::program_option::COption::Some(keypair(31).pubkey());
    let mut data = vec![0u8; 82];
    anchor_lang::solana_program::program_pack::Pack::pack(state, &mut data).unwrap();
    let token_2022_mint = keypair(32).pubkey();
    h.put(token_2022_mint, token_2022::ID, data);
    let ix = set_mint_ix(&h, &k.registrar.pubkey(), &token_2022_mint, true);
    assert_eq!(
        h.send(&[ix], &[&k.registrar]),
        Err(code(PrizeError::UnsupportedTokenExtension))
    );
}

fn rotation_executes_only_after_7_days_by_anyone(family: Family) {
    let (mut h, k) = setup();
    let r = k.registrar.pubkey();
    assert_eq!(
        h.send(&[family.execute(&h)], &[]),
        Err(code(PrizeError::NoRotationPending))
    );
    let next = keypair(21).pubkey();
    let proposed_at = h.now();
    let logs = h
        .send_logs(&[family.propose(&h, &r, next)], &[&k.registrar])
        .unwrap();
    assert_eq!(
        family.pending(&config(&h)),
        (next, proposed_at + ROTATION_DELAY)
    );
    match family {
        Family::Identity => {
            let e = events::<IdentityAuthorityRotationProposed>(&logs);
            assert_eq!(
                (e[0].current, e[0].proposed, e[0].effective_at),
                (k.identity.pubkey(), next, proposed_at + ROTATION_DELAY)
            );
        }
        Family::Split => {
            let e = events::<SplitSignerRotationProposed>(&logs);
            assert_eq!(
                (e[0].current, e[0].proposed, e[0].effective_at),
                (k.split.pubkey(), next, proposed_at + ROTATION_DELAY)
            );
        }
    }
    h.warp(ROTATION_DELAY - 1);
    assert_eq!(
        h.send(&[family.execute(&h)], &[]),
        Err(code(PrizeError::RotationNotReady))
    );
    h.warp(1);
    let logs = h.send_logs(&[family.execute(&h)], &[]).unwrap();
    let c = config(&h);
    assert_eq!(family.current(&c), next);
    assert_eq!(family.pending(&c), (Pubkey::default(), 0));
    match family {
        Family::Identity => {
            let e = events::<IdentityAuthorityRotated>(&logs);
            assert_eq!((e[0].previous, e[0].next), (k.identity.pubkey(), next));
        }
        Family::Split => {
            let e = events::<SplitSignerRotated>(&logs);
            assert_eq!((e[0].previous, e[0].next), (k.split.pubkey(), next));
        }
    }
    assert_eq!(
        h.send(&[family.execute(&h)], &[]),
        Err(code(PrizeError::NoRotationPending))
    );
}

fn rotation_refused_while_pending(family: Family) {
    let (mut h, k) = setup();
    let r = k.registrar.pubkey();
    h.send(
        &[family.propose(&h, &r, keypair(21).pubkey())],
        &[&k.registrar],
    )
    .unwrap();
    let ix = family.propose(&h, &r, keypair(22).pubkey());
    assert_eq!(
        h.send(&[ix], &[&k.registrar]),
        Err(code(PrizeError::RotationPending))
    );
    assert_eq!(family.pending(&config(&h)).0, keypair(21).pubkey());
}

fn rotation_to_existing_key_refused(family: Family) {
    let (mut h, k) = setup();
    let r = k.registrar.pubkey();
    let other = match family {
        Family::Identity => Family::Split,
        Family::Split => Family::Identity,
    };
    let pending_other = keypair(23).pubkey();
    let pending_registrar = keypair(24).pubkey();
    h.send(&[other.propose(&h, &r, pending_other)], &[&k.registrar])
        .unwrap();
    h.send(
        &[registrar_ix(
            &h,
            &r,
            instruction::ProposeRegistrar {
                next: pending_registrar,
            },
        )],
        &[&k.registrar],
    )
    .unwrap();
    for next in [
        Pubkey::default(),
        k.registrar.pubkey(),
        k.identity.pubkey(),
        k.split.pubkey(),
        k.fee,
        pending_other,
        pending_registrar,
    ] {
        let ix = family.propose(&h, &r, next);
        assert_eq!(
            h.send(&[ix], &[&k.registrar]),
            Err(code(PrizeError::InvalidKey)),
            "{next}"
        );
    }
    assert_eq!(family.pending(&config(&h)).0, Pubkey::default());
}

fn cancel_clears(family: Family) {
    let (mut h, k) = setup();
    let r = k.registrar.pubkey();
    assert_eq!(
        h.send(&[family.cancel(&h, &r)], &[&k.registrar]),
        Err(code(PrizeError::NoRotationPending))
    );
    let next = keypair(21).pubkey();
    h.send(&[family.propose(&h, &r, next)], &[&k.registrar])
        .unwrap();
    let logs = h
        .send_logs(&[family.cancel(&h, &r)], &[&k.registrar])
        .unwrap();
    assert_eq!(family.pending(&config(&h)), (Pubkey::default(), 0));
    match family {
        Family::Identity => assert_eq!(
            events::<IdentityAuthorityRotationCancelled>(&logs)[0].proposed,
            next
        ),
        Family::Split => assert_eq!(
            events::<SplitSignerRotationCancelled>(&logs)[0].proposed,
            next
        ),
    }
    h.warp(ROTATION_DELAY);
    assert_eq!(
        h.send(&[family.execute(&h)], &[]),
        Err(code(PrizeError::NoRotationPending))
    );
    assert_eq!(
        family.current(&config(&h)),
        match family {
            Family::Identity => k.identity.pubkey(),
            Family::Split => k.split.pubkey(),
        }
    );
    h.send(&[family.propose(&h, &r, next)], &[&k.registrar])
        .unwrap();
}

#[test]
fn identity_rotation_executes_only_after_7_days_by_anyone() {
    rotation_executes_only_after_7_days_by_anyone(Family::Identity);
}

#[test]
fn rotation_refused_while_one_pending() {
    rotation_refused_while_pending(Family::Identity);
}

#[test]
fn rotation_to_an_existing_key_refused() {
    rotation_to_existing_key_refused(Family::Identity);
}

#[test]
fn cancel_clears_pending() {
    cancel_clears(Family::Identity);
}

#[test]
fn split_signer_rotation_executes_only_after_7_days_by_anyone() {
    rotation_executes_only_after_7_days_by_anyone(Family::Split);
}

#[test]
fn split_signer_rotation_refused_while_one_pending() {
    rotation_refused_while_pending(Family::Split);
}

#[test]
fn split_signer_rotation_to_an_existing_key_refused() {
    rotation_to_existing_key_refused(Family::Split);
}

#[test]
fn split_signer_cancel_clears_pending() {
    cancel_clears(Family::Split);
}

#[test]
fn registrar_transfer_needs_new_registrar_signature_after_7_days() {
    let (mut h, k) = setup();
    let r = k.registrar.pubkey();
    let next = h.funded();
    let stranger = h.funded();
    assert_eq!(
        h.send(&[accept_ix(&h, &next.pubkey())], &[&next]),
        Err(code(PrizeError::Unauthorized))
    );
    assert_eq!(
        h.send(
            &[registrar_ix(&h, &r, instruction::CancelRegistrar {})],
            &[&k.registrar]
        ),
        Err(code(PrizeError::NoRotationPending))
    );
    for bad in [
        Pubkey::default(),
        r,
        k.identity.pubkey(),
        k.split.pubkey(),
        k.fee,
    ] {
        let ix = registrar_ix(&h, &r, instruction::ProposeRegistrar { next: bad });
        assert_eq!(
            h.send(&[ix], &[&k.registrar]),
            Err(code(PrizeError::InvalidKey)),
            "{bad}"
        );
    }

    let proposed_at = h.now();
    let logs = h
        .send_logs(
            &[registrar_ix(
                &h,
                &r,
                instruction::ProposeRegistrar {
                    next: next.pubkey(),
                },
            )],
            &[&k.registrar],
        )
        .unwrap();
    let e = events::<RegistrarTransferProposed>(&logs);
    assert_eq!(
        (e[0].current, e[0].proposed, e[0].effective_at),
        (r, next.pubkey(), proposed_at + ROTATION_DELAY)
    );
    let c = config(&h);
    assert_eq!(
        (c.pending_registrar, c.registrar_at),
        (next.pubkey(), proposed_at + ROTATION_DELAY)
    );
    let again = registrar_ix(
        &h,
        &r,
        instruction::ProposeRegistrar {
            next: stranger.pubkey(),
        },
    );
    assert_eq!(
        h.send(&[again], &[&k.registrar]),
        Err(code(PrizeError::RotationPending))
    );

    h.warp(ROTATION_DELAY - 1);
    assert_eq!(
        h.send(&[accept_ix(&h, &next.pubkey())], &[&next]),
        Err(code(PrizeError::RotationNotReady))
    );
    h.warp(1);
    assert_eq!(
        h.send(&[accept_ix(&h, &stranger.pubkey())], &[&stranger]),
        Err(code(PrizeError::Unauthorized))
    );
    assert_eq!(
        h.send(&[accept_ix(&h, &r)], &[&k.registrar]),
        Err(code(PrizeError::Unauthorized))
    );
    let logs = h
        .send_logs(&[accept_ix(&h, &next.pubkey())], &[&next])
        .unwrap();
    let e = events::<RegistrarTransferred>(&logs);
    assert_eq!((e[0].previous, e[0].next), (r, next.pubkey()));
    let c = config(&h);
    assert_eq!(
        (c.registrar, c.pending_registrar, c.registrar_at),
        (next.pubkey(), Pubkey::default(), 0)
    );

    assert_eq!(
        h.send(
            &[registrar_ix(&h, &r, instruction::Freeze {})],
            &[&k.registrar]
        ),
        Err(code(PrizeError::Unauthorized))
    );
    h.send(
        &[registrar_ix(&h, &next.pubkey(), instruction::Freeze {})],
        &[&next],
    )
    .unwrap();
}

#[test]
fn registrar_transfer_cancel_clears_pending() {
    let (mut h, k) = setup();
    let r = k.registrar.pubkey();
    let next = h.funded();
    h.send(
        &[registrar_ix(
            &h,
            &r,
            instruction::ProposeRegistrar {
                next: next.pubkey(),
            },
        )],
        &[&k.registrar],
    )
    .unwrap();
    let logs = h
        .send_logs(
            &[registrar_ix(&h, &r, instruction::CancelRegistrar {})],
            &[&k.registrar],
        )
        .unwrap();
    assert_eq!(
        events::<RegistrarTransferCancelled>(&logs)[0].proposed,
        next.pubkey()
    );
    let c = config(&h);
    assert_eq!(
        (c.pending_registrar, c.registrar_at),
        (Pubkey::default(), 0)
    );
    h.warp(ROTATION_DELAY);
    assert_eq!(
        h.send(&[accept_ix(&h, &next.pubkey())], &[&next]),
        Err(code(PrizeError::Unauthorized))
    );
    assert_eq!(config(&h).registrar, r);
}

#[test]
fn freeze_and_unfreeze_emit_and_toggle() {
    let (mut h, k) = setup();
    let r = k.registrar.pubkey();
    assert_eq!(
        h.send(
            &[registrar_ix(&h, &r, instruction::Unfreeze {})],
            &[&k.registrar]
        ),
        Err(code(PrizeError::NotFrozen))
    );
    let logs = h
        .send_logs(
            &[registrar_ix(&h, &r, instruction::Freeze {})],
            &[&k.registrar],
        )
        .unwrap();
    assert_eq!(events::<ProgramFrozen>(&logs).len(), 1);
    assert!(config(&h).frozen);
    assert_eq!(
        h.send(
            &[registrar_ix(&h, &r, instruction::Freeze {})],
            &[&k.registrar]
        ),
        Err(code(PrizeError::Frozen))
    );
    let logs = h
        .send_logs(
            &[registrar_ix(&h, &r, instruction::Unfreeze {})],
            &[&k.registrar],
        )
        .unwrap();
    assert_eq!(events::<ProgramUnfrozen>(&logs).len(), 1);
    assert!(!config(&h).frozen);
}

#[test]
fn unfreeze_refused_while_a_key_rotation_is_pending() {
    let (mut h, k) = setup();
    let r = k.registrar.pubkey();
    h.send(
        &[registrar_ix(&h, &r, instruction::Freeze {})],
        &[&k.registrar],
    )
    .unwrap();
    for family in [Family::Identity, Family::Split] {
        h.send(
            &[family.propose(&h, &r, keypair(25).pubkey())],
            &[&k.registrar],
        )
        .unwrap();
        assert_eq!(
            h.send(
                &[registrar_ix(&h, &r, instruction::Unfreeze {})],
                &[&k.registrar]
            ),
            Err(code(PrizeError::RotationPending))
        );
        h.send(&[family.cancel(&h, &r)], &[&k.registrar]).unwrap();
    }
    h.send(
        &[registrar_ix(
            &h,
            &r,
            instruction::ProposeRegistrar {
                next: keypair(26).pubkey(),
            },
        )],
        &[&k.registrar],
    )
    .unwrap();
    h.send(
        &[registrar_ix(&h, &r, instruction::Unfreeze {})],
        &[&k.registrar],
    )
    .unwrap();
}

fn init_with(h: &Harness, program_data: Pubkey, network: [u8; 32]) -> Instruction {
    let k = keys();
    h.ix(
        accounts::InitializeConfig {
            authority: h.upgrade_authority.pubkey(),
            config: config_key(h),
            program: h.program_id,
            program_data,
            system_program: system_program::ID,
        },
        instruction::InitializeConfig {
            registrar: k.registrar.pubkey(),
            identity_authority: k.identity.pubkey(),
            split_signer: k.split.pubkey(),
            fee_recipient: k.fee,
            network,
            binding_delay: 0,
        },
    )
}

#[test]
fn initialize_refuses_all_zero_network() {
    let mut h = Harness::new();
    let authority = h.upgrade_authority.insecure_clone();
    let ix = init_with(&h, program_data_address(&h.program_id), [0; 32]);
    assert_eq!(
        h.send(&[ix], &[&authority]),
        Err(code(PrizeError::InvalidInput))
    );
    let mut network = [0; 32];
    network[31] = 1;
    let ix = init_with(&h, program_data_address(&h.program_id), network);
    h.send(&[ix], &[&authority]).unwrap();
    assert_eq!(config(&h).network, network);
}

#[test]
fn initialize_refuses_mismatched_program_data() {
    let mut h = Harness::new();
    let authority = h.upgrade_authority.insecure_clone();
    let mut data = Vec::new();
    data.extend_from_slice(&3u32.to_le_bytes());
    data.extend_from_slice(&0u64.to_le_bytes());
    data.push(1);
    data.extend_from_slice(authority.pubkey().as_ref());
    let decoy = keypair(50).pubkey();
    h.put(
        decoy,
        anchor_lang::solana_program::bpf_loader_upgradeable::id(),
        data,
    );
    let ix = init_with(&h, decoy, NETWORK);
    assert_eq!(
        h.send(&[ix], &[&authority]),
        Err(code(PrizeError::NotUpgradeAuthority))
    );
    assert!(!h.exists(&config_key(&h)));
}

#[test]
fn disallowing_a_mint_skips_the_mint_policy() {
    let (mut h, k) = setup();
    let classic = h.create_mint(6);
    let mut state = h.mint_state(&classic);
    state.mint_authority =
        anchor_lang::solana_program::program_option::COption::Some(keypair(31).pubkey());
    let mut data = vec![0u8; 82];
    anchor_lang::solana_program::program_pack::Pack::pack(state, &mut data).unwrap();
    let token_2022_mint = keypair(32).pubkey();
    h.put(token_2022_mint, token_2022::ID, data);
    let ix = set_mint_ix(&h, &k.registrar.pubkey(), &token_2022_mint, false);
    h.send(&[ix], &[&k.registrar]).unwrap();
    let a: AllowedMint = h.account(&h.pda(&[b"mint", token_2022_mint.as_ref()]));
    assert_eq!((a.mint, a.allowed), (token_2022_mint, false));
    let ix = set_mint_ix(&h, &k.registrar.pubkey(), &token_2022_mint, true);
    assert_eq!(
        h.send(&[ix], &[&k.registrar]),
        Err(code(PrizeError::UnsupportedTokenExtension))
    );
}

#[test]
fn registrar_may_pay_its_own_allowed_mint_rent() {
    let (mut h, k) = setup();
    let mint = h.create_mint(6);
    let registrar = k.registrar.pubkey();
    let ix = h.ix(
        accounts::SetAllowedMint {
            registrar,
            payer: registrar,
            config: config_key(&h),
            mint,
            allowed_mint: h.pda(&[b"mint", mint.as_ref()]),
            system_program: system_program::ID,
        },
        instruction::SetAllowedMint { allowed: true },
    );
    h.send(&[ix], &[&k.registrar]).unwrap();
    let allowed: AllowedMint = h.account(&h.pda(&[b"mint", mint.as_ref()]));
    assert!(allowed.allowed);
}

#[test]
fn set_allowed_mint_requires_6_decimals() {
    let (mut h, k) = setup();
    for decimals in [9, 8] {
        let mint = h.create_mint(decimals);
        let ix = set_mint_ix(&h, &k.registrar.pubkey(), &mint, true);
        assert_eq!(
            h.send(&[ix], &[&k.registrar]),
            Err(code(PrizeError::WrongDecimals))
        );
        assert!(!h.exists(&h.pda(&[b"mint", mint.as_ref()])));
        let ix = set_mint_ix(&h, &k.registrar.pubkey(), &mint, false);
        h.send(&[ix], &[&k.registrar]).unwrap();
    }
    let mint = h.create_mint(6);
    let ix = set_mint_ix(&h, &k.registrar.pubkey(), &mint, true);
    h.send(&[ix], &[&k.registrar]).unwrap();
    let a: AllowedMint = h.account(&h.pda(&[b"mint", mint.as_ref()]));
    assert_eq!((a.mint, a.allowed), (mint, true));
}
