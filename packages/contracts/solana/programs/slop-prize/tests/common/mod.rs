#![allow(dead_code)]

use anchor_lang::prelude::{Clock, Pubkey};
use anchor_lang::solana_program::bpf_loader_upgradeable;
use anchor_lang::solana_program::instruction::error::InstructionError;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::solana_program::program_option::COption;
use anchor_lang::solana_program::program_pack::Pack;
use anchor_lang::{
    AccountDeserialize, AnchorDeserialize, Discriminator, InstructionData, ToAccountMetas,
};
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::spl_token;
use litesvm::LiteSVM;
use slop_prize::state::Entry;
use solana_account::Account;
use solana_keypair::Keypair;
use solana_message::Message;
use solana_signer::Signer;
use solana_transaction::Transaction;
use solana_transaction_error::TransactionError;

pub mod prize_env;
pub mod tree;

/// Unix time the harness clock starts at.
pub const START: i64 = 1_800_000_000;
/// One day in seconds.
pub const DAY: i64 = 86_400;
/// The Ed25519 signature verification program.
pub const ED25519_PROGRAM: Pubkey =
    anchor_lang::pubkey!("Ed25519SigVerify111111111111111111111111111");

/// A LiteSVM with `slop_prize` deployed as an upgradeable program whose upgrade authority is
/// `upgrade_authority`, a funded `payer`, and the clock at `START`.
pub struct Harness {
    pub svm: LiteSVM,
    pub payer: Keypair,
    pub program_id: Pubkey,
    pub upgrade_authority: Keypair,
}

/// The program data account of `program_id` under the upgradeable loader.
pub fn program_data_address(program_id: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[program_id.as_ref()], &bpf_loader_upgradeable::id()).0
}

/// A deterministic keypair for a one-byte seed.
pub fn keypair(seed: u8) -> Keypair {
    Keypair::new_from_array([seed; 32])
}

/// The custom error code a program error is reported with.
pub fn code(error: slop_prize::PrizeError) -> u32 {
    u32::from(error)
}

/// Anchor's "account already in use" when `init` meets an existing account (system program
/// custom error 0).
pub const ACCOUNT_IN_USE: u32 = 0;

/// An Ed25519 program instruction checking one signature, by the keypair whose secret seed is
/// `seed`, over `message`, with every offset inside this instruction's own data.
pub fn ed25519_ix(seed: [u8; 32], message: &[u8]) -> Instruction {
    let signer = Keypair::new_from_array(seed);
    let signature = signer.sign_message(message);
    let public_key_at: u16 = 16;
    let signature_at: u16 = 48;
    let message_at: u16 = 112;
    let mut data = vec![1u8, 0u8];
    for field in [
        signature_at,
        u16::MAX,
        public_key_at,
        u16::MAX,
        message_at,
        message.len() as u16,
        u16::MAX,
    ] {
        data.extend_from_slice(&field.to_le_bytes());
    }
    data.extend_from_slice(signer.pubkey().as_ref());
    data.extend_from_slice(signature.as_ref());
    data.extend_from_slice(message);
    Instruction {
        program_id: ED25519_PROGRAM,
        accounts: vec![],
        data,
    }
}

/// Every event of type `T` in a transaction's logs, in order.
pub fn events<T: AnchorDeserialize + Discriminator>(logs: &[String]) -> Vec<T> {
    logs.iter()
        .filter_map(|line| line.strip_prefix("Program data: "))
        .filter_map(|encoded| base64_decode(encoded.trim()))
        .filter(|bytes| bytes.starts_with(T::DISCRIMINATOR))
        .map(|bytes| T::deserialize(&mut &bytes[T::DISCRIMINATOR.len()..]).expect("event decodes"))
        .collect()
}

fn base64_decode(text: &str) -> Option<Vec<u8>> {
    let value = |c: u8| -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a' + 26) as u32),
            b'0'..=b'9' => Some((c - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    };
    let clean: Vec<u8> = text.bytes().filter(|c| *c != b'=').collect();
    let mut out = Vec::with_capacity(clean.len() * 3 / 4);
    let (mut buffer, mut bits) = (0u32, 0u32);
    for c in clean {
        buffer = (buffer << 6) | value(c)?;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buffer >> bits) as u8);
            buffer &= (1 << bits) - 1;
        }
    }
    Some(out)
}

impl Harness {
    /// A fresh chain with the `--arch v2` test build at `target/deploy-v2/slop_prize.so`.
    pub fn new() -> Self {
        let mut svm = LiteSVM::new();
        let payer = Keypair::new();
        let upgrade_authority = Keypair::new();
        let program_id = slop_prize::ID;
        svm.airdrop(&payer.pubkey(), 1_000_000_000_000).unwrap();
        svm.airdrop(&upgrade_authority.pubkey(), 10_000_000_000)
            .unwrap();
        let elf = std::fs::read(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../target/deploy-v2/slop_prize.so"
        ))
        .expect("run scripts/test-prize-unit.sh, which builds target/deploy-v2/slop_prize.so");
        let program_data = program_data_address(&program_id);
        let mut data_bytes = Vec::with_capacity(45 + elf.len());
        data_bytes.extend_from_slice(&3u32.to_le_bytes());
        data_bytes.extend_from_slice(&0u64.to_le_bytes());
        data_bytes.push(1);
        data_bytes.extend_from_slice(upgrade_authority.pubkey().as_ref());
        data_bytes.extend_from_slice(&elf);
        let data_rent = svm.minimum_balance_for_rent_exemption(data_bytes.len());
        svm.set_account(
            program_data,
            Account {
                lamports: data_rent,
                data: data_bytes,
                owner: bpf_loader_upgradeable::id(),
                executable: false,
                rent_epoch: 0,
            },
        )
        .unwrap();
        let mut program_bytes = Vec::with_capacity(36);
        program_bytes.extend_from_slice(&2u32.to_le_bytes());
        program_bytes.extend_from_slice(program_data.as_ref());
        let program_rent = svm.minimum_balance_for_rent_exemption(program_bytes.len());
        svm.set_account(
            program_id,
            Account {
                lamports: program_rent,
                data: program_bytes,
                owner: bpf_loader_upgradeable::id(),
                executable: true,
                rent_epoch: 0,
            },
        )
        .unwrap();
        let mut harness = Self {
            svm,
            payer,
            program_id,
            upgrade_authority,
        };
        harness.set_time(START);
        harness
    }

    /// The current unix time.
    pub fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    /// Sets the clock to `unix_timestamp`.
    pub fn set_time(&mut self, unix_timestamp: i64) {
        let mut clock = self.svm.get_sysvar::<Clock>();
        clock.unix_timestamp = unix_timestamp;
        self.svm.set_sysvar(&clock);
    }

    /// Moves the clock forward by `seconds`.
    pub fn warp(&mut self, seconds: i64) {
        let now = self.now();
        self.set_time(now + seconds);
    }

    /// Sends `ixs` paid by `payer` and signed also by `signers`. Returns the custom error code
    /// on failure and panics on any other kind of failure.
    pub fn send(&mut self, ixs: &[Instruction], signers: &[&Keypair]) -> Result<(), u32> {
        self.send_logs(ixs, signers).map(|_| ())
    }

    /// As `send`, returning the transaction's logs on success.
    pub fn send_logs(
        &mut self,
        ixs: &[Instruction],
        signers: &[&Keypair],
    ) -> Result<Vec<String>, u32> {
        self.svm.expire_blockhash();
        let mut all: Vec<&Keypair> = vec![&self.payer];
        for signer in signers {
            if !all.iter().any(|k| k.pubkey() == signer.pubkey()) {
                all.push(signer);
            }
        }
        let message = Message::new(ixs, Some(&self.payer.pubkey()));
        let tx = Transaction::new(&all, message, self.svm.latest_blockhash());
        match self.svm.send_transaction(tx) {
            Ok(meta) => Ok(meta.logs),
            Err(failed) => match failed.err {
                TransactionError::InstructionError(_, InstructionError::Custom(c)) => Err(c),
                other => panic!(
                    "transaction failed without a custom error: {other:?}\n{:#?}",
                    failed.meta.logs
                ),
            },
        }
    }

    /// Gives `key` 10 SOL.
    pub fn fund(&mut self, key: &Pubkey) {
        self.svm.airdrop(key, 10_000_000_000).unwrap();
    }

    /// A new keypair holding 10 SOL.
    pub fn funded(&mut self) -> Keypair {
        let key = Keypair::new();
        self.fund(&key.pubkey());
        key
    }

    /// The program address for `seeds` under this program.
    pub fn pda(&self, seeds: &[&[u8]]) -> Pubkey {
        Pubkey::find_program_address(seeds, &self.program_id).0
    }

    /// Decodes the Anchor account at `key`.
    pub fn account<T: AccountDeserialize>(&self, key: &Pubkey) -> T {
        let account = self.svm.get_account(key).expect("account exists");
        T::try_deserialize(&mut account.data.as_slice()).expect("account decodes")
    }

    /// Whether an account exists at `key`.
    pub fn exists(&self, key: &Pubkey) -> bool {
        self.svm.get_account(key).is_some_and(|a| a.lamports > 0)
    }

    /// Builds an instruction of this program from its Anchor accounts and arguments.
    pub fn ix(&self, accounts: impl ToAccountMetas, data: impl InstructionData) -> Instruction {
        Instruction {
            program_id: self.program_id,
            accounts: accounts.to_account_metas(None),
            data: data.data(),
        }
    }

    /// Writes a raw account.
    pub fn put(&mut self, key: Pubkey, owner: Pubkey, data: Vec<u8>) {
        let lamports = self.svm.minimum_balance_for_rent_exemption(data.len());
        self.svm
            .set_account(
                key,
                Account {
                    lamports,
                    data,
                    owner,
                    executable: false,
                    rent_epoch: 0,
                },
            )
            .unwrap();
    }

    /// A new classic SPL Token mint with `decimals`, mint authority `payer`.
    pub fn create_mint(&mut self, decimals: u8) -> Pubkey {
        let key = Keypair::new().pubkey();
        let state = spl_token::state::Mint {
            mint_authority: COption::Some(self.payer.pubkey()),
            supply: 0,
            decimals,
            is_initialized: true,
            freeze_authority: COption::None,
        };
        let mut data = vec![0u8; spl_token::state::Mint::LEN];
        spl_token::state::Mint::pack(state, &mut data).unwrap();
        self.put(key, spl_token::id(), data);
        key
    }

    /// Writes a classic SPL token account at `key` for `mint` owned by `owner` holding `amount`.
    pub fn create_token_account_at(
        &mut self,
        key: Pubkey,
        mint: &Pubkey,
        owner: &Pubkey,
        amount: u64,
    ) {
        let state = spl_token::state::Account {
            mint: *mint,
            owner: *owner,
            amount,
            delegate: COption::None,
            state: spl_token::state::AccountState::Initialized,
            is_native: COption::None,
            delegated_amount: 0,
            close_authority: COption::None,
        };
        let mut data = vec![0u8; spl_token::state::Account::LEN];
        spl_token::state::Account::pack(state, &mut data).unwrap();
        self.put(key, spl_token::id(), data);
        let mut mint_state = self.mint_state(mint);
        mint_state.supply += amount;
        let mut mint_data = vec![0u8; spl_token::state::Mint::LEN];
        spl_token::state::Mint::pack(mint_state, &mut mint_data).unwrap();
        self.put(*mint, spl_token::id(), mint_data);
    }

    /// A new classic SPL token account for `mint` owned by `owner` holding `amount`.
    pub fn create_token_account(&mut self, mint: &Pubkey, owner: &Pubkey, amount: u64) -> Pubkey {
        let key = Keypair::new().pubkey();
        self.create_token_account_at(key, mint, owner, amount);
        key
    }

    /// The associated token account of `owner` for `mint`, created holding `amount`.
    pub fn create_ata(&mut self, mint: &Pubkey, owner: &Pubkey, amount: u64) -> Pubkey {
        let key = get_associated_token_address(owner, mint);
        self.create_token_account_at(key, mint, owner, amount);
        key
    }

    /// The decoded state of a classic SPL mint.
    pub fn mint_state(&self, mint: &Pubkey) -> spl_token::state::Mint {
        let account = self.svm.get_account(mint).expect("mint exists");
        spl_token::state::Mint::unpack(&account.data).expect("mint decodes")
    }

    /// The balance of a classic SPL token account.
    pub fn token_balance(&self, account: &Pubkey) -> u64 {
        let account = self.svm.get_account(account).expect("token account exists");
        spl_token::state::Account::unpack(&account.data)
            .expect("token account decodes")
            .amount
    }
}
