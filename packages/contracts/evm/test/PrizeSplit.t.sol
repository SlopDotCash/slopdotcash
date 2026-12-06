// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AwardRule, PrizeVault} from "../src/PrizeVault.sol";
import {PrizeBindingBase, PrizeVaultHarness} from "./PrizeBinding.t.sol";

abstract contract PrizeSplitBase is PrizeBindingBase {
    event log_named_uint(string key, uint256 val);

    function src(uint256 i) internal pure returns (bytes32) {
        return bytes32(i);
    }

    function one(PrizeVault.PrizeAward[] memory e) internal pure returns (PrizeVault.PrizeAward[][] memory c) {
        c = new PrizeVault.PrizeAward[][](1);
        c[0] = e;
    }

    function entries3() internal pure returns (PrizeVault.PrizeAward[] memory e) {
        e = new PrizeVault.PrizeAward[](3);
        e[0] = PrizeVault.PrizeAward(1, 100e6, src(1));
        e[1] = PrizeVault.PrizeAward(2, 200e6, src(2));
        e[2] = PrizeVault.PrizeAward(3, 300e6, src(3));
    }

    function grid(uint256 chunks, uint256 perChunk, uint256 firstSource, uint128 gross)
        internal
        pure
        returns (PrizeVault.PrizeAward[][] memory c)
    {
        c = new PrizeVault.PrizeAward[][](chunks);
        uint256 n = firstSource;
        for (uint256 i; i < chunks; ++i) {
            c[i] = new PrizeVault.PrizeAward[](perChunk);
            for (uint256 j; j < perChunk; ++j) {
                c[i][j] = PrizeVault.PrizeAward(uint64(n), gross, src(n));
                ++n;
            }
        }
    }

    function rootOf(PrizeVault v, PrizeVault.PrizeAward[][] memory c) internal pure returns (bytes32) {
        bytes32[] memory roots = new bytes32[](c.length);
        for (uint256 i; i < c.length; ++i) {
            roots[i] = v.awardRoot(c[i]);
        }
        return keccak256(abi.encodePacked(roots));
    }

    function totals(PrizeVault.PrizeAward[][] memory c) internal pure returns (uint128 total, uint32 count) {
        for (uint256 i; i < c.length; ++i) {
            for (uint256 j; j < c[i].length; ++j) {
                total += c[i][j].gross;
            }
            count += uint32(c[i].length);
        }
    }

    function attest(uint256 key, PrizeVault.PrizeAward[][] memory c, uint32 round)
        internal
        view
        returns (bytes memory)
    {
        (uint128 total, uint32 count) = totals(c);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, vault.splitDigest(rootOf(vault, c), total, count, round));
        return abi.encodePacked(r, s, v);
    }

    function propose(PrizeVault.PrizeAward[][] memory c, uint32 round) internal {
        vault.proposeSplit(c, attest(SPLIT_KEY, c, round));
    }

    function commitAll(PrizeVault.PrizeAward[][] memory c) internal {
        for (uint256 i; i < c.length; ++i) {
            vault.commitSplitChunk(i, c[i]);
        }
    }

    function afterWindow() internal {
        vm.warp(windowEnd);
    }
}

contract PrizeSplitTest is PrizeSplitBase {
    constructor() {
        setUp();
    }

    function test_proposeSplit_beforeWindowEnd_reverts() public {
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        bytes memory sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.TooEarly.selector);
        vault.proposeSplit(c, sig);
    }

    function test_proposeSplit_wrongSigner_reverts() public {
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        bytes memory sig = attest(0xBAD, c, 1);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(c, sig);
    }

    function test_proposeSplit_identityAuthoritySignature_reverts() public {
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        bytes memory sig = attest(AUTHORITY_KEY, c, 1);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(c, sig);
    }

    function test_proposeSplit_wrongRound_reverts() public {
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        bytes memory sig = attest(SPLIT_KEY, c, 2);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(c, sig);
    }

    function test_proposeSplit_onPicksPot_reverts() public {
        vm.prank(address(factory.deployer()));
        PrizeVaultHarness picks = new PrizeVaultHarness(
            factory, keccak256("p2"), usdc, sponsor, windowStart, windowEnd, payoutDeadline, AwardRule.SponsorPicks, 1
        );
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        picks.proposeSplit(c, "");
    }

    function test_proposeSplit_totalAboveFree_reverts() public {
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        c[0][2].gross = 9_701e6;
        bytes memory sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.InsufficientFreeBalance.selector);
        vault.proposeSplit(c, sig);
    }

    function test_proposeSplit_whilePending_reverts() public {
        afterWindow();
        propose(one(entries3()), 1);
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        bytes memory sig = attest(SPLIT_KEY, c, 2);
        vm.expectRevert(PrizeVault.SplitPending.selector);
        vault.proposeSplit(c, sig);
    }

    function test_proposeSplit_uncommittableListsRefusedUpFront() public {
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        c[0][2].sourceDigest = c[0][0].sourceDigest;
        bytes memory sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(c, sig);
        c = one(entries3());
        c[0][1].sourceDigest = src(9);
        sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(c, sig);
        c = one(entries3());
        c[0][1].actorId = 0;
        sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(c, sig);
        c = one(entries3());
        c[0][1].gross = 0;
        sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(c, sig);
        c = one(entries3());
        c[0][0].sourceDigest = bytes32(0);
        sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(c, sig);
        c = grid(2, 2, 1, 1e6);
        c[1][0].sourceDigest = src(2);
        sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(c, sig);
    }

    function test_proposeSplit_signedTotalMustEqualTheEntries() public {
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SPLIT_KEY, vault.splitDigest(rootOf(vault, c), 500e6, 3, 1));
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(c, abi.encodePacked(r, s, v));
        (v, r, s) = vm.sign(SPLIT_KEY, vault.splitDigest(rootOf(vault, c), 600e6, 2, 1));
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(c, abi.encodePacked(r, s, v));
    }

    function test_proposeSplit_consumedSource_reverts() public {
        commitAward(src(2), 9, 1e6);
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        bytes memory sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.DuplicateAward.selector);
        vault.proposeSplit(c, sig);
    }

    function test_proposeSplit_chunkLimits() public {
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = grid(11, 1, 1, 1e6);
        bytes memory sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(c, sig);
        c = grid(1, 51, 1, 1e6);
        sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(c, sig);
        c = new PrizeVault.PrizeAward[][](0);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(c, "");
        c = grid(2, 1, 1, 1e6);
        c[1] = new PrizeVault.PrizeAward[](0);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(c, "");
    }

    function test_commitSplitChunk_beforeReview_reverts() public {
        afterWindow();
        propose(one(entries3()), 1);
        vm.warp(block.timestamp + 72 hours - 1);
        PrizeVault.PrizeAward[] memory e = entries3();
        vm.expectRevert(PrizeVault.SplitPending.selector);
        vault.commitSplitChunk(0, e);
    }

    function test_commitSplitChunk_afterReview_recordsEveryAward() public {
        afterWindow();
        propose(one(entries3()), 1);
        vm.warp(block.timestamp + 72 hours);
        vault.commitSplitChunk(0, entries3());
        require(vault.reservedPrincipal() == 600e6 - 12e6, "principal");
        require(vault.reservedFees() == 12e6, "fees");
        require(vault.freeBalance() == 10_000e6 - 600e6, "free");
        (uint64 actor, uint128 gross,,,,) = vault.awards(vault.awardId(src(2)));
        require(actor == 2 && gross == 200e6, "award");
        (,,,,, bool objected, bool committed) = vault.split();
        require(!objected && committed, "state");
    }

    function test_commitSplitChunk_mismatchedEntries_reverts() public {
        afterWindow();
        propose(one(entries3()), 1);
        vm.warp(block.timestamp + 72 hours);
        PrizeVault.PrizeAward[] memory e = entries3();
        e[1].gross = 201e6;
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitSplitChunk(0, e);
        PrizeVault.PrizeAward[] memory two = new PrizeVault.PrizeAward[](2);
        two[0] = e[0];
        two[1] = e[1];
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitSplitChunk(0, two);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitSplitChunk(1, entries3());
    }

    function test_commitSplitChunk_eachChunkOnceAndCommittedWhenAllAre() public {
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = grid(3, 2, 1, 10e6);
        propose(c, 1);
        require(vault.splitChunkRoot(1) == vault.awardRoot(c[1]), "chunk root");
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.splitChunkRoot(3);
        vm.warp(block.timestamp + 72 hours);
        vault.commitSplitChunk(2, c[2]);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitSplitChunk(2, c[2]);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitSplitChunk(0, c[1]);
        vault.commitSplitChunk(0, c[0]);
        (uint8 chunks, uint16 done, bool voided) = vault.splitChunks();
        require(chunks == 3 && done == 5 && !voided, "mask");
        (,,,,,, bool committed) = vault.split();
        require(!committed, "not yet");
        vault.commitSplitChunk(1, c[1]);
        (,,,,,, committed) = vault.split();
        require(committed, "committed");
        require(vault.freeBalance() == 10_000e6 - 60e6, "free");
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitSplitChunk(1, c[1]);
    }

    function test_commitSplitChunk_fullSplitOf500InTenChunks_gas() public {
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = grid(10, 50, 1, 10e6);
        bytes memory sig = attest(SPLIT_KEY, c, 1);
        uint256 g = gasleft();
        vault.proposeSplit(c, sig);
        emit log_named_uint("proposeSplit 10 x 50 gas", g - gasleft());
        vm.warp(block.timestamp + 72 hours);
        for (uint256 i; i < 10; ++i) {
            g = gasleft();
            vault.commitSplitChunk(i, c[i]);
            uint256 used = g - gasleft();
            if (i == 0) emit log_named_uint("commitSplitChunk 50 entries gas", used);
            require(used < 8_000_000, "chunk under 8M");
        }
        (,,,,,, bool committed) = vault.split();
        require(committed && vault.freeBalance() == 5_000e6, "all committed");
    }

    function test_objectSplit_blocksCommit() public {
        afterWindow();
        propose(one(entries3()), 1);
        vm.prank(sponsor);
        vault.objectSplit();
        vm.warp(block.timestamp + 72 hours);
        PrizeVault.PrizeAward[] memory e = entries3();
        vm.expectRevert(PrizeVault.SplitObjected.selector);
        vault.commitSplitChunk(0, e);
    }

    function test_objectSplit_allowsReplacementProposal() public {
        afterWindow();
        propose(one(entries3()), 1);
        vm.prank(sponsor);
        vault.objectSplit();
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        c[0][0].gross = 50e6;
        propose(c, 2);
        vm.warp(block.timestamp + 72 hours);
        commitAll(c);
        (,,, uint32 round,,,) = vault.split();
        require(round == 2, "round");
    }

    function test_objectSplit_secondTime_reverts() public {
        afterWindow();
        propose(one(entries3()), 1);
        vm.prank(sponsor);
        vault.objectSplit();
        propose(one(entries3()), 2);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.ObjectionUsed.selector);
        vault.objectSplit();
    }

    function test_objectSplit_afterReview_reverts() public {
        afterWindow();
        propose(one(entries3()), 1);
        vm.warp(block.timestamp + 72 hours);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.WindowClosed.selector);
        vault.objectSplit();
    }

    function test_objectSplit_notOwner_reverts() public {
        afterWindow();
        propose(one(entries3()), 1);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.objectSplit();
    }

    function test_proposeSplit_afterCommit_reverts() public {
        afterWindow();
        propose(one(entries3()), 1);
        vm.warp(block.timestamp + 72 hours);
        commitAll(one(entries3()));
        PrizeVault.PrizeAward[][] memory c = grid(1, 1, 10, 1e6);
        bytes memory sig = attest(SPLIT_KEY, c, 2);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(c, sig);
    }
}
