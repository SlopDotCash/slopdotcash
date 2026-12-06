// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AwardRule, PrizeVault} from "../src/PrizeVault.sol";
import {PrizeBase} from "./PrizeVault.t.sol";

contract PrizePicksTest is PrizeBase {
    PrizeVault internal vault;

    event log_named_uint(string key, uint256 val);

    constructor() {
        setUp();
    }

    function setUp() public override {
        super.setUp();
        vault = createPrize(AwardRule.SponsorPicks);
        fund(depositor, 10_000e6);
        vm.prank(depositor);
        vault.deposit(10_000e6);
    }

    function picks(bytes32 tag, uint64 firstActor, uint256 n) internal pure returns (PrizeVault.PrizeAward[] memory e) {
        e = new PrizeVault.PrizeAward[](n);
        for (uint256 i; i < n; ++i) {
            e[i] = PrizeVault.PrizeAward(firstActor + uint64(i), 100e6, keccak256(abi.encode(tag, i)));
        }
    }

    function sum(PrizeVault.PrizeAward[] memory e) internal pure returns (uint128 t) {
        for (uint256 i; i < e.length; ++i) {
            t += e[i].gross;
        }
    }

    function attest(PrizeVault v, uint256 key, PrizeVault.PrizeAward[] memory e, uint32 batch)
        internal
        view
        returns (bytes memory)
    {
        (uint8 vv, bytes32 r, bytes32 s) = vm.sign(key, v.picksDigest(v.awardRoot(e), sum(e), uint32(e.length), batch));
        return abi.encodePacked(r, s, vv);
    }

    function commit(PrizeVault.PrizeAward[] memory e, uint32 batch) internal {
        bytes memory sig = attest(vault, SPLIT_KEY, e, batch);
        vm.prank(sponsor);
        vault.commitPicks(e, batch, sig);
    }

    function test_commitPicks_beforeWindowEnd_reverts() public {
        PrizeVault.PrizeAward[] memory e = picks("a", 1, 2);
        bytes memory sig = attest(vault, SPLIT_KEY, e, 1);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.TooEarly.selector);
        vault.commitPicks(e, 1, sig);
    }

    function test_commitPicks_afterDeadline_reverts() public {
        PrizeVault.PrizeAward[] memory e = picks("a", 1, 2);
        bytes memory sig = attest(vault, SPLIT_KEY, e, 1);
        vm.warp(payoutDeadline);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.WindowClosed.selector);
        vault.commitPicks(e, 1, sig);
    }

    function test_commitPicks_unsignedOrWrongSigner_reverts() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = picks("a", 1, 2);
        bytes memory bad = attest(vault, 0xBAD, e, 1);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.commitPicks(e, 1, bad);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.commitPicks(e, 1, "");
    }

    function test_commitPicks_identityAuthoritySignature_reverts() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = picks("a", 1, 2);
        bytes memory sig = attest(vault, AUTHORITY_KEY, e, 1);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.commitPicks(e, 1, sig);
    }

    function test_commitPicks_tamperedEntries_reverts() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = picks("a", 1, 2);
        bytes memory sig = attest(vault, SPLIT_KEY, e, 1);
        e[1].gross = 101e6;
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.commitPicks(e, 1, sig);
    }

    function test_commitPicks_notOwner_reverts() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = picks("a", 1, 2);
        bytes memory sig = attest(vault, SPLIT_KEY, e, 1);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.commitPicks(e, 1, sig);
    }

    function test_commitPicks_onSplitPot_reverts() public {
        vm.prank(sponsor);
        PrizeVault split = PrizeVault(
            factory.createPrize(
                keccak256("split"), address(usdc), windowStart, windowEnd, payoutDeadline, AwardRule.Split, 1000e6
            )
        );
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = picks("a", 1, 2);
        bytes memory sig = attest(split, SPLIT_KEY, e, 1);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        split.commitPicks(e, 1, sig);
    }

    function test_commitPicks_twoBatches_recordsBoth() public {
        vm.warp(windowEnd);
        commit(picks("a", 1, 2), 1);
        require(vault.picksBatches() == 1, "b1");
        commit(picks("b", 10, 3), 2);
        require(vault.picksBatches() == 2, "b2");
        require(vault.freeBalance() == 10_000e6 - 500e6, "free");
        require(vault.reservedFees() == 5 * 2e6, "fees");
        (uint64 actor,,,,,) = vault.awards(vault.awardId(keccak256(abi.encode(bytes32("b"), uint256(2)))));
        require(actor == 12, "award");
    }

    function test_commitPicks_50Entries_gas() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = picks("g", 1, 50);
        bytes memory sig = attest(vault, SPLIT_KEY, e, 1);
        vm.prank(sponsor);
        uint256 g = gasleft();
        vault.commitPicks(e, 1, sig);
        uint256 used = g - gasleft();
        emit log_named_uint("commitPicks 50 entries gas", used);
        require(used < 8_000_000, "under 8M");
        require(vault.freeBalance() == 5_000e6, "committed");
    }

    function test_commitPicks_replayedBatch_reverts() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = picks("a", 1, 2);
        bytes memory sig = attest(vault, SPLIT_KEY, e, 1);
        commit(e, 1);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitPicks(e, 1, sig);
    }

    function test_commitPicks_skippedBatch_reverts() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = picks("a", 1, 2);
        bytes memory sig = attest(vault, SPLIT_KEY, e, 2);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitPicks(e, 2, sig);
    }

    function test_commitPicks_aboveFree_reverts() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = picks("a", 1, 50);
        e[0].gross = 6_000e6;
        bytes memory sig = attest(vault, SPLIT_KEY, e, 1);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InsufficientFreeBalance.selector);
        vault.commitPicks(e, 1, sig);
        require(vault.picksBatches() == 0, "state");
    }

    function test_commitPicks_emptyAndOversized_revert() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory none = new PrizeVault.PrizeAward[](0);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitPicks(none, 1, "");
        PrizeVault.PrizeAward[] memory big = picks("a", 1, 51);
        bytes memory bigSig = attest(vault, SPLIT_KEY, big, 1);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitPicks(big, 1, bigSig);
        commit(picks("b", 1, 50), 1);
    }

    function test_commitPicks_duplicateSource_revertsWholeBatch() public {
        vm.warp(windowEnd);
        commit(picks("a", 1, 2), 1);
        PrizeVault.PrizeAward[] memory e = picks("c", 20, 2);
        e[1].sourceDigest = keccak256(abi.encode(bytes32("a"), uint256(0)));
        bytes memory sig = attest(vault, SPLIT_KEY, e, 2);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.DuplicateAward.selector);
        vault.commitPicks(e, 2, sig);
        require(vault.picksBatches() == 1, "state");
    }

    function test_commitPicks_crossVaultReplay_reverts() public {
        vm.prank(sponsor);
        PrizeVault other = PrizeVault(
            factory.createPrize(
                keccak256("other"),
                address(usdc),
                windowStart,
                windowEnd,
                payoutDeadline,
                AwardRule.SponsorPicks,
                1000e6
            )
        );
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = picks("a", 1, 2);
        bytes memory sig = attest(vault, SPLIT_KEY, e, 1);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        other.commitPicks(e, 1, sig);
    }
}
