// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "../src/ProjectEscrow.sol";
import {AwardRule, PrizeFactory, PrizeVault} from "../src/PrizeVault.sol";
import {PrizeVaultHarness} from "./PrizeBinding.t.sol";
import {PrizeSplitBase} from "./PrizeSplit.t.sol";

/// @dev Regressions for the final whole-branch review (6 December 2026).
contract PrizeFinalFixesTest is PrizeSplitBase {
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

    event BindingVoided(uint64 indexed actorId, uint64 version);

    function freezeVoidRotateUnfreeze(uint64 actor) internal {
        vm.prank(registrar);
        factory.freeze();
        vm.prank(registrar);
        vault.voidBinding(actor);
        vm.prank(registrar);
        factory.proposeIdentityAuthority(address(0xA2));
        vm.warp(block.timestamp + 7 days);
        factory.executeIdentityAuthorityRotation();
        vm.prank(registrar);
        factory.unfreeze();
        authority = address(0xA2);
    }

    // I-2 (a): a first binding planted by a stolen identity key is voided during the freeze and never pays.
    function test_voidBinding_plantedFirstBindingNeverPays() public {
        uint64 evil = bindTo(ALICE, EVIL_KEY);
        freezeVoidRotateUnfreeze(ALICE);
        bytes32 id = commitAward(keccak256("legit"), ALICE, 500e6);
        vm.warp(block.timestamp + BINDING_DELAY);
        (, uint64 ver) = vault.payableBinding(ALICE);
        assert(ver == 0);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.pay(id, evil);
        uint64 honest = bindAs(ALICE);
        vm.warp(block.timestamp + vault.REBIND_DELAY());
        vault.pay(id, honest);
        assert(usdc.balanceOf(wallet()) == 490e6 && usdc.balanceOf(vm.addr(EVIL_KEY)) == 0);
    }

    // I-2 (b): a replacement queued before the freeze is voided with the binding it replaced; the actor binds again.
    function test_voidBinding_pendingReplacementQueuedBeforeFreezeNeverPays() public {
        bindAs(ALICE);
        bytes32 id = commitAward(keccak256("legit"), ALICE, 500e6);
        uint64 evil = bindTo(ALICE, EVIL_KEY);
        freezeVoidRotateUnfreeze(ALICE);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.pay(id, evil);
        (, uint64 ver) = vault.payableBinding(ALICE);
        assert(ver == 0);
        (,, uint128 fee,,, bool paid) = vault.awards(id);
        assert(!paid && fee == 10e6 && vault.reservedPrincipal() == 490e6);
        uint64 honest = bindAs(ALICE);
        vm.warp(block.timestamp + vault.REBIND_DELAY());
        vault.pay(id, honest);
        assert(usdc.balanceOf(wallet()) == 490e6 && usdc.balanceOf(vm.addr(EVIL_KEY)) == 0);
    }

    function test_voidBinding_onlyRegistrarOnlyFrozenOnlyWhenSomethingIsBound() public {
        uint64 v = bindAs(ALICE);
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.voidBinding(ALICE);
        vm.prank(registrar);
        factory.freeze();
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.voidBinding(ALICE);
        vm.prank(authority);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.voidBinding(ALICE);
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.voidBinding(ALICE + 1);
        vm.expectEmit(true, false, false, true, address(vault));
        emit BindingVoided(ALICE, v);
        vm.prank(registrar);
        vault.voidBinding(ALICE);
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.voidBinding(ALICE);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidBinding.selector);
        vault.cancelBinding(ALICE, v);
    }

    // I-3: the registrar moves in two steps with the same 7-day notice as the other keys.
    function test_registrarTransfer_twoStepsWithNotice() public {
        address next = address(0x4E7);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.proposeRegistrar(next);
        vm.startPrank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeRegistrar(address(0));
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeRegistrar(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeRegistrar(authority);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeRegistrar(splitSigner);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeRegistrar(feeRecipient);
        vm.expectRevert(PrizeFactory.NoRotationPending.selector);
        factory.cancelRegistrarTransfer();
        factory.proposeRegistrar(next);
        vm.expectRevert(PrizeFactory.RotationPending.selector);
        factory.proposeRegistrar(address(0x4E8));
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeIdentityAuthority(next);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.proposeSplitSigner(next);
        vm.stopPrank();
        assert(factory.pendingRegistrar() == next);
        assert(factory.registrarEffectiveAt() == block.timestamp + 7 days);
        vm.prank(next);
        vm.expectRevert(PrizeVault.RotationNotReady.selector);
        factory.acceptRegistrar();
        vm.warp(block.timestamp + 7 days);
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.acceptRegistrar();
        vm.prank(next);
        factory.acceptRegistrar();
        assert(factory.registrar() == next && factory.pendingRegistrar() == address(0));
        assert(factory.registrarEffectiveAt() == 0);
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.freeze();
        bindAs(ALICE);
        vm.prank(next);
        factory.freeze();
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.voidBinding(ALICE);
        vm.prank(next);
        vault.voidBinding(ALICE);
    }

    function test_registrarTransfer_cancelledByCurrentRegistrar() public {
        address next = address(0x4E7);
        vm.prank(registrar);
        factory.proposeRegistrar(next);
        vm.prank(next);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.cancelRegistrarTransfer();
        vm.prank(registrar);
        factory.cancelRegistrarTransfer();
        vm.warp(block.timestamp + 7 days);
        vm.prank(next);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.acceptRegistrar();
        assert(factory.registrar() == registrar);
    }

    // Minor: a prize whose window has already ended could never be funded and would use up the owner's ID.
    function test_createPrize_refusesAWindowThatHasEnded() public {
        vm.startPrank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.createPrize(
            keccak256("late"),
            address(usdc),
            uint64(block.timestamp) - 1 days,
            uint64(block.timestamp),
            uint64(block.timestamp) + 30 days,
            AwardRule.Split,
            1
        );
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.createPrize(
            keccak256("late"),
            address(usdc),
            uint64(block.timestamp) - 2 days,
            uint64(block.timestamp) - 1,
            uint64(block.timestamp) + 30 days,
            AwardRule.Split,
            1
        );
        factory.createPrize(
            keccak256("late"),
            address(usdc),
            uint64(block.timestamp) - 1 days,
            uint64(block.timestamp) + 1,
            uint64(block.timestamp) + 30 days,
            AwardRule.Split,
            1
        );
        vm.stopPrank();
    }

    // Minor: a vault deployed directly against the real factory, outside its deployer, is refused.
    function test_directVaultDeployAgainstTheFactoryRefused() public {
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        new PrizeVault(
            factory,
            keccak256("direct"),
            IERC20(address(usdc)),
            sponsor,
            windowStart,
            windowEnd,
            payoutDeadline,
            AwardRule.Split,
            1
        );
    }

    uint256 internal constant SECP256K1_N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;

    // Coverage: a pending identity authority rotation lifts the cancel cap; nothing is counted meanwhile.
    function test_cancelCap_liftedWhileAnIdentityRotationIsPending() public {
        vm.warp(payoutDeadline);
        commitAward(keccak256("legit"), ALICE, 500e6);
        uint64 v = bindAs(ALICE);
        vm.prank(sponsor);
        vault.cancelBinding(ALICE, v);
        for (uint256 i = 1; i < vault.MAX_CANCELS_BETWEEN_PAYMENTS(); i++) {
            v = bindAs(ALICE);
            vm.prank(sponsor);
            vault.cancelBinding(ALICE, v);
        }
        v = bindAs(ALICE);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.CancelLimit.selector);
        vault.cancelBinding(ALICE, v);
        vm.prank(registrar);
        factory.proposeIdentityAuthority(address(0xA2));
        vm.prank(sponsor);
        vault.cancelBinding(ALICE, v);
        v = bindAs(ALICE);
        vm.warp(block.timestamp + vault.REBIND_DELAY());
        vm.prank(sponsor);
        vault.cancelBinding(ALICE, v);
        assert(vault.cancelCount(ALICE) == vault.MAX_CANCELS_BETWEEN_PAYMENTS());
    }

    // Coverage: a payment resets the actor's cancel count.
    function test_cancelCount_resetsOnPay() public {
        vm.warp(payoutDeadline);
        bytes32 id = commitAward(keccak256("legit"), ALICE, 500e6);
        uint64 v = bindAs(ALICE);
        vm.prank(sponsor);
        vault.cancelBinding(ALICE, v);
        v = bindAs(ALICE);
        vm.prank(sponsor);
        vault.cancelBinding(ALICE, v);
        assert(vault.cancelCount(ALICE) == 2);
        v = bindAs(ALICE);
        vm.warp(block.timestamp + vault.REBIND_DELAY());
        vault.pay(id, v);
        assert(vault.cancelCount(ALICE) == 0);
    }

    function signedBinding(uint64 actor)
        internal
        view
        returns (address dest, bytes32 claim, uint64 expiresAt, bytes32 digest)
    {
        dest = wallet();
        claim = keccak256("claim");
        expiresAt = uint64(block.timestamp) + 1 days;
        digest = vault.bindingDigest(actor, dest, 0, claim, expiresAt);
    }

    // Coverage: a high-s twin of a valid wallet signature, and a v other than 27 or 28, are refused.
    function test_bind_refusesHighSAndWrongV() public {
        (address dest, bytes32 claim, uint64 expiresAt, bytes32 digest) = signedBinding(ALICE);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(WALLET_KEY, digest);
        bytes32 highS = bytes32(SECP256K1_N - uint256(s));
        uint8 flipped = v == 27 ? 28 : 27;
        assert(ecrecover(digest, flipped, r, highS) == dest);
        vm.startPrank(authority);
        vm.expectRevert(PrizeVault.InvalidWalletSignature.selector);
        vault.bindDestination(ALICE, dest, 0, claim, expiresAt, abi.encodePacked(r, highS, flipped));
        vm.expectRevert(PrizeVault.InvalidWalletSignature.selector);
        vault.bindDestination(ALICE, dest, 0, claim, expiresAt, abi.encodePacked(r, s, v - 27));
        vm.expectRevert(PrizeVault.InvalidWalletSignature.selector);
        vault.bindDestination(ALICE, dest, 0, claim, expiresAt, abi.encodePacked(r, s, uint8(29)));
        vault.bindDestination(ALICE, dest, 0, claim, expiresAt, abi.encodePacked(r, s, v));
        vm.stopPrank();
    }

    // Coverage: the split signer's high-s twin is refused too.
    function test_proposeSplit_refusesHighSAttestation() public {
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        (uint128 total, uint32 count) = totals(c);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SPLIT_KEY, vault.splitDigest(rootOf(vault, c), total, count, 1));
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(c, abi.encodePacked(r, bytes32(SECP256K1_N - uint256(s)), v == 27 ? uint8(28) : uint8(27)));
        vault.proposeSplit(c, abi.encodePacked(r, s, v));
    }

    // Coverage: a split attestation signed for one vault is refused by another.
    function test_proposeSplit_crossVaultReplay_reverts() public {
        vm.prank(address(factory.deployer()));
        PrizeVaultHarness other = new PrizeVaultHarness(
            factory, keccak256("other"), usdc, sponsor, windowStart, windowEnd, payoutDeadline, AwardRule.Split, 1
        );
        usdc.mint(depositor, 1000e6);
        vm.startPrank(depositor);
        usdc.approve(address(other), 1000e6);
        other.deposit(1000e6);
        vm.stopPrank();
        afterWindow();
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        bytes memory sig = attest(SPLIT_KEY, c, 1);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        other.proposeSplit(c, sig);
        vault.proposeSplit(c, sig);
    }
}
