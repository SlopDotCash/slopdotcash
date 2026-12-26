export const listedWallets = ["0x00000000000000000000000000000000000000ff"] as const;

export const freshTreasuryList = [
  `INSERT INTO treasury_list (id, copy_id, sha256, published_at, names, aliases, wallets, copied_at, checked_at) VALUES (1, 1, '${"a".repeat(64)}', '2026-12-18', 1, 1, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`,
  `INSERT INTO treasury_list_wallets (copy_id, address, ticker, entry) VALUES (1, '${listedWallets[0]}', 'ETH', 5)`,
];

export const holdOn = "INSERT INTO payout_holds (github_user_id, source, evidence, reason, placed_by, placed_at) VALUES (?, 'blocked_place', 'ZZ', 'Held for this test', NULL, '2026-12-26T00:00:00.000Z')";
export const releaseHolds = "INSERT INTO payout_hold_releases (hold_id, reason, released_by, released_at) SELECT id, 'Released for this test', '1', '2026-12-26T00:00:00.000Z' FROM payout_holds h WHERE NOT EXISTS (SELECT 1 FROM payout_hold_releases r WHERE r.hold_id = h.id)";
export const ageTreasuryList = "UPDATE treasury_list SET checked_at = '2020-01-01T00:00:00.000Z'";
export const renewTreasuryList = "UPDATE treasury_list SET checked_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
