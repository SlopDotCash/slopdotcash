mod common;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::bpf_loader_upgradeable;
use anchor_lang::solana_program::sysvar::instructions::ID as INSTRUCTIONS;
use anchor_lang::{system_program, InstructionData, ToAccountMetas};
use anchor_spl::associated_token::{self, get_associated_token_address_with_program_id};
use anchor_spl::{token, token_2022};
use common::{ed25519_ix, tree};
use slop_prize::state::{AwardRule, Entry};
use slop_prize::{accounts, attest, instruction, merkle};

const SIZES: [usize; 6] = [1, 2, 3, 7, 50, 500];
const WRITE: &str = "SLOP_PRIZE_WRITE_FIXTURES";

fn path(name: &str) -> String {
    format!(
        "{}/../../integration/fixtures/{name}",
        env!("CARGO_MANIFEST_DIR")
    )
}

fn check(name: &str, text: String) {
    let file = path(name);
    if std::env::var_os(WRITE).is_some() {
        std::fs::write(&file, &text).unwrap();
        return;
    }
    let committed = std::fs::read_to_string(&file).unwrap_or_default();
    assert!(
        committed == text,
        "integration/fixtures/{name} is stale: rerun this test with {WRITE}=1 and commit it"
    );
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn quoted(text: impl std::fmt::Display) -> String {
    format!("\"{text}\"")
}

fn list(items: impl IntoIterator<Item = String>) -> String {
    format!("[{}]", items.into_iter().collect::<Vec<_>>().join(","))
}

fn object(fields: &[(&str, String)]) -> String {
    let body: Vec<String> = fields
        .iter()
        .map(|(name, value)| format!("\"{name}\":{value}"))
        .collect();
    format!("{{{}}}", body.join(","))
}

fn hashes(items: &[[u8; 32]]) -> String {
    list(items.iter().map(|h| quoted(hex(h))))
}

fn entry_json(e: &Entry) -> String {
    object(&[
        ("actorId", quoted(e.actor_id)),
        ("gross", quoted(e.gross)),
        ("sourceDigest", quoted(hex(&e.source_digest))),
    ])
}

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
}

/// `n` entries with random actors, amounts and sources, the sources strictly increasing as a
/// staging account requires: the first eight bytes count up, the rest are random.
fn entries(rng: &mut Rng, n: usize) -> Vec<Entry> {
    (0..n)
        .map(|i| {
            let mut source_digest = [0u8; 32];
            source_digest[..8].copy_from_slice(&(i as u64 + 1).to_be_bytes());
            for chunk in source_digest[8..].chunks_mut(8) {
                chunk.copy_from_slice(&rng.next().to_le_bytes());
            }
            Entry {
                actor_id: 1 + rng.next() % 1_000_000,
                gross: 1 + rng.next() % 1_000_000_000,
                source_digest,
            }
        })
        .collect()
}

fn tree_case(rng: &mut Rng, n: usize) -> String {
    let staged = entries(rng, n);
    let leaves: Vec<[u8; 32]> = staged.iter().map(merkle::leaf).collect();
    let mut frontier = [[0u8; 32]; merkle::LEVELS];
    for (count, leaf) in leaves.iter().enumerate() {
        merkle::append(&mut frontier, count as u32, *leaf).unwrap();
    }
    let root = merkle::root(&frontier, n as u32).unwrap();
    let (reference, proofs) = tree::build(&staged);
    assert_eq!(root, reference);
    let indexes: Vec<usize> = if n <= 50 {
        (0..n).collect()
    } else {
        let mut picked: Vec<usize> = (0..n).step_by(37).collect();
        picked.extend([1, 2, 3, 255, 256, 257, 497, 498, 499]);
        picked.sort_unstable();
        picked.dedup();
        picked
    };
    for &i in &indexes {
        assert_eq!(
            merkle::root_from_proof(leaves[i], i as u32, n as u32, &proofs[i]).unwrap(),
            root
        );
    }
    object(&[
        ("count", n.to_string()),
        ("entries", list(staged.iter().map(entry_json))),
        ("leaves", hashes(&leaves)),
        ("frontier", hashes(&frontier)),
        ("root", quoted(hex(&root))),
        (
            "proofs",
            list(
                indexes
                    .iter()
                    .map(|&i| object(&[("index", i.to_string()), ("proof", hashes(&proofs[i]))])),
            ),
        ),
    ])
}

/// Award lists of 1, 2, 3, 7, 50 and 500 random entries with their leaves, the program's
/// streaming frontier and root, and proofs from the independent level-by-level reference.
#[test]
fn tree_fixture_is_current() {
    let mut rng = Rng(0x7072_697a_6574_7265);
    let cases: Vec<String> = SIZES.iter().map(|&n| tree_case(&mut rng, n)).collect();
    check("prize-tree.json", format!("{}\n", list(cases)));
}

fn key(n: u8) -> Pubkey {
    Pubkey::new_from_array([n; 32])
}

fn message_case(
    kind: &str,
    prize: Pubkey,
    network: [u8; 32],
    root: [u8; 32],
    total: u64,
    count: u32,
    number: u32,
) -> String {
    let bytes = if kind == "split" {
        attest::split_message(&prize, &network, &root, total, count, number)
    } else {
        attest::picks_message(&prize, &network, &root, total, count, number)
    };
    object(&[
        ("kind", quoted(kind)),
        ("prize", quoted(prize)),
        ("network", quoted(hex(&network))),
        ("root", quoted(hex(&root))),
        ("total", quoted(total)),
        ("count", count.to_string()),
        ("number", number.to_string()),
        ("message", quoted(hex(&bytes))),
    ])
}

/// Split and picks messages from the program's own builders, and the Ed25519 instruction the
/// LiteSVM suites put before an attested instruction.
#[test]
fn message_fixture_is_current() {
    let cases = [
        message_case("split", key(0x31), [7; 32], [0xab; 32], 1_000_000, 40, 1),
        message_case(
            "split",
            key(0x32),
            [0x5c; 32],
            [1; 32],
            u64::MAX,
            500,
            u32::MAX,
        ),
        message_case("picks", key(0x33), [7; 32], [0xcd; 32], 2_500_000, 3, 1),
        message_case("picks", key(0x34), [0xfe; 32], [0; 32], 1, 50, 2),
    ];
    let message = attest::split_message(&key(0x31), &[7; 32], &[0xab; 32], 1_000_000, 40, 1);
    let seed = [3u8; 32];
    let ed25519 = object(&[
        ("seed", quoted(hex(&seed))),
        ("message", quoted(hex(&message))),
        ("data", quoted(hex(&ed25519_ix(seed, &message).data))),
    ]);
    check(
        "prize-messages.json",
        format!(
            "{}\n",
            object(&[("messages", list(cases)), ("ed25519", ed25519)])
        ),
    );
}

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &slop_prize::ID).0
}

fn instruction_case(
    case: &str,
    name: &str,
    inputs: &[(&str, String)],
    metas: impl ToAccountMetas,
    data: impl InstructionData,
) -> String {
    let accounts = metas.to_account_metas(None).into_iter().map(|m| {
        object(&[
            ("pubkey", quoted(m.pubkey)),
            ("signer", m.is_signer.to_string()),
            ("writable", m.is_writable.to_string()),
        ])
    });
    object(&[
        ("case", quoted(case)),
        ("instruction", quoted(name)),
        ("inputs", object(inputs)),
        ("accounts", list(accounts)),
        ("data", quoted(hex(&data.data()))),
    ])
}

/// Every instruction's account list (order, signer and writable flags) and data, as the
/// program's own Anchor client builds them, for fixed inputs. The JS builders must match.
#[test]
fn instruction_fixture_is_current() {
    let (authority, registrar, identity, split_signer, fee_recipient) =
        (key(1), key(2), key(3), key(4), key(5));
    let (owner, mint, payer, depositor, source) = (key(6), key(7), key(8), key(9), key(10));
    let (destination, stager, wallet, fee_account, next) =
        (key(11), key(12), key(13), key(14), key(15));
    let prize_id = [0x21u8; 32];
    let network = [0x5au8; 32];
    let claim = [0x44u8; 32];
    let source_digest = [0x66u8; 32];
    let config = pda(&[b"config"]);
    let prize = pda(&[b"prize", owner.as_ref(), &prize_id]);
    let vault = pda(&[b"vault", prize.as_ref()]);
    let staging = pda(&[b"staging", prize.as_ref(), stager.as_ref()]);
    let split = pda(&[b"split", prize.as_ref()]);
    let award = pda(&[b"award", prize.as_ref(), &source_digest]);
    let actor = 987_654_321u64;
    let binding = pda(&[b"binding", prize.as_ref(), &actor.to_le_bytes()]);
    let batch = 3u32;
    let picks_batch = pda(&[b"batch", prize.as_ref(), &batch.to_le_bytes()]);
    let program_data =
        Pubkey::find_program_address(&[slop_prize::ID.as_ref()], &bpf_loader_upgradeable::ID).0;
    let entry = Entry {
        actor_id: actor,
        gross: 1_234_567,
        source_digest,
    };
    let second = Entry {
        actor_id: 5,
        gross: u64::MAX,
        source_digest: [0x77; 32],
    };
    let proof = vec![[0x11u8; 32], [0x22u8; 32], [0x33u8; 32]];
    let k = |p: Pubkey| quoted(p);
    let n = |v: i128| quoted(v);
    let mut cases = Vec::new();

    cases.push(instruction_case(
        "initialize_config",
        "initialize_config",
        &[
            ("authority", k(authority)),
            ("registrar", k(registrar)),
            ("identityAuthority", k(identity)),
            ("splitSigner", k(split_signer)),
            ("feeRecipient", k(fee_recipient)),
            ("network", quoted(hex(&network))),
            ("bindingDelay", n(-86_400)),
        ],
        accounts::InitializeConfig {
            authority,
            config,
            program: slop_prize::ID,
            program_data,
            system_program: system_program::ID,
        },
        instruction::InitializeConfig {
            registrar,
            identity_authority: identity,
            split_signer,
            fee_recipient,
            network,
            binding_delay: -86_400,
        },
    ));
    for allowed in [true, false] {
        cases.push(instruction_case(
            &format!("set_allowed_mint_{allowed}"),
            "set_allowed_mint",
            &[
                ("registrar", k(registrar)),
                ("payer", k(payer)),
                ("mint", k(mint)),
                ("allowed", allowed.to_string()),
            ],
            accounts::SetAllowedMint {
                registrar,
                payer,
                config,
                mint,
                allowed_mint: pda(&[b"mint", mint.as_ref()]),
                system_program: system_program::ID,
            },
            instruction::SetAllowedMint { allowed },
        ));
    }
    let registrar_only = || accounts::RegistrarOnly { registrar, config };
    let reg = [("registrar", k(registrar))];
    let reg_next = [("registrar", k(registrar)), ("next", k(next))];
    cases.push(instruction_case(
        "freeze",
        "freeze",
        &reg,
        registrar_only(),
        instruction::Freeze {},
    ));
    cases.push(instruction_case(
        "unfreeze",
        "unfreeze",
        &reg,
        registrar_only(),
        instruction::Unfreeze {},
    ));
    cases.push(instruction_case(
        "propose_registrar",
        "propose_registrar",
        &reg_next,
        registrar_only(),
        instruction::ProposeRegistrar { next },
    ));
    cases.push(instruction_case(
        "cancel_registrar",
        "cancel_registrar",
        &reg,
        registrar_only(),
        instruction::CancelRegistrar {},
    ));
    cases.push(instruction_case(
        "accept_registrar",
        "accept_registrar",
        &[("next", k(next))],
        accounts::AcceptRegistrar { next, config },
        instruction::AcceptRegistrar {},
    ));
    cases.push(instruction_case(
        "propose_identity_authority",
        "propose_identity_authority",
        &reg_next,
        registrar_only(),
        instruction::ProposeIdentityAuthority { next },
    ));
    cases.push(instruction_case(
        "cancel_identity_authority",
        "cancel_identity_authority",
        &reg,
        registrar_only(),
        instruction::CancelIdentityAuthority {},
    ));
    cases.push(instruction_case(
        "execute_identity_authority",
        "execute_identity_authority",
        &[],
        accounts::ExecuteRotation { config },
        instruction::ExecuteIdentityAuthority {},
    ));
    cases.push(instruction_case(
        "propose_split_signer",
        "propose_split_signer",
        &reg_next,
        registrar_only(),
        instruction::ProposeSplitSigner { next },
    ));
    cases.push(instruction_case(
        "cancel_split_signer",
        "cancel_split_signer",
        &reg,
        registrar_only(),
        instruction::CancelSplitSigner {},
    ));
    cases.push(instruction_case(
        "execute_split_signer",
        "execute_split_signer",
        &[],
        accounts::ExecuteRotation { config },
        instruction::ExecuteSplitSigner {},
    ));
    for (case, rule, token_program) in [
        ("create_prize_split", AwardRule::Split, token::ID),
        (
            "create_prize_picks_2022",
            AwardRule::SponsorPicks,
            token_2022::ID,
        ),
    ] {
        let rule_name = if rule == AwardRule::Split {
            "split"
        } else {
            "sponsorPicks"
        };
        cases.push(instruction_case(
            case,
            "create_prize",
            &[
                ("owner", k(owner)),
                ("mint", k(mint)),
                ("tokenProgram", k(token_program)),
                ("prizeId", quoted(hex(&prize_id))),
                ("windowStart", n(-5)),
                ("windowEnd", n(1_900_000_000)),
                ("payoutDeadline", n(i64::MAX as i128)),
                ("rule", quoted(rule_name)),
                ("statedAmount", n(u64::MAX as i128)),
            ],
            accounts::CreatePrize {
                owner,
                config,
                allowed_mint: pda(&[b"mint", mint.as_ref()]),
                mint,
                prize,
                vault,
                token_program,
                system_program: system_program::ID,
            },
            instruction::CreatePrize {
                prize_id,
                window_start: -5,
                window_end: 1_900_000_000,
                payout_deadline: i64::MAX,
                rule,
                stated_amount: u64::MAX,
            },
        ));
    }
    cases.push(instruction_case(
        "deposit",
        "deposit",
        &[
            ("depositor", k(depositor)),
            ("prize", k(prize)),
            ("mint", k(mint)),
            ("source", k(source)),
            ("tokenProgram", k(token::ID)),
            ("amount", n(42)),
        ],
        accounts::Deposit {
            depositor,
            prize,
            mint,
            source,
            vault,
            token_program: token::ID,
        },
        instruction::Deposit { amount: 42 },
    ));
    for with_split in [true, false] {
        cases.push(instruction_case(
            &format!("withdraw_unused_split_{with_split}"),
            "withdraw_unused",
            &[
                ("owner", k(owner)),
                ("prize", k(prize)),
                ("mint", k(mint)),
                ("destination", k(destination)),
                ("tokenProgram", k(token::ID)),
                ("gross", n(9_999)),
                ("split", with_split.to_string()),
            ],
            accounts::WithdrawUnused {
                owner,
                prize,
                mint,
                vault,
                destination,
                token_program: token::ID,
                split: with_split.then_some(split),
            },
            instruction::WithdrawUnused { gross: 9_999 },
        ));
    }
    cases.push(instruction_case(
        "claim_fees",
        "claim_fees",
        &[
            ("prize", k(prize)),
            ("mint", k(mint)),
            ("feeAccount", k(fee_account)),
            ("tokenProgram", k(token::ID)),
        ],
        accounts::ClaimFees {
            config,
            prize,
            mint,
            vault,
            fee_account,
            token_program: token::ID,
        },
        instruction::ClaimFees {},
    ));
    let stager_prize = [("stager", k(stager)), ("prize", k(prize))];
    cases.push(instruction_case(
        "open_staging",
        "open_staging",
        &stager_prize,
        accounts::OpenStaging {
            stager,
            prize,
            staging,
            system_program: system_program::ID,
        },
        instruction::OpenStaging {},
    ));
    cases.push(instruction_case(
        "stage_entries",
        "stage_entries",
        &[
            ("stager", k(stager)),
            ("prize", k(prize)),
            ("entries", list([entry_json(&entry), entry_json(&second)])),
        ],
        accounts::StageEntries { stager, staging },
        instruction::StageEntries {
            entries: vec![entry, second],
        },
    ));
    cases.push(instruction_case(
        "close_staging",
        "close_staging",
        &stager_prize,
        accounts::CloseStaging { stager, staging },
        instruction::CloseStaging {},
    ));
    cases.push(instruction_case(
        "propose_split",
        "propose_split",
        &[("proposer", k(stager)), ("prize", k(prize))],
        accounts::ProposeSplit {
            proposer: stager,
            config,
            prize,
            staging,
            split,
            instructions: INSTRUCTIONS,
            system_program: system_program::ID,
        },
        instruction::ProposeSplit {},
    ));
    let owner_prize = [("owner", k(owner)), ("prize", k(prize))];
    cases.push(instruction_case(
        "object_split",
        "object_split",
        &owner_prize,
        accounts::ObjectSplit {
            owner,
            prize,
            split,
        },
        instruction::ObjectSplit {},
    ));
    cases.push(instruction_case(
        "void_split",
        "void_split",
        &[("registrar", k(registrar)), ("prize", k(prize))],
        accounts::VoidSplit {
            registrar,
            config,
            split,
        },
        instruction::VoidSplit {},
    ));
    cases.push(instruction_case(
        "commit_split",
        "commit_split",
        &[("prize", k(prize))],
        accounts::CommitSplit {
            config,
            prize,
            split,
        },
        instruction::CommitSplit {},
    ));
    cases.push(instruction_case(
        "commit_split_award",
        "commit_split_award",
        &[
            ("payer", k(payer)),
            ("prize", k(prize)),
            ("entry", entry_json(&entry)),
            ("index", "7".to_string()),
            ("proof", hashes(&proof)),
        ],
        accounts::CommitSplitAward {
            payer,
            config,
            prize,
            split,
            award,
            system_program: system_program::ID,
        },
        instruction::CommitSplitAward {
            entry,
            index: 7,
            proof: proof.clone(),
        },
    ));
    cases.push(instruction_case(
        "release_uncommitted_split",
        "release_uncommitted_split",
        &owner_prize,
        accounts::ReleaseUncommittedSplit {
            owner,
            config,
            prize,
            split,
        },
        instruction::ReleaseUncommittedSplit {},
    ));
    cases.push(instruction_case(
        "commit_picks",
        "commit_picks",
        &[
            ("owner", k(owner)),
            ("prize", k(prize)),
            ("batch", batch.to_string()),
        ],
        accounts::CommitPicks {
            owner,
            config,
            prize,
            staging: pda(&[b"staging", prize.as_ref(), owner.as_ref()]),
            picks_batch,
            instructions: INSTRUCTIONS,
            system_program: system_program::ID,
        },
        instruction::CommitPicks { batch },
    ));
    cases.push(instruction_case(
        "commit_pick_award",
        "commit_pick_award",
        &[
            ("payer", k(payer)),
            ("prize", k(prize)),
            ("batch", batch.to_string()),
            ("entry", entry_json(&entry)),
            ("index", "0".to_string()),
            ("proof", hashes(&[])),
        ],
        accounts::CommitPickAward {
            payer,
            config,
            prize,
            picks_batch,
            award,
            system_program: system_program::ID,
        },
        instruction::CommitPickAward {
            batch,
            entry,
            index: 0,
            proof: vec![],
        },
    ));
    cases.push(instruction_case(
        "release_uncommitted_picks",
        "release_uncommitted_picks",
        &[
            ("owner", k(owner)),
            ("prize", k(prize)),
            ("batch", batch.to_string()),
        ],
        accounts::ReleaseUncommittedPicks {
            owner,
            config,
            prize,
            picks_batch,
        },
        instruction::ReleaseUncommittedPicks { batch },
    ));
    cases.push(instruction_case(
        "bind_wallet",
        "bind_wallet",
        &[
            ("identityAuthority", k(identity)),
            ("destination", k(wallet)),
            ("prize", k(prize)),
            ("actorId", n(actor as i128)),
            ("expectedVersion", n(u64::MAX as i128)),
            ("claimDigest", quoted(hex(&claim))),
            ("expiresAt", n(i64::MIN as i128)),
        ],
        accounts::BindWallet {
            identity_authority: identity,
            destination: wallet,
            config,
            prize,
            binding,
            system_program: system_program::ID,
        },
        instruction::BindWallet {
            actor_id: actor,
            expected_version: u64::MAX,
            claim_digest: claim,
            expires_at: i64::MIN,
        },
    ));
    for with_award in [true, false] {
        let mut inputs = vec![
            ("owner", k(owner)),
            ("prize", k(prize)),
            ("actorId", n(actor as i128)),
            ("expectedVersion", n(2)),
        ];
        if with_award {
            inputs.push(("award", k(award)));
        }
        cases.push(instruction_case(
            &format!("cancel_binding_award_{with_award}"),
            "cancel_binding",
            &inputs,
            accounts::CancelBinding {
                owner,
                config,
                prize,
                binding,
                award: with_award.then_some(award),
            },
            instruction::CancelBinding {
                actor_id: actor,
                expected_version: 2,
            },
        ));
    }
    cases.push(instruction_case(
        "void_binding",
        "void_binding",
        &[
            ("registrar", k(registrar)),
            ("prize", k(prize)),
            ("actorId", n(actor as i128)),
        ],
        accounts::VoidBinding {
            registrar,
            config,
            binding,
        },
        instruction::VoidBinding { actor_id: actor },
    ));
    for (case, token_program) in [("pay", token::ID), ("pay_2022", token_2022::ID)] {
        cases.push(instruction_case(
            case,
            "pay",
            &[
                ("payer", k(payer)),
                ("prize", k(prize)),
                ("sourceDigest", quoted(hex(&source_digest))),
                ("actorId", n(actor as i128)),
                ("mint", k(mint)),
                ("destination", k(wallet)),
                ("tokenProgram", k(token_program)),
                ("expectedVersion", n(1)),
            ],
            accounts::Pay {
                payer,
                config,
                prize,
                award,
                binding,
                mint,
                vault,
                destination: wallet,
                destination_token: get_associated_token_address_with_program_id(
                    &wallet,
                    &mint,
                    &token_program,
                ),
                token_program,
                associated_token_program: associated_token::ID,
                system_program: system_program::ID,
            },
            instruction::Pay {
                expected_version: 1,
            },
        ));
    }
    cases.push(instruction_case(
        "reclaim_award",
        "reclaim_award",
        &[
            ("owner", k(owner)),
            ("prize", k(prize)),
            ("sourceDigest", quoted(hex(&source_digest))),
        ],
        accounts::ReclaimAward {
            owner,
            config,
            prize,
            award,
        },
        instruction::ReclaimAward {},
    ));
    let text = format!("[\n{}\n]\n", cases.join(",\n"));
    check("prize-instructions.json", text);
}
