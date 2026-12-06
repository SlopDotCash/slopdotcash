// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AwardRule, PrizeVault} from "../src/PrizeVault.sol";
import {PrizeVaultHarness} from "./PrizeBinding.t.sol";
import {PrizeSplitBase} from "./PrizeSplit.t.sol";

contract PrizeLockTest is PrizeSplitBase {
    constructor() {
        setUp();
    }

    function entries2() internal pure returns (PrizeVault.PrizeAward[][] memory c) {
        c = grid(1, 2, 1, 0);
        c[0][0].gross = 100e6;
        c[0][1].gross = 200e6;
    }

    function proposeAt(PrizeVault.PrizeAward[][] memory c, uint32 round) internal {
        propose(c, round);
    }

    function withdraw(uint128 gross) internal {
        vm.prank(sponsor);
        vault.withdrawUnused(gross);
    }

    function test_withdraw_duringWindow_reverts() public {
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.Locked.selector);
        vault.withdrawUnused(1e6);
    }

    function test_withdraw_beforeDeadline_reverts() public {
        vm.warp(payoutDeadline - 1);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.Locked.selector);
        vault.withdrawUnused(1e6);
    }

    function picksVault() internal returns (PrizeVaultHarness picks) {
        vm.prank(address(factory.deployer()));
        picks = new PrizeVaultHarness(
            factory, keccak256("p"), usdc, sponsor, windowStart, windowEnd, payoutDeadline, AwardRule.SponsorPicks, 1
        );
        usdc.mint(depositor, 10_000e6);
        vm.prank(depositor);
        usdc.approve(address(picks), 10_000e6);
        vm.prank(depositor);
        picks.deposit(10_000e6);
    }

    function test_withdraw_picksPotAfterDeadline_pays98Percent() public {
        PrizeVaultHarness picks = picksVault();
        vm.warp(payoutDeadline - 1);
        require(!picks.withdrawableNow(), "locked");
        vm.warp(payoutDeadline);
        vm.prank(sponsor);
        picks.withdrawUnused(1000e6);
        require(usdc.balanceOf(sponsor) == 980e6, "net");
        require(picks.accruedFees() == 20e6 && picks.totalWithdrawalFees() == 20e6, "fee");
        require(picks.totalGrossWithdrawn() == 1000e6 && picks.freeBalance() == 9000e6, "acct");
    }

    function test_withdraw_splitPotWithNoProposalStaysLockedUntilBackstop() public {
        vm.warp(payoutDeadline);
        require(!vault.withdrawableNow(), "held");
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.Locked.selector);
        vault.withdrawUnused(10_000e6);
        vm.warp(windowEnd + 90 days);
        withdraw(10_000e6);
        require(usdc.balanceOf(sponsor) == 9_800e6, "backstop");
    }

    function test_withdraw_overFree_reverts() public {
        vm.warp(windowEnd + 90 days);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InsufficientFreeBalance.selector);
        vault.withdrawUnused(10_001e6);
    }

    function test_withdraw_pendingSplit_holdsPastDeadline() public {
        vm.warp(windowEnd);
        proposeAt(entries2(), 1);
        vm.warp(payoutDeadline);
        require(!vault.withdrawableNow(), "held");
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.Locked.selector);
        vault.withdrawUnused(1e6);
    }

    function test_withdraw_objectedSplit_staysLockedUntilBackstop() public {
        vm.warp(windowEnd);
        proposeAt(entries2(), 1);
        vm.prank(sponsor);
        vault.objectSplit();
        vm.warp(payoutDeadline);
        require(!vault.withdrawableNow(), "held");
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.Locked.selector);
        vault.withdrawUnused(100e6);
        vm.warp(windowEnd + 90 days);
        withdraw(100e6);
    }

    function test_withdraw_objectingALateProposalDoesNotReleasePot() public {
        vm.warp(payoutDeadline - 1 hours);
        PrizeVault.PrizeAward[][] memory c = grid(1, 1, 1, 10_000e6);
        propose(c, 1);
        vm.warp(payoutDeadline);
        vm.startPrank(sponsor);
        vault.objectSplit();
        vm.expectRevert(PrizeVault.Locked.selector);
        vault.withdrawUnused(10_000e6);
        vm.stopPrank();
        c[0][0].sourceDigest = src(2);
        propose(c, 2);
        vm.warp(block.timestamp + 72 hours);
        commitAll(c);
        require(usdc.balanceOf(sponsor) == 0 && vault.freeBalance() == 0, "pot kept for the split");
    }

    function test_withdraw_partlyCommittedSplitStaysLocked() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[][] memory c = grid(2, 1, 1, 100e6);
        propose(c, 1);
        vm.warp(payoutDeadline);
        vault.commitSplitChunk(0, c[0]);
        require(!vault.withdrawableNow(), "held");
        vault.commitSplitChunk(1, c[1]);
        require(vault.withdrawableNow(), "open");
    }

    function test_withdraw_committedSplit_leftoverAfterDeadline() public {
        vm.warp(windowEnd);
        proposeAt(entries2(), 1);
        vm.warp(block.timestamp + 72 hours);
        commitAll(entries2());
        vm.warp(payoutDeadline);
        withdraw(9700e6);
        require(vault.freeBalance() == 0, "free");
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InsufficientFreeBalance.selector);
        vault.withdrawUnused(1);
        require(vault.reservedPrincipal() == 294e6, "reserved kept");
    }

    function test_withdraw_backstopReleasesPendingSplit() public {
        vm.warp(windowEnd);
        proposeAt(entries2(), 1);
        vm.warp(windowEnd + 90 days - 1);
        require(!vault.withdrawableNow(), "before");
        vm.warp(windowEnd + 90 days);
        require(vault.withdrawableNow(), "after");
        withdraw(1000e6);
    }

    function test_proposeSplit_inLastReviewBeforeBackstop_reverts() public {
        PrizeVault.PrizeAward[][] memory c = entries2();
        bytes memory sig = attest(SPLIT_KEY, c, 1);
        vm.warp(windowEnd + 90 days - 72 hours);
        vm.expectRevert(PrizeVault.WindowClosed.selector);
        vault.proposeSplit(c, sig);
        vm.warp(windowEnd + 90 days);
        vm.expectRevert(PrizeVault.WindowClosed.selector);
        vault.proposeSplit(c, sig);
    }

    function test_proposeSplit_lastAcceptedProposalCommitsBeforeBackstop() public {
        vm.warp(windowEnd + 90 days - 72 hours - 1);
        propose(entries2(), 1);
        vm.warp(block.timestamp + 72 hours);
        require(!vault.withdrawableNow(), "still locked");
        commitAll(entries2());
        require(vault.reservedPrincipal() == 294e6, "committed before the backstop");
    }

    function test_withdraw_notOwner_reverts() public {
        vm.warp(payoutDeadline);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.withdrawUnused(1e6);
    }

    function test_reclaimAward_before365Days_reverts() public {
        bytes32 id = commitAward(keccak256("a"), ALICE, 100e6);
        vm.warp(block.timestamp + 365 days - 1);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.TooEarly.selector);
        vault.reclaimAward(id);
    }

    function test_reclaimAward_after365Days_returnsToFree() public {
        bytes32 id = commitAward(keccak256("a"), ALICE, 100e6);
        vm.warp(block.timestamp + 365 days);
        vm.prank(sponsor);
        vault.reclaimAward(id);
        require(vault.reservedPrincipal() == 0 && vault.reservedFees() == 0, "released");
        require(vault.freeBalance() == 10_000e6, "free");
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.reclaimAward(id);
        vm.expectRevert(PrizeVault.DuplicateAward.selector);
        vault.commitForTest(keccak256("a"), ALICE, 100e6);
    }

    function test_reclaimAward_notOwnerOrUnknown_reverts() public {
        bytes32 id = commitAward(keccak256("a"), ALICE, 100e6);
        vm.warp(block.timestamp + 365 days);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.reclaimAward(id);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.reclaimAward(keccak256("none"));
    }

    function test_reclaimAward_paidAward_reverts() public {
        bytes32 id = commitAward(keccak256("a"), ALICE, 100e6);
        uint64 version = bindAs(ALICE);
        vm.warp(block.timestamp + 365 days);
        vault.pay(id, version);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.reclaimAward(id);
    }

    function test_pay_afterReclaim_reverts() public {
        bytes32 id = commitAward(keccak256("a"), ALICE, 100e6);
        uint64 version = bindAs(ALICE);
        vm.warp(block.timestamp + 365 days);
        vm.prank(sponsor);
        vault.reclaimAward(id);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.pay(id, version);
    }
}
