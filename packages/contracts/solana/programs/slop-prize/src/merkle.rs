//! The award-list Merkle tree. A leaf is `sha256(0x00, actor_id LE, gross LE, source_digest)`,
//! a node `sha256(0x01, left, right)`, and an odd last node moves up unchanged. The program
//! builds a list's root as entries arrive, keeping one pending subtree root per level.
use crate::errors::PrizeError;
use crate::state::Entry;
use anchor_lang::prelude::*;
use solana_sha256_hasher::hashv;

#[cfg(test)]
mod tree {
    include!("../tests/common/tree.rs");
}

/// Levels of the frontier; a frontier holds at most `2^LEVELS - 1` leaves.
pub const LEVELS: usize = 9;

/// The leaf hash of one entry.
pub fn leaf(entry: &Entry) -> [u8; 32] {
    hashv(&[
        &[0u8],
        &entry.actor_id.to_le_bytes(),
        &entry.gross.to_le_bytes(),
        &entry.source_digest,
    ])
    .to_bytes()
}

/// The hash of two child nodes.
pub fn node(left: &[u8; 32], right: &[u8; 32]) -> [u8; 32] {
    hashv(&[&[1u8], left, right]).to_bytes()
}

/// Adds the leaf at position `count` to the frontier of the first `count` leaves.
pub fn append(frontier: &mut [[u8; 32]; LEVELS], count: u32, leaf: [u8; 32]) -> Result<()> {
    require!(
        (count as u64) < (1u64 << LEVELS) - 1,
        PrizeError::TooManyEntries
    );
    let (mut level, mut carry, mut n) = (0usize, leaf, count);
    while n & 1 == 1 {
        carry = node(&frontier[level], &carry);
        level += 1;
        n >>= 1;
    }
    frontier[level] = carry;
    Ok(())
}

/// The root of the first `count` leaves held in the frontier; none for an empty list.
pub fn root(frontier: &[[u8; 32]; LEVELS], count: u32) -> Option<[u8; 32]> {
    let mut acc: Option<[u8; 32]> = None;
    for (level, pending) in frontier.iter().enumerate() {
        if (count >> level) & 1 == 1 {
            acc = Some(match acc {
                None => *pending,
                Some(right) => node(pending, &right),
            });
        }
    }
    acc
}

/// The root a proof for the leaf at `index` of a `count`-leaf tree leads to. Refuses an index
/// outside the tree and a proof with a missing or an extra sibling.
pub fn root_from_proof(
    leaf: [u8; 32],
    index: u32,
    count: u32,
    proof: &[[u8; 32]],
) -> Result<[u8; 32]> {
    require!(index < count, PrizeError::InvalidProof);
    let (mut hash, mut index, mut width) = (leaf, index, count);
    let mut siblings = proof.iter();
    while width > 1 {
        if index % 2 == 1 || index + 1 < width {
            let sibling = siblings.next().ok_or(error!(PrizeError::InvalidProof))?;
            hash = if index % 2 == 1 {
                node(sibling, &hash)
            } else {
                node(&hash, sibling)
            };
        }
        index /= 2;
        width = width.div_ceil(2);
    }
    require!(siblings.next().is_none(), PrizeError::InvalidProof);
    Ok(hash)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entries(n: usize) -> Vec<Entry> {
        (0..n)
            .map(|i| {
                let mut source_digest = [0u8; 32];
                source_digest[..8].copy_from_slice(&(i as u64 + 1).to_be_bytes());
                Entry {
                    actor_id: 1_000 + i as u64,
                    gross: 7 * (i as u64 + 1),
                    source_digest,
                }
            })
            .collect()
    }

    fn streamed(list: &[Entry]) -> [u8; 32] {
        let mut frontier = [[0u8; 32]; LEVELS];
        for (i, e) in list.iter().enumerate() {
            append(&mut frontier, i as u32, leaf(e)).unwrap();
        }
        root(&frontier, list.len() as u32).unwrap()
    }

    fn sizes() -> Vec<usize> {
        (1..=64).chain([499, 500]).collect()
    }

    #[test]
    fn streaming_root_equals_reference_tree() {
        for n in sizes() {
            let list = entries(n);
            let (expected, _) = tree::build(&list);
            assert_eq!(streamed(&list), expected, "n = {n}");
        }
    }

    #[test]
    fn every_proof_leads_to_the_root_and_tampered_proofs_do_not() {
        for n in sizes() {
            let list = entries(n);
            let (expected, proofs) = tree::build(&list);
            let count = n as u32;
            for (i, e) in list.iter().enumerate() {
                let index = i as u32;
                let proof = &proofs[i];
                assert_eq!(
                    root_from_proof(leaf(e), index, count, proof).unwrap(),
                    expected
                );
                for s in 0..proof.len() {
                    let mut flipped = proof.clone();
                    flipped[s][0] ^= 1;
                    assert_ne!(
                        root_from_proof(leaf(e), index, count, &flipped).ok(),
                        Some(expected)
                    );
                }
                let wrong: Vec<u32> = if n <= 64 {
                    (0..count).collect()
                } else {
                    vec![index ^ 1, index + 1, index.wrapping_sub(1), 0, count - 1]
                };
                for other in wrong {
                    if other != index && other < count {
                        assert_ne!(
                            root_from_proof(leaf(e), other, count, proof).ok(),
                            Some(expected),
                            "n = {n}, index {index} as {other}"
                        );
                    }
                }
                let mut longer = proof.clone();
                longer.push([5u8; 32]);
                assert_eq!(
                    root_from_proof(leaf(e), index, count, &longer),
                    Err(error!(PrizeError::InvalidProof))
                );
                assert_eq!(
                    root_from_proof(leaf(e), count, count, proof),
                    Err(error!(PrizeError::InvalidProof))
                );
            }
        }
    }

    #[test]
    fn root_of_an_empty_list_is_none() {
        assert_eq!(root(&[[0u8; 32]; LEVELS], 0), None);
    }

    #[test]
    fn append_refuses_a_full_frontier() {
        let mut frontier = [[0u8; 32]; LEVELS];
        let full = (1u32 << LEVELS) - 1;
        assert_eq!(
            append(&mut frontier, full, [1u8; 32]),
            Err(error!(PrizeError::TooManyEntries))
        );
    }
}
