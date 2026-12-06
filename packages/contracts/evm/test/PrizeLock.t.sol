// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {PrizeVault} from "../src/PrizeVault.sol";
import {PrizeBindingBase} from "./PrizeBinding.t.sol";

contract PrizeLockTest is PrizeBindingBase {
    constructor() {
        setUp();
    }

    function entries2() internal pure returns (PrizeVault.PrizeAward[] memory e) {
        e = new PrizeVault.PrizeAward[](2);
        e[0] = PrizeVault.PrizeAward(1, 100e6, keccak256("s1"));
        e[1] = PrizeVault.PrizeAward(2, 200e6, keccak256("s2"));
    }

    function proposeAt(PrizeVault.PrizeAward[] memory e, uint32 round) internal {
        bytes32 root = vault.awardRoot(e);
        uint128 total = 300e6;
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(AUTHORITY_KEY, vault.splitDigest(root, total, uint32(e.length), round));
        vault.proposeSplit(root, total, uint32(e.length), abi.encodePacked(r, s, v));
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

    function test_withdraw_afterDeadline_noSplit_pays98Percent() public {
        vm.warp(payoutDeadline);
        withdraw(1000e6);
        require(usdc.balanceOf(sponsor) == 980e6, "net");
        require(vault.accruedFees() == 20e6 && vault.totalWithdrawalFees() == 20e6, "fee");
        require(vault.totalGrossWithdrawn() == 1000e6 && vault.freeBalance() == 9000e6, "acct");
    }

    function test_withdraw_overFree_reverts() public {
        vm.warp(payoutDeadline);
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

    function test_withdraw_objectedSplit_allowedAfterDeadline() public {
        vm.warp(windowEnd);
        proposeAt(entries2(), 1);
        vm.prank(sponsor);
        vault.objectSplit();
        vm.warp(payoutDeadline);
        require(vault.withdrawableNow(), "open");
        withdraw(100e6);
    }

    function test_withdraw_committedSplit_leftoverAfterDeadline() public {
        vm.warp(windowEnd);
        proposeAt(entries2(), 1);
        vm.warp(block.timestamp + 72 hours);
        vault.commitSplit(entries2());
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

    function test_proposeSplit_afterBackstop_reverts() public {
        vm.warp(windowEnd + 90 days);
        bytes32 root = vault.awardRoot(entries2());
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(AUTHORITY_KEY, vault.splitDigest(root, 300e6, 2, 1));
        vm.expectRevert(PrizeVault.WindowClosed.selector);
        vault.proposeSplit(root, 300e6, 2, abi.encodePacked(r, s, v));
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
