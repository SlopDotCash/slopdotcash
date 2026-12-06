// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {PrizeVault} from "../src/PrizeVault.sol";
import {PrizeBindingBase} from "./PrizeBinding.t.sol";

/// @dev Regressions for the final whole-branch review (6 December 2026).
contract PrizeFinalFixesTest is PrizeBindingBase {
    constructor() {
        setUp();
    }

    // I-1: after the sponsor cancels an actor's active binding, each pending replacement has no live binding behind
    // it, so cancelling it counts toward the cap. The fourth cancel is refused and the award pays.
    function test_cancelPendingWithoutLivePrior_countsTowardTheCap() public {
        vm.warp(payoutDeadline);
        bytes32 id = commitAward(keccak256("legit"), ALICE, 500e6);
        uint64 v = bindAs(ALICE);
        vm.prank(sponsor);
        vault.cancelBinding(ALICE, v);
        for (uint256 i = 1; i < vault.MAX_CANCELS_BETWEEN_PAYMENTS(); i++) {
            v = bindAs(ALICE);
            vm.warp(block.timestamp + 2 days);
            vm.prank(sponsor);
            vault.cancelBinding(ALICE, v);
        }
        assert(vault.cancelCount(ALICE) == vault.MAX_CANCELS_BETWEEN_PAYMENTS());
        v = bindAs(ALICE);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.CancelLimit.selector);
        vault.cancelBinding(ALICE, v);
        vm.warp(block.timestamp + vault.REBIND_DELAY());
        vault.pay(id, v);
        assert(usdc.balanceOf(wallet()) == 490e6);
    }

    // I-1: a pending replacement with a live binding behind it is still cancelled for free.
    function test_cancelPendingWithLivePrior_isFree() public {
        bindAs(ALICE);
        for (uint256 i; i < 5; i++) {
            uint64 v = bindTo(ALICE, EVIL_KEY);
            vm.prank(sponsor);
            vault.cancelBinding(ALICE, v);
        }
        assert(vault.cancelCount(ALICE) == 0);
    }
}
