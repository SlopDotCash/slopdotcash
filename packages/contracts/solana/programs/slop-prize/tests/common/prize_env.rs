use super::*;
use anchor_lang::system_program;
use anchor_spl::associated_token::{self, get_associated_token_address};
use slop_prize::state::{Award, AwardRule, Binding, Prize};
use slop_prize::{accounts, instruction, MIN_PAYOUT_PERIOD};

/// The Config network domain every prize test uses.
pub const NETWORK: [u8; 32] = [7; 32];
/// Secret seed of the identity authority (keypair(2)).
pub const IDENTITY: [u8; 32] = [2; 32];
/// Secret seed of the split signer (keypair(3)).
pub const SPLIT_SIGNER: [u8; 32] = [3; 32];
/// Anchor's "account not initialized".
pub const ACCOUNT_NOT_INITIALIZED: u32 =
    anchor_lang::error::ErrorCode::AccountNotInitialized as u32;
/// Anchor's "seeds constraint violated".
pub const CONSTRAINT_SEEDS: u32 = anchor_lang::error::ErrorCode::ConstraintSeeds as u32;
/// Anchor's "account not signer".
pub const ACCOUNT_NOT_SIGNER: u32 = anchor_lang::error::ErrorCode::AccountNotSigner as u32;
/// Anchor's "account is not the associated token account".
pub const NOT_ASSOCIATED: u32 =
    anchor_lang::error::ErrorCode::AccountNotAssociatedTokenAccount as u32;
/// Anchor's "token owner constraint violated".
pub const CONSTRAINT_TOKEN_OWNER: u32 = anchor_lang::error::ErrorCode::ConstraintTokenOwner as u32;
/// One hour in seconds.
pub const HOUR: i64 = 3_600;

/// A chain with the Config, one allowed 6-decimal mint, one funded owner and one prize.
pub struct Env {
    pub h: Harness,
    pub registrar: Keypair,
    pub identity: Keypair,
    pub owner: Keypair,
    pub mint: Pubkey,
    pub prize: Pubkey,
    pub window_end: i64,
    pub payout_deadline: i64,
    pub binding_delay: i64,
    pub next_source: u64,
}

pub fn config_key(h: &Harness) -> Pubkey {
    h.pda(&[b"config"])
}

pub fn vault_key(h: &Harness, prize: &Pubkey) -> Pubkey {
    h.pda(&[b"vault", prize.as_ref()])
}

pub fn staging_key(h: &Harness, prize: &Pubkey, stager: &Pubkey) -> Pubkey {
    h.pda(&[b"staging", prize.as_ref(), stager.as_ref()])
}

pub fn split_key(h: &Harness, prize: &Pubkey) -> Pubkey {
    h.pda(&[b"split", prize.as_ref()])
}

pub fn batch_key(h: &Harness, prize: &Pubkey, batch: u32) -> Pubkey {
    h.pda(&[b"batch", prize.as_ref(), &batch.to_le_bytes()])
}

pub fn award_key(h: &Harness, prize: &Pubkey, source: &[u8; 32]) -> Pubkey {
    h.pda(&[b"award", prize.as_ref(), source])
}

pub fn binding_key(h: &Harness, prize: &Pubkey, actor_id: u64) -> Pubkey {
    h.pda(&[b"binding", prize.as_ref(), &actor_id.to_le_bytes()])
}

/// A source digest that grows with `n`.
pub fn source(n: u64) -> [u8; 32] {
    let mut s = [0u8; 32];
    s[24..].copy_from_slice(&n.to_be_bytes());
    s
}

/// The Config with `binding_delay`, the mint and a prize of `rule` whose window ends 10 days
/// from the start, with the shortest payout period.
pub fn setup(binding_delay: i64, rule: AwardRule) -> Env {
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
            binding_delay,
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
        identity: keypair(2),
        owner,
        mint,
        prize: Pubkey::default(),
        window_end,
        payout_deadline: window_end + MIN_PAYOUT_PERIOD,
        binding_delay,
        next_source: 1,
    };
    env.prize = create_prize(&mut env, [9; 32], rule);
    env
}

/// Creates another prize of the env's owner with the same window and payout deadline.
pub fn create_prize(env: &mut Env, id: [u8; 32], rule: AwardRule) -> Pubkey {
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

/// A fresh funder deposits `amount` into `prize`.
pub fn deposit_to(env: &mut Env, prize: &Pubkey, amount: u64) -> Result<(), u32> {
    let funder = env.h.funded();
    let src = env
        .h
        .create_token_account(&env.mint, &funder.pubkey(), amount);
    let ix = env.h.ix(
        accounts::Deposit {
            depositor: funder.pubkey(),
            prize: *prize,
            mint: env.mint,
            source: src,
            vault: vault_key(&env.h, prize),
            token_program: spl_token::id(),
        },
        instruction::Deposit { amount },
    );
    env.h.send(&[ix], &[&funder])
}

/// Entries with fresh, increasing sources, one per `(actor_id, gross)`.
pub fn fresh_entries(env: &mut Env, list: &[(u64, u64)]) -> Vec<Entry> {
    list.iter()
        .map(|(actor_id, gross)| {
            let n = env.next_source;
            env.next_source += 1;
            Entry {
                actor_id: *actor_id,
                gross: *gross,
                source_digest: source(n),
            }
        })
        .collect()
}

/// Opens `stager`'s staging account for `prize`, closing any earlier one first, and stages
/// `list` into it.
pub fn stage_on(env: &mut Env, prize: &Pubkey, stager: &Keypair, list: &[Entry]) {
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

/// The message the split signer signs for a split round or a picks batch.
pub fn signed_message(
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

/// The owner stages `list` and commits it as picks batch `batch` of `prize` with the split
/// signer's attestation. Returns every entry's proof.
pub fn commit_picks(
    env: &mut Env,
    prize: &Pubkey,
    batch: u32,
    list: &[Entry],
) -> Result<Vec<Vec<[u8; 32]>>, u32> {
    let owner = env.owner.insecure_clone();
    stage_on(env, prize, &owner, list);
    let (root, proofs) = tree::build(list);
    let total = list.iter().map(|e| e.gross).sum();
    let m = signed_message(
        b"slop-prize-picks-v1",
        prize,
        &root,
        total,
        list.len() as u32,
        batch,
    );
    let ix = env.h.ix(
        accounts::CommitPicks {
            owner: owner.pubkey(),
            config: config_key(&env.h),
            prize: *prize,
            staging: staging_key(&env.h, prize, &owner.pubkey()),
            picks_batch: batch_key(&env.h, prize, batch),
            instructions: anchor_lang::solana_program::sysvar::instructions::ID,
            system_program: system_program::ID,
        },
        instruction::CommitPicks { batch },
    );
    env.h
        .send(&[ed25519_ix(SPLIT_SIGNER, &m), ix], &[&owner])
        .map(|_| proofs)
}

/// Anyone commits `entry` at `index` of picks batch `batch` of `prize`.
pub fn commit_pick_award(
    env: &mut Env,
    prize: &Pubkey,
    batch: u32,
    entry: &Entry,
    index: u32,
    proof: &[[u8; 32]],
) -> Result<(), u32> {
    let ix = env.h.ix(
        accounts::CommitPickAward {
            payer: env.h.payer.pubkey(),
            config: config_key(&env.h),
            prize: *prize,
            picks_batch: batch_key(&env.h, prize, batch),
            award: award_key(&env.h, prize, &entry.source_digest),
            system_program: system_program::ID,
        },
        instruction::CommitPickAward {
            batch,
            entry: *entry,
            index,
            proof: proof.to_vec(),
        },
    );
    env.h.send(&[ix], &[])
}

/// Commits `list` as the next picks batch of the env's picks prize at the current time and
/// commits every entry as an award. Returns the award accounts in order.
pub fn award_picks(env: &mut Env, list: &[(u64, u64)]) -> Vec<Pubkey> {
    let prize = env.prize;
    let batch = env.h.account::<Prize>(&prize).picks_batches + 1;
    let entries = fresh_entries(env, list);
    let proofs = commit_picks(env, &prize, batch, &entries).unwrap();
    entries
        .iter()
        .enumerate()
        .map(|(i, e)| {
            commit_pick_award(env, &prize, batch, e, i as u32, &proofs[i]).unwrap();
            award_key(&env.h, &prize, &e.source_digest)
        })
        .collect()
}

/// The `bind_wallet` instruction for `destination`.
pub fn bind_ix(
    env: &Env,
    prize: &Pubkey,
    signer: &Pubkey,
    destination: &Pubkey,
    actor_id: u64,
    expected_version: u64,
    claim_digest: [u8; 32],
    expires_at: i64,
) -> Instruction {
    env.h.ix(
        accounts::BindWallet {
            identity_authority: *signer,
            destination: *destination,
            config: config_key(&env.h),
            prize: *prize,
            binding: binding_key(&env.h, prize, actor_id),
            system_program: system_program::ID,
        },
        instruction::BindWallet {
            actor_id,
            expected_version,
            claim_digest,
            expires_at,
        },
    )
}

/// The actor's latest binding version in `prize`, 0 when none.
pub fn latest_version(env: &Env, prize: &Pubkey, actor_id: u64) -> u64 {
    let key = binding_key(&env.h, prize, actor_id);
    if env.h.exists(&key) {
        env.h.account::<Binding>(&key).latest.version
    } else {
        0
    }
}

/// The identity authority binds `wallet` for the actor at its current version. Returns the new
/// version.
pub fn bind_on(env: &mut Env, prize: &Pubkey, actor_id: u64, wallet: &Keypair) -> Result<u64, u32> {
    let current = latest_version(env, prize, actor_id);
    let identity = env.identity.insecure_clone();
    let ix = bind_ix(
        env,
        prize,
        &identity.pubkey(),
        &wallet.pubkey(),
        actor_id,
        current,
        [5; 32],
        env.h.now() + DAY,
    );
    env.h.send(&[ix], &[&identity, wallet]).map(|_| current + 1)
}

/// `bind_on` for the env's prize.
pub fn bind(env: &mut Env, actor_id: u64, wallet: &Keypair) -> u64 {
    let prize = env.prize;
    bind_on(env, &prize, actor_id, wallet).unwrap()
}

/// The actor's Binding account in the env's prize.
pub fn binding(env: &Env, actor_id: u64) -> Binding {
    env.h.account(&binding_key(&env.h, &env.prize, actor_id))
}

/// `signer` cancels the actor's binding at `version`, with an optional award account.
pub fn cancel_on(
    env: &mut Env,
    prize: &Pubkey,
    signer: &Keypair,
    actor_id: u64,
    version: u64,
    award: Option<Pubkey>,
) -> Result<Vec<String>, u32> {
    let ix = env.h.ix(
        accounts::CancelBinding {
            owner: signer.pubkey(),
            config: config_key(&env.h),
            prize: *prize,
            binding: binding_key(&env.h, prize, actor_id),
            award,
        },
        instruction::CancelBinding {
            actor_id,
            expected_version: version,
        },
    );
    env.h.send_logs(&[ix], &[signer])
}

/// The owner cancels the actor's binding in the env's prize.
pub fn cancel(env: &mut Env, actor_id: u64, version: u64) -> Result<(), u32> {
    let (prize, owner) = (env.prize, env.owner.insecure_clone());
    cancel_on(env, &prize, &owner, actor_id, version, None).map(|_| ())
}

/// `signer` voids the actor's binding in `prize`.
pub fn void_on(
    env: &mut Env,
    prize: &Pubkey,
    signer: &Keypair,
    actor_id: u64,
) -> Result<Vec<String>, u32> {
    let ix = env.h.ix(
        accounts::VoidBinding {
            registrar: signer.pubkey(),
            config: config_key(&env.h),
            binding: binding_key(&env.h, prize, actor_id),
        },
        instruction::VoidBinding { actor_id },
    );
    env.h.send_logs(&[ix], &[signer])
}

/// The `pay` instruction for `award`, paying `wallet` through `token_account`.
pub fn pay_ix(
    env: &Env,
    prize: &Pubkey,
    award: &Pubkey,
    wallet: &Pubkey,
    token_account: &Pubkey,
    expected_version: u64,
) -> Instruction {
    let a: Award = env.h.account(award);
    env.h.ix(
        accounts::Pay {
            payer: env.h.payer.pubkey(),
            config: config_key(&env.h),
            prize: *prize,
            award: *award,
            binding: binding_key(&env.h, prize, a.actor_id),
            mint: env.mint,
            vault: vault_key(&env.h, prize),
            destination: *wallet,
            destination_token: *token_account,
            token_program: spl_token::id(),
            associated_token_program: associated_token::ID,
            system_program: system_program::ID,
        },
        instruction::Pay { expected_version },
    )
}

/// Pays `award` of `prize` to `wallet`'s associated token account at `expected_version`.
pub fn pay_to(
    env: &mut Env,
    prize: &Pubkey,
    award: &Pubkey,
    wallet: &Pubkey,
    expected_version: u64,
) -> Result<Vec<String>, u32> {
    let ata = get_associated_token_address(wallet, &env.mint);
    let ix = pay_ix(env, prize, award, wallet, &ata, expected_version);
    env.h.send_logs(&[ix], &[])
}

/// Pays an award of the env's prize to `wallet`.
pub fn pay(
    env: &mut Env,
    award: &Pubkey,
    wallet: &Pubkey,
    expected_version: u64,
) -> Result<(), u32> {
    let prize = env.prize;
    pay_to(env, &prize, award, wallet, expected_version).map(|_| ())
}

/// `signer` reclaims `award` of `prize`.
pub fn reclaim_on(
    env: &mut Env,
    prize: &Pubkey,
    signer: &Keypair,
    award: &Pubkey,
) -> Result<Vec<String>, u32> {
    let ix = env.h.ix(
        accounts::ReclaimAward {
            owner: signer.pubkey(),
            config: config_key(&env.h),
            prize: *prize,
            award: *award,
        },
        instruction::ReclaimAward {},
    );
    env.h.send_logs(&[ix], &[signer])
}

/// The registrar freezes or unfreezes the program.
pub fn set_frozen(env: &mut Env, frozen: bool) -> Result<(), u32> {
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
    env.h.send(&[ix], &[&registrar])
}

/// Anyone sends `prize`'s accrued fees to the fee recipient's associated token account.
pub fn claim_fees_on(env: &mut Env, prize: &Pubkey) -> Result<(), u32> {
    let fee_owner = keypair(4).pubkey();
    let fee_account = get_associated_token_address(&fee_owner, &env.mint);
    if !env.h.exists(&fee_account) {
        let mint = env.mint;
        env.h.create_ata(&mint, &fee_owner, 0);
    }
    let ix = env.h.ix(
        accounts::ClaimFees {
            config: config_key(&env.h),
            prize: *prize,
            mint: env.mint,
            vault: vault_key(&env.h, prize),
            fee_account,
            token_program: spl_token::id(),
        },
        instruction::ClaimFees {},
    );
    env.h.send(&[ix], &[])
}

/// The owner withdraws `gross` of free funds from `prize`, passing its Split account.
pub fn withdraw_on(env: &mut Env, prize: &Pubkey, gross: u64) -> Result<(), u32> {
    let owner = env.owner.insecure_clone();
    let destination = get_associated_token_address(&owner.pubkey(), &env.mint);
    if !env.h.exists(&destination) {
        let mint = env.mint;
        env.h.create_ata(&mint, &owner.pubkey(), 0);
    }
    let ix = env.h.ix(
        accounts::WithdrawUnused {
            owner: owner.pubkey(),
            prize: *prize,
            mint: env.mint,
            vault: vault_key(&env.h, prize),
            destination,
            token_program: spl_token::id(),
            split: Some(split_key(&env.h, prize)),
        },
        instruction::WithdrawUnused { gross },
    );
    env.h.send(&[ix], &[&owner])
}

/// The balance of `wallet`'s associated token account for the env's mint, 0 when missing.
pub fn wallet_balance(env: &Env, wallet: &Pubkey) -> u64 {
    let ata = get_associated_token_address(wallet, &env.mint);
    if env.h.exists(&ata) {
        env.h.token_balance(&ata)
    } else {
        0
    }
}

/// The decoded prize.
pub fn prize_state(env: &Env, prize: &Pubkey) -> Prize {
    env.h.account(prize)
}

/// A picks-prize env (binding delay `binding_delay`) holding 10,000 with one batch of
/// `list` committed and awarded at the window end. Returns the award accounts.
pub fn picks_awarded(binding_delay: i64, list: &[(u64, u64)]) -> (Env, Vec<Pubkey>) {
    let mut env = setup(binding_delay, AwardRule::SponsorPicks);
    let prize = env.prize;
    deposit_to(&mut env, &prize, 10_000_000).unwrap();
    env.h.set_time(env.window_end);
    let awards = award_picks(&mut env, list);
    (env, awards)
}
