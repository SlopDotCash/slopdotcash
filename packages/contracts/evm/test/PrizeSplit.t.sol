// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AwardRule, PrizeVault} from "../src/PrizeVault.sol";
import {PrizeBindingBase, PrizeVaultHarness} from "./PrizeBinding.t.sol";
import {PrizeBase} from "./PrizeVault.t.sol";

contract PrizeSplitTest is PrizeBindingBase {
    constructor() {
        setUp();
    }

    function entries3() internal pure returns (PrizeVault.PrizeAward[] memory e) {
        e = new PrizeVault.PrizeAward[](3);
        e[0] = PrizeVault.PrizeAward(1, 100e6, keccak256("s1"));
        e[1] = PrizeVault.PrizeAward(2, 200e6, keccak256("s2"));
        e[2] = PrizeVault.PrizeAward(3, 300e6, keccak256("s3"));
    }

    function attest(uint256 key, bytes32 root, uint128 total, uint32 count, uint32 round)
        internal
        view
        returns (bytes memory)
    {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, vault.splitDigest(root, total, count, round));
        return abi.encodePacked(r, s, v);
    }

    function propose(PrizeVault.PrizeAward[] memory e, uint128 total, uint32 round) internal {
        bytes32 root = vault.awardRoot(e);
        vault.proposeSplit(root, total, uint32(e.length), attest(AUTHORITY_KEY, root, total, uint32(e.length), round));
    }

    function afterWindow() internal {
        vm.warp(windowEnd);
    }

    function test_proposeSplit_beforeWindowEnd_reverts() public {
        PrizeVault.PrizeAward[] memory e = entries3();
        bytes32 root = vault.awardRoot(e);
        bytes memory sig = attest(AUTHORITY_KEY, root, 600e6, 3, 1);
        vm.expectRevert(PrizeVault.TooEarly.selector);
        vault.proposeSplit(root, 600e6, 3, sig);
    }

    function test_proposeSplit_wrongSigner_reverts() public {
        afterWindow();
        PrizeVault.PrizeAward[] memory e = entries3();
        bytes32 root = vault.awardRoot(e);
        bytes memory sig = attest(0xBAD, root, 600e6, 3, 1);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(root, 600e6, 3, sig);
    }

    function test_proposeSplit_wrongRound_reverts() public {
        afterWindow();
        PrizeVault.PrizeAward[] memory e = entries3();
        bytes32 root = vault.awardRoot(e);
        bytes memory sig = attest(AUTHORITY_KEY, root, 600e6, 3, 2);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(root, 600e6, 3, sig);
    }

    function test_proposeSplit_onPicksPot_reverts() public {
        vm.prank(address(factory));
        PrizeVaultHarness picks = new PrizeVaultHarness(
            keccak256("p2"), usdc, sponsor, windowStart, windowEnd, payoutDeadline, AwardRule.SponsorPicks, 1000e6
        );
        afterWindow();
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        picks.proposeSplit(keccak256("r"), 1, 1, "");
    }

    function test_proposeSplit_totalAboveFree_reverts() public {
        afterWindow();
        PrizeVault.PrizeAward[] memory e = entries3();
        bytes32 root = vault.awardRoot(e);
        bytes memory sig = attest(AUTHORITY_KEY, root, 10_001e6, 3, 1);
        vm.expectRevert(PrizeVault.InsufficientFreeBalance.selector);
        vault.proposeSplit(root, 10_001e6, 3, sig);
    }

    function test_proposeSplit_whilePending_reverts() public {
        afterWindow();
        propose(entries3(), 600e6, 1);
        PrizeVault.PrizeAward[] memory e = entries3();
        bytes32 root = vault.awardRoot(e);
        bytes memory sig = attest(AUTHORITY_KEY, root, 600e6, 3, 2);
        vm.expectRevert(PrizeVault.SplitPending.selector);
        vault.proposeSplit(root, 600e6, 3, sig);
    }

    function test_commitSplit_beforeReview_reverts() public {
        afterWindow();
        propose(entries3(), 600e6, 1);
        vm.warp(block.timestamp + 72 hours - 1);
        PrizeVault.PrizeAward[] memory e = entries3();
        vm.expectRevert(PrizeVault.SplitPending.selector);
        vault.commitSplit(e);
    }

    function test_commitSplit_afterReview_recordsEveryAward() public {
        afterWindow();
        propose(entries3(), 600e6, 1);
        vm.warp(block.timestamp + 72 hours);
        vault.commitSplit(entries3());
        require(vault.reservedPrincipal() == 600e6 - 12e6, "principal");
        require(vault.reservedFees() == 12e6, "fees");
        require(vault.freeBalance() == 10_000e6 - 600e6, "free");
        (uint64 actor, uint128 gross,,,,) = vault.awards(vault.awardId(keccak256("s2")));
        require(actor == 2 && gross == 200e6, "award");
        (,,,,, bool objected, bool committed) = vault.split();
        require(!objected && committed, "state");
    }

    function test_commitSplit_mismatchedEntries_reverts() public {
        afterWindow();
        propose(entries3(), 600e6, 1);
        vm.warp(block.timestamp + 72 hours);
        PrizeVault.PrizeAward[] memory e = entries3();
        e[1].gross = 201e6;
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitSplit(e);
        PrizeVault.PrizeAward[] memory two = new PrizeVault.PrizeAward[](2);
        two[0] = e[0];
        two[1] = e[1];
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitSplit(two);
    }

    function test_commitSplit_totalMismatchWithValidRoot_reverts() public {
        afterWindow();
        PrizeVault.PrizeAward[] memory e = entries3();
        bytes32 root = vault.awardRoot(e);
        vault.proposeSplit(root, 500e6, 3, attest(AUTHORITY_KEY, root, 500e6, 3, 1));
        vm.warp(block.timestamp + 72 hours);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitSplit(e);
        (,,,,,, bool committed) = vault.split();
        require(!committed, "rolled back");
    }

    function test_commitSplit_201Entries_reverts() public {
        afterWindow();
        PrizeVault.PrizeAward[] memory e = new PrizeVault.PrizeAward[](201);
        for (uint256 i; i < 201; ++i) {
            e[i] = PrizeVault.PrizeAward(uint64(i + 1), 1e6, keccak256(abi.encode(i)));
        }
        bytes32 root = vault.awardRoot(e);
        bytes memory sig = attest(AUTHORITY_KEY, root, 201e6, 201, 1);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(root, 201e6, 201, sig);
        vm.warp(block.timestamp + 72 hours);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitSplit(e);
    }

    function test_commitSplit_200Entries_succeeds() public {
        afterWindow();
        PrizeVault.PrizeAward[] memory e = new PrizeVault.PrizeAward[](200);
        for (uint256 i; i < 200; ++i) {
            e[i] = PrizeVault.PrizeAward(uint64(i + 1), 1e6, keccak256(abi.encode(i)));
        }
        propose(e, 200e6, 1);
        vm.warp(block.timestamp + 72 hours);
        vault.commitSplit(e);
        require(vault.freeBalance() == 10_000e6 - 200e6, "free");
    }

    function test_commitSplit_duplicateSource_reverts() public {
        afterWindow();
        PrizeVault.PrizeAward[] memory e = entries3();
        e[2].sourceDigest = e[0].sourceDigest;
        propose(e, 600e6, 1);
        vm.warp(block.timestamp + 72 hours);
        vm.expectRevert(PrizeVault.DuplicateAward.selector);
        vault.commitSplit(e);
    }

    function test_objectSplit_blocksCommit() public {
        afterWindow();
        propose(entries3(), 600e6, 1);
        vm.prank(sponsor);
        vault.objectSplit();
        vm.warp(block.timestamp + 72 hours);
        PrizeVault.PrizeAward[] memory e = entries3();
        vm.expectRevert(PrizeVault.SplitObjected.selector);
        vault.commitSplit(e);
    }

    function test_objectSplit_allowsReplacementProposal() public {
        afterWindow();
        propose(entries3(), 600e6, 1);
        vm.prank(sponsor);
        vault.objectSplit();
        PrizeVault.PrizeAward[] memory e = entries3();
        e[0].gross = 50e6;
        propose(e, 550e6, 2);
        vm.warp(block.timestamp + 72 hours);
        vault.commitSplit(e);
        (,,, uint32 round,,,) = vault.split();
        require(round == 2, "round");
    }

    function test_objectSplit_secondTime_reverts() public {
        afterWindow();
        propose(entries3(), 600e6, 1);
        vm.prank(sponsor);
        vault.objectSplit();
        propose(entries3(), 600e6, 2);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.ObjectionUsed.selector);
        vault.objectSplit();
    }

    function test_objectSplit_afterReview_reverts() public {
        afterWindow();
        propose(entries3(), 600e6, 1);
        vm.warp(block.timestamp + 72 hours);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.WindowClosed.selector);
        vault.objectSplit();
    }

    function test_objectSplit_notOwner_reverts() public {
        afterWindow();
        propose(entries3(), 600e6, 1);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.objectSplit();
    }

    function test_commitSplit_twice_reverts() public {
        afterWindow();
        propose(entries3(), 600e6, 1);
        vm.warp(block.timestamp + 72 hours);
        vault.commitSplit(entries3());
        PrizeVault.PrizeAward[] memory e = entries3();
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitSplit(e);
    }

    function test_proposeSplit_afterCommit_reverts() public {
        afterWindow();
        propose(entries3(), 600e6, 1);
        vm.warp(block.timestamp + 72 hours);
        vault.commitSplit(entries3());
        PrizeVault.PrizeAward[] memory e = entries3();
        bytes32 root = vault.awardRoot(e);
        bytes memory sig = attest(AUTHORITY_KEY, root, 100e6, 3, 2);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.proposeSplit(root, 100e6, 3, sig);
    }
}
