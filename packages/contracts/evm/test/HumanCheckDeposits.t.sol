// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {HumanCheckDeposits} from "../src/HumanCheckDeposits.sol";
import {HumanCheckToken} from "./HumanCheckToken.sol";

interface HumanCheckVm {
    function prank(address) external;
    function warp(uint256) external;
    function expectRevert(bytes4) external;
    function expectRevert(bytes calldata) external;
    function expectEmit(bool, bool, bool, bool, address) external;
    function addr(uint256) external pure returns (address);
    function getNonce(address) external view returns (uint64);
    function computeCreateAddress(address, uint256) external pure returns (address);
    function sign(uint256, bytes32) external pure returns (uint8, bytes32, bytes32);
}

abstract contract HumanCheckDepositsBase {
    HumanCheckVm internal constant vm = HumanCheckVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address internal constant OWNER = address(0xA11CE);
    address internal constant RESOLVER = address(0x5E501);
    address internal constant FEE_WALLET = address(0xFEE0);
    address internal constant CHECKER = address(0xC4EC);
    address internal constant OTHER_CHECKER = address(0xC4ED);
    address internal constant STRANGER = address(0xBAD);
    address internal constant PAYEE = address(0xBA7EE);
    uint256 internal constant REQUESTER_KEY = 0xA11CE5EC;
    uint256 internal constant START = 1_796_947_200;
    bytes32 internal constant CHECK = keccak256("check one");
    bytes32 internal constant REPORT = keccak256("report");
    bytes32 internal constant REASON = keccak256("reason");
    uint128 internal constant FEE = 10_000_000;

    HumanCheckDeposits internal box;
    HumanCheckToken internal usd;
    address internal requester;

    function setUp() public virtual {
        vm.warp(START);
        requester = vm.addr(REQUESTER_KEY);
        usd = new HumanCheckToken();
        box = new HumanCheckDeposits(address(usd), FEE_WALLET, OWNER, RESOLVER);
        vm.prank(OWNER);
        box.setDepositsPaused(false);
        fund(requester, 1_000e6);
        fund(STRANGER, 1_000e6);
    }

    function fund(address who, uint256 amount) internal {
        usd.mint(who, amount);
        vm.prank(who);
        usd.approve(address(box), type(uint256).max);
    }

    function openCheck(uint128 amount, uint16 shareBps) internal returns (bytes32 id) {
        vm.prank(requester);
        id = box.deposit(CHECK, amount, shareBps);
    }

    function assigned() internal returns (bytes32 id) {
        id = openCheck(FEE, 8500);
        vm.prank(requester);
        box.assignChecker(id, CHECKER);
    }

    function delivered() internal returns (bytes32 id) {
        id = assigned();
        vm.prank(CHECKER);
        box.deliver(id, REPORT);
    }

    function disputed() internal returns (bytes32 id) {
        id = delivered();
        vm.prank(requester);
        box.dispute(id, REASON);
    }

    function stateOf(bytes32 id) internal view returns (HumanCheckDeposits.State) {
        return box.deposits(id).state;
    }

    function wrongState(bytes32 id, HumanCheckDeposits.State state) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(HumanCheckDeposits.WrongState.selector, id, state);
    }

    function accounted() internal view {
        require(
            usd.balanceOf(address(box)) == box.heldTotal() + box.creditTotal() + box.feeOwed(),
            "balance equals held, credited and owed"
        );
    }
}

contract HumanCheckDepositsTest is HumanCheckDepositsBase {
    event Deposited(
        bytes32 indexed id, bytes32 indexed checkId, address indexed requester, uint128 amount, uint16 shareBps
    );
    event Released(bytes32 indexed id, uint256 checkerAmount, uint256 platformAmount);
    event Resolved(bytes32 indexed id, bool refund, uint256 checkerAmount, uint256 platformAmount);
    event Credited(bytes32 indexed id, address indexed payee, uint256 amount);
    event FeeOwed(bytes32 indexed id, uint256 amount);

    // spec/contracts/humanCheckDeposits.md, "Deployment fixes the token and fee wallet, names a resolver apart from the owner, and starts with deposits paused"
    function test_DeploysPausedWithFixedTokenFeeWalletAndSeparateResolver() public {
        HumanCheckDeposits fresh = new HumanCheckDeposits(address(usd), FEE_WALLET, OWNER, RESOLVER);
        require(fresh.token() == address(usd) && fresh.feeWallet() == FEE_WALLET, "immutables");
        require(fresh.owner() == OWNER && fresh.resolver() == RESOLVER && fresh.pendingOwner() == address(0), "roles");
        require(fresh.depositsPaused(), "starts paused");
        require(fresh.heldTotal() == 0 && fresh.creditTotal() == 0 && fresh.feeOwed() == 0, "empty");
        vm.prank(requester);
        usd.approve(address(fresh), FEE);
        vm.prank(requester);
        vm.expectRevert(HumanCheckDeposits.DepositsArePaused.selector);
        fresh.deposit(CHECK, FEE, 8500);
    }

    function test_DeployRefusesMissingOrSharedRoles() public {
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        new HumanCheckDeposits(address(0), FEE_WALLET, OWNER, RESOLVER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        new HumanCheckDeposits(address(0x1234), FEE_WALLET, OWNER, RESOLVER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        new HumanCheckDeposits(address(usd), address(0), OWNER, RESOLVER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        new HumanCheckDeposits(address(usd), FEE_WALLET, address(0), RESOLVER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        new HumanCheckDeposits(address(usd), FEE_WALLET, OWNER, address(0));
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        new HumanCheckDeposits(address(usd), FEE_WALLET, OWNER, OWNER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        new HumanCheckDeposits(address(usd), OWNER, OWNER, RESOLVER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        new HumanCheckDeposits(address(usd), RESOLVER, OWNER, RESOLVER);
        address selfAsFeeWallet = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        new HumanCheckDeposits(address(usd), selfAsFeeWallet, OWNER, RESOLVER);
        address selfAsOwner = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        new HumanCheckDeposits(address(usd), FEE_WALLET, selfAsOwner, RESOLVER);
        address selfAsResolver = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        new HumanCheckDeposits(address(usd), FEE_WALLET, OWNER, selfAsResolver);
    }

    // spec/contracts/humanCheckDeposits.md, "Only the owner pauses and unpauses new deposits, rotates the resolver and hands over ownership, and none of these moves a deposit"
    function test_OnlyOwnerPausesAndPauseLeavesEveryExitOpen() public {
        vm.prank(STRANGER);
        vm.expectRevert(HumanCheckDeposits.NotOwner.selector);
        box.setDepositsPaused(true);
        vm.prank(RESOLVER);
        vm.expectRevert(HumanCheckDeposits.NotOwner.selector);
        box.setDepositsPaused(true);

        bytes32 toRevoke = openCheck(FEE, 8500);
        vm.prank(STRANGER);
        bytes32 toCollect = box.deposit(CHECK, FEE, 8000);
        vm.prank(STRANGER);
        box.assignChecker(toCollect, CHECKER);
        vm.prank(OWNER);
        box.setDepositsPaused(true);
        uint256 balance = usd.balanceOf(address(box));
        require(balance == 2 * FEE, "owner moved nothing");

        vm.prank(requester);
        vm.expectRevert(HumanCheckDeposits.DepositsArePaused.selector);
        box.deposit(keccak256("check two"), FEE, 8500);

        vm.prank(requester);
        box.revoke(toRevoke);
        vm.prank(CHECKER);
        box.deliver(toCollect, REPORT);
        vm.warp(START + 72 hours);
        box.collect(toCollect);
        require(stateOf(toRevoke) == HumanCheckDeposits.State.Revoked, "revoked while paused");
        require(stateOf(toCollect) == HumanCheckDeposits.State.Collected, "collected while paused");
        accounted();
    }

    function test_OwnerRotatesResolverAndHandsOverOwnershipWithinTheRoleRules() public {
        vm.prank(STRANGER);
        vm.expectRevert(HumanCheckDeposits.NotOwner.selector);
        box.setResolver(STRANGER);
        vm.prank(OWNER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.setResolver(address(0));
        vm.prank(OWNER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.setResolver(OWNER);
        vm.prank(OWNER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.setResolver(FEE_WALLET);
        vm.prank(OWNER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.setResolver(address(box));
        vm.prank(OWNER);
        box.transferOwnership(address(0xA11CF));
        vm.prank(OWNER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.setResolver(address(0xA11CF));
        vm.prank(OWNER);
        box.setResolver(address(0x5E502));
        require(box.resolver() == address(0x5E502), "rotated");

        vm.prank(OWNER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.transferOwnership(address(0x5E502));
        vm.prank(OWNER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.transferOwnership(FEE_WALLET);
        vm.prank(STRANGER);
        vm.expectRevert(HumanCheckDeposits.NotPendingOwner.selector);
        box.acceptOwnership();
        vm.prank(address(0xA11CF));
        box.acceptOwnership();
        require(box.owner() == address(0xA11CF) && box.pendingOwner() == address(0), "handed over");
    }

    function test_ResolverNeverBecomesOwnerEvenIfPendingBeforeRotation() public {
        vm.prank(OWNER);
        box.transferOwnership(address(0x5E502));
        vm.prank(OWNER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.setResolver(address(0x5E502));
        vm.prank(RESOLVER);
        vm.expectRevert(HumanCheckDeposits.NotPendingOwner.selector);
        box.acceptOwnership();
    }

    // spec/contracts/humanCheckDeposits.md, "A deposit is the requester's exact amount within the fee and share bounds, and only while deposits are unpaused"
    function test_DepositRecordsTheRequesterUnderItsOwnIdentifier() public {
        bytes32 expectedId = keccak256(abi.encode(requester, CHECK));
        vm.expectEmit(true, true, true, true, address(box));
        emit Deposited(expectedId, CHECK, requester, FEE, 8500);
        bytes32 id = openCheck(FEE, 8500);
        require(id == expectedId && id == box.depositIdOf(requester, CHECK), "identifier");
        HumanCheckDeposits.Deposit memory record = box.deposits(id);
        require(record.requester == requester && record.checkId == CHECK, "requester and check");
        require(record.amount == FEE && record.shareBps == 8500 && record.openedAt == START, "amount, share, time");
        require(record.state == HumanCheckDeposits.State.Open && record.checker == address(0), "open");
        require(box.heldTotal() == FEE && usd.balanceOf(address(box)) == FEE, "held");
    }

    function test_StrangerWithTheSameCheckIdNeitherTakesNorUsesUpTheRequesterDeposit() public {
        vm.prank(STRANGER);
        bytes32 strangers = box.deposit(CHECK, FEE, 8500);
        bytes32 own = openCheck(FEE, 8500);
        require(strangers != own, "separate identifiers");
        require(box.deposits(own).requester == requester, "requester keeps control");
        vm.prank(STRANGER);
        vm.expectRevert(HumanCheckDeposits.NotRequester.selector);
        box.revoke(own);
        vm.prank(requester);
        vm.expectRevert(wrongState(own, HumanCheckDeposits.State.Open));
        box.deposit(CHECK, FEE, 8500);
    }

    function test_DepositRefusesAmountsAndSharesOutsideTheBounds() public {
        bytes32[6] memory ids = [bytes32("a"), "b", "c", "d", "e", "f"];
        vm.prank(requester);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.deposit(ids[0], 999_999, 8500);
        vm.prank(requester);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.deposit(ids[0], 500_000_001, 8500);
        vm.prank(requester);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.deposit(ids[0], FEE, 7999);
        vm.prank(requester);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.deposit(ids[0], FEE, 8501);
        vm.prank(requester);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.deposit(bytes32(0), FEE, 8500);
        vm.prank(requester);
        box.deposit(ids[1], 1_000_000, 8000);
        vm.prank(requester);
        box.deposit(ids[2], 500_000_000, 8500);
        require(box.heldTotal() == 501_000_000, "bounds inclusive");
    }

    function test_DepositRefusesInexactDelivery() public {
        usd.setMode(1);
        vm.prank(requester);
        vm.expectRevert(HumanCheckDeposits.TransferFailed.selector);
        box.deposit(CHECK, FEE, 8500);
    }

    function test_DepositWithPermitWorksAndACopiedPermitCannotBlockIt() public {
        vm.prank(requester);
        usd.approve(address(box), 0);
        uint256 deadline = START + 1 hours;
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(REQUESTER_KEY, usd.permitDigest(requester, address(box), FEE, 0, deadline));
        vm.prank(requester);
        bytes32 first = box.depositWithPermit(CHECK, FEE, 8500, deadline, v, r, s);
        require(stateOf(first) == HumanCheckDeposits.State.Open, "permit deposit");

        (v, r, s) = vm.sign(REQUESTER_KEY, usd.permitDigest(requester, address(box), FEE, 1, deadline));
        vm.prank(STRANGER);
        usd.permit(requester, address(box), FEE, deadline, v, r, s);
        vm.prank(requester);
        bytes32 second = box.depositWithPermit(keccak256("check two"), FEE, 8500, deadline, v, r, s);
        require(stateOf(second) == HumanCheckDeposits.State.Open, "front-run permit still deposits");

        vm.prank(requester);
        vm.expectRevert(HumanCheckDeposits.TransferFailed.selector);
        box.depositWithPermit(keccak256("check three"), FEE, 8500, deadline, v, r, s);
        accounted();
    }

    // spec/contracts/humanCheckDeposits.md, "Before delivery the requester assigns a checker and may revoke at once for the whole fee"
    function test_OnlyTheRequesterAssignsAnEligibleChecker() public {
        bytes32 id = openCheck(FEE, 8500);
        vm.prank(STRANGER);
        vm.expectRevert(HumanCheckDeposits.NotRequester.selector);
        box.assignChecker(id, CHECKER);
        address[5] memory refused = [address(0), address(box), requester, FEE_WALLET, RESOLVER];
        for (uint256 i = 0; i < refused.length; i++) {
            vm.prank(requester);
            vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
            box.assignChecker(id, refused[i]);
        }
        vm.prank(requester);
        box.assignChecker(id, CHECKER);
        HumanCheckDeposits.Deposit memory record = box.deposits(id);
        require(record.checker == CHECKER && record.assignedAt == START, "assigned");
        vm.prank(requester);
        vm.expectRevert(wrongState(id, HumanCheckDeposits.State.Assigned));
        box.assignChecker(id, OTHER_CHECKER);
    }

    function test_RequesterRevokesTheWholeFeeBeforeDeliveryOnly() public {
        vm.prank(requester);
        bytes32 open = box.deposit(keccak256("revoked"), FEE, 8500);
        vm.prank(STRANGER);
        vm.expectRevert(HumanCheckDeposits.NotRequester.selector);
        box.revoke(open);
        uint256 before = usd.balanceOf(requester);
        vm.prank(requester);
        box.revoke(open);
        require(usd.balanceOf(requester) == before + FEE, "open revoke refunds");

        vm.warp(START + 1);
        vm.prank(requester);
        bytes32 again = box.deposit(keccak256("check two"), FEE, 8500);
        vm.prank(requester);
        box.assignChecker(again, CHECKER);
        vm.prank(requester);
        box.revoke(again);
        require(stateOf(again) == HumanCheckDeposits.State.Revoked, "assigned revoke refunds");

        bytes32 done = delivered();
        vm.prank(requester);
        vm.expectRevert(wrongState(done, HumanCheckDeposits.State.Delivered));
        box.revoke(done);
        accounted();
    }

    function test_AnyoneReopensALapsedAssignmentAndExpiresAnUnassignedDeposit() public {
        bytes32 id = assigned();
        vm.warp(START + 24 hours - 1);
        vm.expectRevert(abi.encodeWithSelector(HumanCheckDeposits.TooEarly.selector, uint64(START + 24 hours)));
        box.reopen(id);
        vm.prank(CHECKER);
        box.deliver(id, REPORT);
        require(stateOf(id) == HumanCheckDeposits.State.Delivered, "in time");

        vm.prank(requester);
        bytes32 lapsed = box.deposit(keccak256("check two"), FEE, 8500);
        vm.prank(requester);
        box.assignChecker(lapsed, CHECKER);
        vm.warp(START + 48 hours);
        vm.prank(CHECKER);
        vm.expectRevert(abi.encodeWithSelector(HumanCheckDeposits.TooLate.selector, uint64(START + 48 hours - 1)));
        box.deliver(lapsed, REPORT);
        vm.prank(STRANGER);
        box.reopen(lapsed);
        HumanCheckDeposits.Deposit memory record = box.deposits(lapsed);
        require(record.state == HumanCheckDeposits.State.Open && record.checker == address(0), "reopened");
        require(record.openedAt == START + 48 hours, "offer restarts");

        vm.warp(START + 96 hours - 1);
        vm.expectRevert(abi.encodeWithSelector(HumanCheckDeposits.TooEarly.selector, uint64(START + 96 hours)));
        box.expire(lapsed);
        vm.warp(START + 96 hours);
        uint256 before = usd.balanceOf(requester);
        vm.prank(STRANGER);
        box.expire(lapsed);
        require(usd.balanceOf(requester) == before + FEE, "expired to requester");
        require(stateOf(lapsed) == HumanCheckDeposits.State.Expired, "expired");
        accounted();
    }

    function test_OnlyTheAssignedCheckerDeliversANonEmptyReportInTime() public {
        bytes32 id = assigned();
        vm.prank(STRANGER);
        vm.expectRevert(HumanCheckDeposits.NotChecker.selector);
        box.deliver(id, REPORT);
        vm.prank(requester);
        vm.expectRevert(HumanCheckDeposits.NotChecker.selector);
        box.deliver(id, REPORT);
        vm.prank(CHECKER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.deliver(id, bytes32(0));
        vm.warp(START + 3 hours);
        vm.prank(CHECKER);
        box.deliver(id, REPORT);
        HumanCheckDeposits.Deposit memory record = box.deposits(id);
        require(record.reportDigest == REPORT && record.deliveredAt == START + 3 hours, "delivered");
    }

    // spec/contracts/humanCheckDeposits.md, "After delivery the requester releases or disputes within 72 hours, and with no dispute anyone collects the split"
    function test_ReleasePaysTheCheckerShareAndTheExactRemainderToTheFeeWallet() public {
        bytes32 id = delivered();
        vm.prank(STRANGER);
        vm.expectRevert(HumanCheckDeposits.NotRequester.selector);
        box.release(id);
        vm.expectEmit(true, true, true, true, address(box));
        emit Released(id, 8_500_000, 1_500_000);
        vm.prank(requester);
        box.release(id);
        require(usd.balanceOf(CHECKER) == 8_500_000 && usd.balanceOf(FEE_WALLET) == 1_500_000, "split");
        require(usd.balanceOf(address(box)) == 0 && box.heldTotal() == 0, "nothing left");
        vm.prank(requester);
        vm.expectRevert(wrongState(id, HumanCheckDeposits.State.Released));
        box.release(id);
    }

    function test_DisputeOnlyByTheRequesterWithAReasonBeforeTheWindowEnds() public {
        bytes32 id = delivered();
        vm.prank(CHECKER);
        vm.expectRevert(HumanCheckDeposits.NotRequester.selector);
        box.dispute(id, REASON);
        vm.prank(requester);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.dispute(id, bytes32(0));
        vm.warp(START + 72 hours);
        vm.prank(requester);
        vm.expectRevert(abi.encodeWithSelector(HumanCheckDeposits.TooLate.selector, uint64(START + 72 hours)));
        box.dispute(id, REASON);
        vm.warp(START + 72 hours - 1);
        vm.prank(requester);
        box.dispute(id, REASON);
        require(box.deposits(id).reasonDigest == REASON, "reason recorded");
        vm.warp(START + 30 days);
        vm.expectRevert(wrongState(id, HumanCheckDeposits.State.Disputed));
        box.collect(id);
        vm.prank(requester);
        vm.expectRevert(wrongState(id, HumanCheckDeposits.State.Disputed));
        box.release(id);
        vm.prank(requester);
        vm.expectRevert(wrongState(id, HumanCheckDeposits.State.Disputed));
        box.revoke(id);
    }

    function test_AnyoneCollectsTheSplitOnlyAfterAnUndisputedWindow() public {
        bytes32 id = delivered();
        vm.warp(START + 72 hours - 1);
        vm.expectRevert(abi.encodeWithSelector(HumanCheckDeposits.TooEarly.selector, uint64(START + 72 hours)));
        box.collect(id);
        vm.warp(START + 72 hours);
        vm.prank(STRANGER);
        box.collect(id);
        require(stateOf(id) == HumanCheckDeposits.State.Collected, "collected");
        require(usd.balanceOf(CHECKER) == 8_500_000 && usd.balanceOf(FEE_WALLET) == 1_500_000, "split");
        vm.prank(requester);
        vm.expectRevert(wrongState(id, HumanCheckDeposits.State.Collected));
        box.dispute(id, REASON);
    }

    // spec/contracts/humanCheckDeposits.md, "The resolver settles only a disputed deposit, and only to a whole refund or the fixed split"
    function test_ResolverRefundsADisputedDepositWhole() public {
        bytes32 id = disputed();
        uint256 before = usd.balanceOf(requester);
        vm.expectEmit(true, true, true, true, address(box));
        emit Resolved(id, true, 0, 0);
        vm.prank(RESOLVER);
        box.resolve(id, true);
        require(usd.balanceOf(requester) == before + FEE && usd.balanceOf(CHECKER) == 0, "refunded whole");
        require(stateOf(id) == HumanCheckDeposits.State.Refunded, "refunded");
        vm.prank(RESOLVER);
        vm.expectRevert(wrongState(id, HumanCheckDeposits.State.Refunded));
        box.resolve(id, false);
    }

    function test_ResolverPaysTheFixedSplitToTheAssignedCheckerAndFeeWallet() public {
        bytes32 id = disputed();
        vm.expectEmit(true, true, true, true, address(box));
        emit Resolved(id, false, 8_500_000, 1_500_000);
        vm.prank(RESOLVER);
        box.resolve(id, false);
        require(usd.balanceOf(CHECKER) == 8_500_000 && usd.balanceOf(FEE_WALLET) == 1_500_000, "split");
        require(stateOf(id) == HumanCheckDeposits.State.Split, "split state");
        accounted();
    }

    function test_OnlyTheResolverResolvesAndOnlyADisputedDeposit() public {
        bytes32 id = disputed();
        address[4] memory others = [OWNER, requester, CHECKER, STRANGER];
        for (uint256 i = 0; i < others.length; i++) {
            vm.prank(others[i]);
            vm.expectRevert(HumanCheckDeposits.NotResolver.selector);
            box.resolve(id, false);
        }
        vm.prank(requester);
        bytes32 open = box.deposit(keccak256("open"), FEE, 8500);
        vm.prank(requester);
        bytes32 toAssign = box.deposit(keccak256("assigned"), FEE, 8500);
        vm.prank(requester);
        box.assignChecker(toAssign, CHECKER);
        vm.prank(requester);
        bytes32 toDeliver = box.deposit(keccak256("delivered"), FEE, 8500);
        vm.prank(requester);
        box.assignChecker(toDeliver, CHECKER);
        vm.prank(CHECKER);
        box.deliver(toDeliver, REPORT);
        bytes32[4] memory notDisputed = [open, toAssign, toDeliver, keccak256("never")];
        for (uint256 i = 0; i < notDisputed.length; i++) {
            bytes memory refusal = wrongState(notDisputed[i], stateOf(notDisputed[i]));
            vm.prank(RESOLVER);
            vm.expectRevert(refusal);
            box.resolve(notDisputed[i], true);
            vm.prank(RESOLVER);
            vm.expectRevert(refusal);
            box.resolve(notDisputed[i], false);
        }
    }

    function test_ResolverHasNoOtherPower() public {
        bytes32 open = openCheck(FEE, 8500);
        vm.prank(RESOLVER);
        vm.expectRevert(HumanCheckDeposits.NotRequester.selector);
        box.assignChecker(open, RESOLVER);
        vm.prank(RESOLVER);
        vm.expectRevert(HumanCheckDeposits.NotRequester.selector);
        box.revoke(open);
        vm.warp(START + 1);
        vm.prank(requester);
        bytes32 id = box.deposit(keccak256("check two"), FEE, 8500);
        vm.prank(requester);
        box.assignChecker(id, CHECKER);
        vm.prank(RESOLVER);
        vm.expectRevert(HumanCheckDeposits.NotChecker.selector);
        box.deliver(id, REPORT);
        vm.prank(CHECKER);
        box.deliver(id, REPORT);
        vm.prank(RESOLVER);
        vm.expectRevert(HumanCheckDeposits.NotRequester.selector);
        box.release(id);
        vm.prank(RESOLVER);
        vm.expectRevert(HumanCheckDeposits.NotRequester.selector);
        box.dispute(id, REASON);
        vm.prank(RESOLVER);
        vm.expectRevert(HumanCheckDeposits.NotOwner.selector);
        box.setDepositsPaused(true);
        vm.prank(RESOLVER);
        vm.expectRevert(HumanCheckDeposits.NotOwner.selector);
        box.setResolver(address(0x5E502));
        vm.prank(RESOLVER);
        vm.expectRevert(HumanCheckDeposits.NotOwner.selector);
        box.transferOwnership(RESOLVER);
        vm.prank(RESOLVER);
        vm.expectRevert(HumanCheckDeposits.NothingOwed.selector);
        box.withdrawCredit(RESOLVER);
        require(usd.balanceOf(RESOLVER) == 0 && box.heldTotal() == 2 * FEE, "resolver moved nothing");
    }

    // spec/contracts/humanCheckDeposits.md, "A payout lands with its payee, or is credited to that payee when the token refuses it"
    function test_RefusedCheckerPayoutIsCreditedAndThePlatformShareStillLands() public {
        bytes32 id = delivered();
        usd.setBlocked(CHECKER, true);
        vm.expectEmit(true, true, true, true, address(box));
        emit Credited(id, CHECKER, 8_500_000);
        vm.prank(requester);
        box.release(id);
        require(usd.balanceOf(FEE_WALLET) == 1_500_000, "platform share independent");
        require(box.creditOf(CHECKER) == 8_500_000 && box.creditTotal() == 8_500_000, "checker credited");
        accounted();
        vm.prank(CHECKER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.withdrawCredit(address(box));
        vm.prank(CHECKER);
        vm.expectRevert(HumanCheckDeposits.InvalidInput.selector);
        box.withdrawCredit(address(0));
        vm.prank(CHECKER);
        box.withdrawCredit(PAYEE);
        require(usd.balanceOf(PAYEE) == 8_500_000 && box.creditOf(CHECKER) == 0, "withdrawn to payee");
        vm.prank(CHECKER);
        vm.expectRevert(HumanCheckDeposits.NothingOwed.selector);
        box.withdrawCredit(PAYEE);
        accounted();
    }

    function test_RefusedFeeWalletShareIsOwedAndSweptLaterWithoutBlockingTheChecker() public {
        bytes32 id = delivered();
        usd.setBlocked(FEE_WALLET, true);
        vm.expectEmit(true, true, true, true, address(box));
        emit FeeOwed(id, 1_500_000);
        vm.warp(START + 72 hours);
        box.collect(id);
        require(usd.balanceOf(CHECKER) == 8_500_000 && box.feeOwed() == 1_500_000, "checker paid, fee owed");
        accounted();
        vm.expectRevert(HumanCheckDeposits.TransferFailed.selector);
        box.sweepFees();
        usd.setBlocked(FEE_WALLET, false);
        vm.prank(STRANGER);
        box.sweepFees();
        require(usd.balanceOf(FEE_WALLET) == 1_500_000 && box.feeOwed() == 0, "swept to the fee wallet");
        vm.expectRevert(HumanCheckDeposits.NothingOwed.selector);
        box.sweepFees();
    }

    function test_RefusedRequesterRefundIsCreditedOnRevokeAndDisputeRefund() public {
        bytes32 open = openCheck(FEE, 8500);
        usd.setBlocked(requester, true);
        vm.prank(requester);
        box.revoke(open);
        require(box.creditOf(requester) == FEE, "revoke credited");
        usd.setBlocked(requester, false);
        vm.prank(requester);
        bytes32 id = box.deposit(keccak256("check two"), FEE, 8500);
        vm.prank(requester);
        box.assignChecker(id, CHECKER);
        vm.prank(CHECKER);
        box.deliver(id, REPORT);
        vm.prank(requester);
        box.dispute(id, REASON);
        usd.setBlocked(requester, true);
        vm.prank(RESOLVER);
        box.resolve(id, true);
        require(box.creditOf(requester) == 2 * FEE, "dispute refund credited");
        accounted();
        vm.prank(requester);
        box.withdrawCredit(PAYEE);
        require(usd.balanceOf(PAYEE) == 2 * FEE && box.creditTotal() == 0, "requester escapes to payee");
        accounted();
    }

    function test_TransferThatReportsFailureButMovesTokensRevertsTheWholeCall() public {
        bytes32 id = delivered();
        usd.setMode(2);
        vm.prank(requester);
        vm.expectRevert(abi.encodeWithSelector(HumanCheckDeposits.PayoutFailed.selector, id));
        box.release(id);
        usd.setMode(4);
        vm.prank(requester);
        vm.expectRevert(abi.encodeWithSelector(HumanCheckDeposits.PayoutFailed.selector, id));
        box.release(id);
        require(stateOf(id) == HumanCheckDeposits.State.Delivered, "unchanged");
    }

    function test_StarvedPayoutRevertsInsteadOfCrediting() public {
        bytes32 id = delivered();
        vm.warp(START + 72 hours);
        usd.setMode(3);
        (bool ok,) = address(box).call{gas: 4_500_000}(abi.encodeCall(HumanCheckDeposits.collect, (id)));
        require(!ok, "starved call refused");
        require(stateOf(id) == HumanCheckDeposits.State.Delivered && box.creditTotal() == 0, "nothing credited");
        usd.setMode(0);
        usd.setBlocked(CHECKER, true);
        (ok,) = address(box).call{gas: 4_500_000}(abi.encodeCall(HumanCheckDeposits.collect, (id)));
        require(ok && box.creditOf(CHECKER) == 8_500_000, "a real refusal is credited with the same gas");
        accounted();
    }

    function test_TokenCannotReenterDuringAPayout() public {
        bytes32 id = delivered();
        usd.setHook(address(box), abi.encodeCall(HumanCheckDeposits.collect, (id)));
        vm.prank(requester);
        box.release(id);
        require(usd.hookRan() && !usd.hookOk(), "reentry refused");
        require(bytes4(usd.hookResult()) == HumanCheckDeposits.ReentrantCall.selector, "by the lock");
        require(stateOf(id) == HumanCheckDeposits.State.Released, "released once");
        accounted();
    }

    function testFuzz_SplitConservesTheAmountWithinTheShareBounds(uint128 amount, uint16 shareBps) public view {
        amount = uint128(1_000_000 + uint256(amount) % 499_000_001);
        shareBps = uint16(8000 + uint256(shareBps) % 501);
        (uint256 toChecker, uint256 toPlatform) = box.shares(amount, shareBps);
        require(toChecker + toPlatform == amount, "conserved");
        require(toChecker >= uint256(amount) * 8000 / 10_000 && toChecker <= uint256(amount) * 8500 / 10_000, "bounds");
        require(toPlatform > 0, "platform share positive");
    }

    function testFuzz_ReleaseMovesExactlyTheSplit(uint128 amount, uint16 shareBps) public {
        amount = uint128(1_000_000 + uint256(amount) % 499_000_001);
        shareBps = uint16(8000 + uint256(shareBps) % 501);
        bytes32 id = openCheck(amount, shareBps);
        vm.prank(requester);
        box.assignChecker(id, CHECKER);
        vm.prank(CHECKER);
        box.deliver(id, REPORT);
        vm.prank(requester);
        box.release(id);
        (uint256 toChecker, uint256 toPlatform) = box.shares(amount, shareBps);
        require(usd.balanceOf(CHECKER) == toChecker && usd.balanceOf(FEE_WALLET) == toPlatform, "exact split");
        require(usd.balanceOf(address(box)) == 0, "nothing kept");
    }
}
