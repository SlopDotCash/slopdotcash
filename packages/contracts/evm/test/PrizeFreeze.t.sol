// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {AwardRule, PrizeFactory, PrizeVault} from "../src/PrizeVault.sol";
import {PrizeVaultHarness} from "./PrizeBinding.t.sol";
import {PrizeSplitBase} from "./PrizeSplit.t.sol";

contract PrizeFreezeTest is PrizeSplitBase {
    constructor() {
        setUp();
    }

    function freeze() internal {
        vm.prank(registrar);
        factory.freeze();
    }

    function test_freeze_onlyRegistrarAndOnce() public {
        vm.prank(authority);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.freeze();
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.unfreeze();
        freeze();
        require(factory.frozen(), "frozen");
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        factory.freeze();
        vm.prank(splitSigner);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        factory.unfreeze();
        vm.prank(registrar);
        factory.unfreeze();
        require(!factory.frozen(), "unfrozen");
    }

    function test_unfreeze_refusedWhileEitherRotationIsPending() public {
        freeze();
        vm.startPrank(registrar);
        factory.proposeSplitSigner(address(0x5157));
        vm.expectRevert(PrizeFactory.RotationPending.selector);
        factory.unfreeze();
        factory.cancelSplitSignerRotation();
        factory.proposeIdentityAuthority(address(0x1D));
        vm.expectRevert(PrizeFactory.RotationPending.selector);
        factory.unfreeze();
        vm.stopPrank();
        vm.warp(block.timestamp + 7 days);
        factory.executeIdentityAuthorityRotation();
        vm.prank(registrar);
        factory.unfreeze();
    }

    function test_freeze_stopsBindingsSplitsAndPayments() public {
        uint64 v = bindAs(ALICE);
        bytes32 id = commitAward(src(100), ALICE, 100e6);
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        bytes memory sig = attest(SPLIT_KEY, c, 1);
        freeze();
        (, uint64 current,,,) = vault.bindings(ALICE);
        vm.prank(authority);
        vm.expectRevert(PrizeVault.Frozen.selector);
        vault.bindDestination(ALICE, wallet(), current, keccak256("claim"), uint64(block.timestamp) + 1, "");
        vm.expectRevert(PrizeVault.Frozen.selector);
        vault.proposeSplit(c, sig);
        vm.expectRevert(PrizeVault.Frozen.selector);
        vault.pay(id, v);
        vm.prank(registrar);
        factory.unfreeze();
        vault.proposeSplit(c, sig);
        vm.warp(block.timestamp + 72 hours);
        freeze();
        vm.expectRevert(PrizeVault.Frozen.selector);
        vault.commitSplitChunk(0, c[0]);
        vm.prank(registrar);
        factory.unfreeze();
        vault.commitSplitChunk(0, c[0]);
        vault.pay(id, v);
    }

    function test_freeze_stopsPicks() public {
        vm.prank(sponsor);
        PrizeVault picks = PrizeVault(
            factory.createPrize(
                keccak256("picks"), address(usdc), windowStart, windowEnd, payoutDeadline, AwardRule.SponsorPicks, 1
            )
        );
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[] memory e = entries3();
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SPLIT_KEY, picks.picksDigest(picks.awardRoot(e), 600e6, 3, 1));
        freeze();
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.Frozen.selector);
        picks.commitPicks(e, 1, abi.encodePacked(r, s, v));
    }

    function test_freeze_leavesDepositsObjectionsWithdrawalsReclaimsAndFees() public {
        vm.prank(address(factory.deployer()));
        PrizeVaultHarness other = new PrizeVaultHarness(
            factory, keccak256("o"), usdc, sponsor, windowStart, windowEnd, payoutDeadline, AwardRule.Split, 1
        );
        usdc.mint(depositor, 1e6);
        uint64 v = bindAs(ALICE);
        bytes32 paid = commitAward(src(100), ALICE, 100e6);
        bytes32 unpaid = commitAward(src(101), 7, 100e6);
        vm.warp(block.timestamp + BINDING_DELAY);
        vault.pay(paid, v);
        freeze();
        vm.startPrank(depositor);
        usdc.approve(address(other), 1e6);
        other.deposit(1e6);
        vm.stopPrank();
        vault.claimFees();
        vm.prank(registrar);
        factory.unfreeze();
        vm.warp(windowEnd);
        propose(one(entries3()), 1);
        freeze();
        vm.prank(sponsor);
        vault.objectSplit();
        vm.warp(windowEnd + 90 days);
        require(vault.withdrawableNow(), "backstop runs while frozen");
        vm.prank(sponsor);
        vault.withdrawUnused(1_000e6);
        vm.warp(block.timestamp + 365 days);
        vm.prank(sponsor);
        vault.reclaimAward(unpaid);
        require(other.freeBalance() == 1e6 && vault.reclaimed(unpaid), "kept working");
    }

    function test_freeze_stopsACompromisedSplitSignerDrain() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[][] memory bad = grid(1, 1, 666, 10_000e6);
        propose(bad, 1);
        vm.prank(sponsor);
        vault.objectSplit();
        bad[0][0].sourceDigest = src(667);
        propose(bad, 2);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.ObjectionUsed.selector);
        vault.objectSplit();
        freeze();
        vm.warp(block.timestamp + 72 hours);
        vm.expectRevert(PrizeVault.Frozen.selector);
        vault.commitSplitChunk(0, bad[0]);
        vm.prank(registrar);
        factory.proposeSplitSigner(address(0x5157));
        vm.warp(windowEnd + 90 days);
        vm.expectRevert(PrizeVault.Frozen.selector);
        vault.commitSplitChunk(0, bad[0]);
        vm.prank(sponsor);
        vault.withdrawUnused(10_000e6);
        require(usdc.balanceOf(sponsor) == 9_800e6, "pot back to the sponsor, not the attacker");
    }

    function test_voidSplit_stolenSignerSplitVoidedAndReplacedAfterRotation() public {
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[][] memory bad = grid(1, 1, 666, 10_000e6);
        propose(bad, 1);
        freeze();
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.voidSplit();
        vm.prank(registrar);
        vault.voidSplit();
        vm.warp(block.timestamp + 72 hours);
        vm.prank(registrar);
        factory.unfreeze();
        vm.expectRevert(PrizeVault.VoidedSplit.selector);
        vault.commitSplitChunk(0, bad[0]);
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.objectSplit();
        freeze();
        uint256 nextKey = 0x5158;
        vm.prank(registrar);
        factory.proposeSplitSigner(vm.addr(nextKey));
        vm.warp(block.timestamp + 7 days);
        factory.executeSplitSignerRotation();
        vm.prank(registrar);
        factory.unfreeze();
        PrizeVault.PrizeAward[][] memory good = grid(2, 1, 1, 0);
        good[0][0] = PrizeVault.PrizeAward(ALICE, 600e6, src(1));
        good[1][0] = PrizeVault.PrizeAward(7, 400e6, src(2));
        bytes memory oldSig = attest(SPLIT_KEY, good, 2);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(good, oldSig);
        vault.proposeSplit(good, attest(nextKey, good, 2));
        require(!vault.objectionUsed(), "objection still the sponsor's");
        vm.warp(block.timestamp + 72 hours);
        commitAll(good);
        (,,, uint32 round,,, bool committed) = vault.split();
        require(round == 2 && committed, "round 2 committed");
        uint64 aliceVersion = bindAs(ALICE);
        uint64 otherVersion = bindTo(7, EVIL_KEY + 2);
        vm.warp(block.timestamp + BINDING_DELAY);
        vault.pay(vault.awardId(src(1)), aliceVersion);
        vault.pay(vault.awardId(src(2)), otherVersion);
        require(usdc.balanceOf(wallet()) == 588e6 && usdc.balanceOf(vm.addr(EVIL_KEY + 2)) == 392e6, "paid");
        require(usdc.balanceOf(vm.addr(0x666)) == 0, "attacker paid nothing");
    }

    function test_voidSplit_onlyWhileFrozenAndBeforeAnyChunkCommits() public {
        vm.warp(windowEnd);
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.voidSplit();
        PrizeVault.PrizeAward[][] memory c = grid(2, 1, 1, 100e6);
        propose(c, 1);
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.voidSplit();
        vm.warp(block.timestamp + 72 hours);
        vault.commitSplitChunk(0, c[0]);
        freeze();
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.voidSplit();
        vm.prank(registrar);
        factory.unfreeze();
        vault.commitSplitChunk(1, c[1]);
        freeze();
        vm.prank(registrar);
        vm.expectRevert(PrizeVault.InvalidInput.selector);
        vault.voidSplit();
    }

    function test_voidSplit_doesNotOpenTheLock() public {
        vm.warp(windowEnd);
        propose(grid(1, 1, 1, 100e6), 1);
        freeze();
        vm.prank(registrar);
        vault.voidSplit();
        vm.warp(payoutDeadline);
        require(!vault.withdrawableNow(), "still locked");
        vm.prank(sponsor);
        vm.expectRevert(PrizeVault.Locked.selector);
        vault.withdrawUnused(1e6);
    }

    function test_splitSigner_cannotBindAndIdentityAuthorityCannotAttest() public {
        uint64 expiresAt = uint64(block.timestamp) + 1 days;
        vm.prank(splitSigner);
        vm.expectRevert(PrizeVault.Unauthorized.selector);
        vault.bindDestination(ALICE, wallet(), 0, keccak256("claim"), expiresAt, "");
        vm.warp(windowEnd);
        PrizeVault.PrizeAward[][] memory c = one(entries3());
        bytes memory sig = attest(AUTHORITY_KEY, c, 1);
        vm.expectRevert(PrizeVault.InvalidAttestation.selector);
        vault.proposeSplit(c, sig);
    }
}
