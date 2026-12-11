use super::Entry;
use solana_sha256_hasher::hashv;

/// Builds the whole award tree level by level, independently of the program's streaming code:
/// leaves are `sha256(0x00, actor_id LE, gross LE, source_digest)`, a node is
/// `sha256(0x01, left, right)` and an odd last node moves up unchanged. Returns the root and,
/// for every leaf index, its proof from the bottom level up.
pub fn build(entries: &[Entry]) -> ([u8; 32], Vec<Vec<[u8; 32]>>) {
    assert!(!entries.is_empty());
    let mut level: Vec<[u8; 32]> = entries
        .iter()
        .map(|e| {
            hashv(&[
                &[0u8],
                &e.actor_id.to_le_bytes(),
                &e.gross.to_le_bytes(),
                &e.source_digest,
            ])
            .to_bytes()
        })
        .collect();
    let mut positions: Vec<usize> = (0..entries.len()).collect();
    let mut proofs: Vec<Vec<[u8; 32]>> = vec![Vec::new(); entries.len()];
    while level.len() > 1 {
        for (leaf, position) in positions.iter_mut().enumerate() {
            let sibling = if *position % 2 == 1 {
                Some(*position - 1)
            } else if *position + 1 < level.len() {
                Some(*position + 1)
            } else {
                None
            };
            if let Some(s) = sibling {
                proofs[leaf].push(level[s]);
            }
            *position /= 2;
        }
        level = level
            .chunks(2)
            .map(|pair| match pair {
                [left, right] => hashv(&[&[1u8], left, right]).to_bytes(),
                [single] => *single,
                _ => unreachable!(),
            })
            .collect();
    }
    (level[0], proofs)
}
