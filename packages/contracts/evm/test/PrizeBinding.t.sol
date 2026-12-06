// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "../src/ProjectEscrow.sol";
import {AwardRule, PrizeFactory, PrizeVault} from "../src/PrizeVault.sol";
import {PrizeBase, PrizeVm} from "./PrizeVault.t.sol";

contract PrizeVaultHarness is PrizeVault {
    constructor(
        PrizeFactory factory_,
        bytes32 prizeId_,
        IERC20 token_,
        address owner_,
        uint64 windowStart_,
        uint64 windowEnd_,
        uint64 payoutDeadline_,
        AwardRule rule_,
        uint128 statedAmount_
    ) PrizeVault(factory_, prizeId_, token_, owner_, windowStart_, windowEnd_, payoutDeadline_, rule_, statedAmount_) {}

    function commitForTest(bytes32 sourceDigest, uint64 actorId, uint128 gross) external {
        _commit(sourceDigest, actorId, gross);
    }
}

abstract contract PrizeBindingBase is PrizeBase {
    uint256 internal constant WALLET_KEY = 0xB0B;
    uint256 internal constant EVIL_KEY = 0xE11;
    uint64 internal constant ALICE = 4242;
    address internal relayer = address(0xAE1);
    PrizeVaultHarness internal vault;

    function setUp() public virtual override {
        super.setUp();
        vm.prank(address(factory.deployer()));
        vault = new PrizeVaultHarness(
            factory, PRIZE_ID, usdc, sponsor, windowStart, windowEnd, payoutDeadline, AwardRule.Split, 1000e6
        );
        usdc.mint(depositor, 10_000e6);
        vm.prank(depositor);
        usdc.approve(address(vault), 10_000e6);
        vm.prank(depositor);
        vault.deposit(10_000e6);
    }

    function wallet() internal pure returns (address) {
        return vm.addr(WALLET_KEY);
    }

    function bindAs(uint64 actor) internal returns (uint64 version) {
        return bindTo(actor, WALLET_KEY);
    }

    function bindTo(uint64 actor, uint256 walletKey) internal returns (uint64 version) {
        (, uint64 current,,,) = vault.bindings(actor);
        uint64 expiresAt = uint64(block.timestamp) + 1 days;
        bytes32 claim = keccak256("claim");
        address dest = vm.addr(walletKey);
        bytes32 digest = vault.bindingDigest(actor, dest, current, claim, expiresAt);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(walletKey, digest);
        vm.prank(authority);
        vault.bindDestination(actor, dest, current, claim, expiresAt, abi.encodePacked(r, s, v));
        return current + 1;
    }

    function commitAward(bytes32 src, uint64 actor, uint128 gross) internal returns (bytes32) {
        vault.commitForTest(src, actor, gross);
        return vault.awardId(src);
    }
}

contract PrizeBindingTest is PrizeBindingBase {
    function test_commit_reservesPrincipalAndFee() public {
        bytes32 id = commitAward(keccak256("a"), ALICE, 100e6);
        (uint64 actor, uint128 gross, uint128 fee,,,) = vault.awards(id);
        assert(actor == ALICE && gross == 100e6 && fee == 2e6);
        assert(vault.reservedPrincipal() == 98e6 && vault.reservedFees() == 2e6);
        assert(vault.freeBalance() == 9_900e6);
    }

    function test_commit_refusesDuplicateAndZeroAndOverdraw() public {
        commitAward(keccak256("a"), ALICE, 100e6);
        vm.expectRevert(PrizeVault.DuplicateAward.selector);
        vault.commitForTest(keccak256("a"), 7, 1e6);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitForTest(keccak256("b"), 0, 1e6);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitForTest(keccak256("b"), ALICE, 0);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.commitForTest(bytes32(0), ALICE, 1e6);
        vm.expectRevert(PrizeVault.InsufficientFreeBalance.selector);
        vault.commitForTest(keccak256("c"), ALICE, 9_901e6);
    }

    function test_bind_requiresIdentityAuthority() public {
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.bindDestination(ALICE, wallet(), 0, keccak256("claim"), uint64(block.timestamp) + 1, "");
    }

    function test_bind_requiresWalletSignature() public {
        uint64 expiresAt = uint64(block.timestamp) + 1 days;
        bytes32 digest = vault.bindingDigest(ALICE, wallet(), 0, keccak256("claim"), expiresAt);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xBAD, digest);
        vm.prank(authority);
        vm.expectRevert(PrizeVault.InvalidWalletSignature.selector);
        vault.bindDestination(ALICE, wallet(), 0, keccak256("claim"), expiresAt, abi.encodePacked(r, s, v));
    }

    function test_bind_staleVersionAndExpiryRefuse() public {
        bindAs(ALICE);
        uint64 expiresAt = uint64(block.timestamp) + 1 days;
        vm.prank(authority);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.bindDestination(ALICE, wallet(), 0, keccak256("claim"), expiresAt, "");
        vm.prank(authority);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.bindDestination(ALICE, wallet(), 1, keccak256("claim"), uint64(block.timestamp) - 1, "");
    }

    function test_pay_waitsBindingDelayThenSendsNetAndAccruesFee() public {
        uint64 v = bindAs(ALICE);
        bytes32 id = commitAward(keccak256("a"), ALICE, 100e6);
        vm.prank(relayer);
        vm.expectRevert(PrizeVault.AwardPending.selector);
        vault.pay(id, v);
        vm.warp(block.timestamp + BINDING_DELAY);
        vm.prank(relayer);
        vault.pay(id, v);
        assert(usdc.balanceOf(wallet()) == 98e6);
        assert(vault.reservedPrincipal() == 0 && vault.reservedFees() == 0);
        assert(vault.totalPaid() == 98e6 && vault.totalPayoutFees() == 2e6 && vault.accruedFees() == 2e6);
        vm.prank(relayer);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.pay(id, v);
    }

    function test_pay_staleOrMissingBindingRefuses() public {
        bytes32 id = commitAward(keccak256("a"), ALICE, 100e6);
        vm.warp(block.timestamp + BINDING_DELAY);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.pay(id, 0);
        uint64 v = bindAs(ALICE);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.pay(id, v + 1);
    }

    function test_claimFees_sendsToFactoryRecipient() public {
        uint64 v = bindAs(ALICE);
        bytes32 id = commitAward(keccak256("a"), ALICE, 100e6);
        vm.warp(block.timestamp + BINDING_DELAY);
        vault.pay(id, v);
        vault.claimFees();
        assert(usdc.balanceOf(feeRecipient) == 2e6 && vault.accruedFees() == 0);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.claimFees();
    }

    function test_cancelBinding_refusedBeforePayoutDeadline() public {
        uint64 v = bindAs(ALICE);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.Locked.selector);
        vault.cancelBinding(ALICE, v);
    }

    function test_cancelBinding_allowedAfterPayoutDeadlineInsideWindow() public {
        vm.warp(payoutDeadline);
        uint64 v = bindAs(ALICE);
        vm.prank(sponsor);
        vault.cancelBinding(ALICE, v);
        (address dest, uint64 ver) = vault.payableBinding(ALICE);
        assert(dest == address(0) && ver == 0);
    }

    function test_cancelBinding_onlyOwnerAndLimited() public {
        vm.warp(payoutDeadline);
        uint64 v = bindAs(ALICE);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.cancelBinding(ALICE, v);
        for (uint8 i = 0; i < 3; i++) {
            vm.prank(sponsor);
            vault.cancelBinding(ALICE, v);
            v = bindAs(ALICE);
            vm.warp(block.timestamp + 3 days);
        }
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.CancelLimit.selector);
        vault.cancelBinding(ALICE, v);
    }

    function test_rebind_compromisedAuthorityCannotRedirectCommittedAward() public {
        bytes32 id = commitAward(keccak256("legit"), ALICE, 500e6);
        uint64 good = bindAs(ALICE);
        uint64 evil = bindTo(ALICE, EVIL_KEY);
        (address dest, uint64 ver) = vault.payableBinding(ALICE);
        assert(dest == wallet() && ver == good);
        vm.warp(block.timestamp + BINDING_DELAY);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.pay(id, evil);
        vm.prank(sponsor);
        vault.cancelBinding(ALICE, evil);
        vm.warp(block.timestamp + 3 days);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.pay(id, evil);
        vault.pay(id, good);
        assert(usdc.balanceOf(wallet()) == 490e6 && usdc.balanceOf(vm.addr(EVIL_KEY)) == 0);
    }

    function test_rebind_firstBindingImmediateReplacementAfterThreeDays() public {
        uint64 first = bindAs(ALICE);
        (, uint64 ver) = vault.payableBinding(ALICE);
        assert(ver == first);
        (,,, uint64 firstActivates,) = vault.bindings(ALICE);
        assert(firstActivates == block.timestamp);
        uint64 second = bindTo(ALICE, EVIL_KEY);
        (,,, uint64 activatesAt,) = vault.bindings(ALICE);
        assert(activatesAt == block.timestamp + 3 days);
        (, uint64 priorVersion,,,) = vault.priorBindings(ALICE);
        assert(priorVersion == first);
        vm.warp(block.timestamp + 3 days - 1);
        (, ver) = vault.payableBinding(ALICE);
        assert(ver == first);
        vm.warp(block.timestamp + 1);
        (address dest, uint64 v2) = vault.payableBinding(ALICE);
        assert(dest == vm.addr(EVIL_KEY) && v2 == second);
    }

    function test_rebind_replacingAPendingReplacementKeepsTheActiveBinding() public {
        uint64 first = bindAs(ALICE);
        bindTo(ALICE, EVIL_KEY);
        vm.warp(block.timestamp + 1 days);
        uint64 third = bindTo(ALICE, EVIL_KEY + 1);
        (, uint64 ver) = vault.payableBinding(ALICE);
        assert(ver == first);
        vm.warp(block.timestamp + 3 days);
        (, ver) = vault.payableBinding(ALICE);
        assert(ver == third);
    }

    function test_rebind_ownerCancelsPendingReplacementDuringLock() public {
        uint64 first = bindAs(ALICE);
        uint64 second = bindTo(ALICE, EVIL_KEY);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.cancelBinding(ALICE, second);
        vm.prank(sponsor);
        vault.cancelBinding(ALICE, second);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.cancelBinding(ALICE, second);
        vm.warp(block.timestamp + 30 days);
        (address dest, uint64 ver) = vault.payableBinding(ALICE);
        assert(dest == wallet() && ver == first);
        assert(vault.cancelCount(ALICE) == 0);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.cancelBinding(ALICE, first);
        uint64 third = bindAs(ALICE);
        assert(third == 3);
        vm.warp(block.timestamp + 3 days);
        (, ver) = vault.payableBinding(ALICE);
        assert(ver == third);
    }

    function test_rebind_afterCancelledActiveBindingWaitsAndPaysNothingMeanwhile() public {
        vm.warp(payoutDeadline);
        uint64 first = bindAs(ALICE);
        vm.prank(sponsor);
        vault.cancelBinding(ALICE, first);
        uint64 second = bindAs(ALICE);
        (, uint64 ver) = vault.payableBinding(ALICE);
        assert(ver == 0);
        vm.warp(block.timestamp + 3 days);
        (, ver) = vault.payableBinding(ALICE);
        assert(ver == second);
    }

    function test_cancelBinding_refusedOutsideWindow() public {
        vm.warp(payoutDeadline);
        uint64 v = bindAs(ALICE);
        vm.warp(block.timestamp + BINDING_DELAY);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.cancelBinding(ALICE, v);
    }
}
