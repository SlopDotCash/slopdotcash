// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {HumanCheckDeposits} from "../src/HumanCheckDeposits.sol";
import {HumanCheckToken} from "./HumanCheckToken.sol";

interface HumanCheckInvariantVm {
    function prank(address) external;
    function warp(uint256) external;
}

// spec/contracts/humanCheckDeposits.md, "Every token stays accounted for and each deposit ends once"
contract HumanCheckHandler {
    HumanCheckInvariantVm internal constant vm =
        HumanCheckInvariantVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    HumanCheckDeposits public box;
    HumanCheckToken public usd;
    address public owner;
    address public resolver;
    address public feeWallet;
    address[2] public requesters = [address(0x1001), address(0x1002)];
    address[2] public checkers = [address(0x2001), address(0x2002)];
    address public constant STRANGER = address(0xBAD);
    address public constant PAYEE = address(0xBA7EE);

    struct Ghost {
        address requester;
        address checker;
        uint128 amount;
        uint16 shareBps;
        uint64 openedAt;
        uint64 assignedAt;
        uint64 deliveredAt;
        HumanCheckDeposits.State state;
    }

    bytes32[] public ids;
    mapping(bytes32 => Ghost) internal ghosts;
    mapping(address => uint256) public expected;
    mapping(address => uint256) public ghostCredit;
    uint256 public ghostHeld;
    uint256 public ghostOwed;
    uint256 public now_;
    string public fault;
    uint256 public settled;

    constructor(HumanCheckDeposits box_, HumanCheckToken usd_, address owner_, address resolver_) {
        box = box_;
        usd = usd_;
        owner = owner_;
        resolver = resolver_;
        feeWallet = box_.feeWallet();
        now_ = block.timestamp;
        for (uint256 i = 0; i < 2; i++) {
            usd.mint(requesters[i], 1_000_000e6);
            vm.prank(requesters[i]);
            usd.approve(address(box), type(uint256).max);
            expected[requesters[i]] = 1_000_000e6;
        }
    }

    function count() external view returns (uint256) {
        return ids.length;
    }

    function ghost(bytes32 id) external view returns (Ghost memory) {
        return ghosts[id];
    }

    function tracked() public view returns (address[7] memory who) {
        who = [requesters[0], requesters[1], checkers[0], checkers[1], feeWallet, PAYEE, resolver];
    }

    function pick(uint256 seed) internal view returns (bytes32) {
        return ids.length == 0 ? bytes32(0) : ids[seed % ids.length];
    }

    function held(HumanCheckDeposits.State s) internal pure returns (bool) {
        return s == HumanCheckDeposits.State.Open || s == HumanCheckDeposits.State.Assigned
            || s == HumanCheckDeposits.State.Delivered || s == HumanCheckDeposits.State.Disputed;
    }

    function wrong(string memory rule) internal {
        if (bytes(fault).length == 0) fault = rule;
    }

    function pay(address payee, uint256 amount) internal {
        if (usd.blocked(payee)) {
            ghostCredit[payee] += amount;
        } else {
            expected[payee] += amount;
        }
    }

    function refund(Ghost storage g) internal {
        ghostHeld -= g.amount;
        pay(g.requester, g.amount);
        settled++;
    }

    function split(Ghost storage g) internal {
        ghostHeld -= g.amount;
        uint256 toChecker = uint256(g.amount) * g.shareBps / 10_000;
        pay(g.checker, toChecker);
        if (usd.blocked(feeWallet)) ghostOwed += g.amount - toChecker;
        else expected[feeWallet] += g.amount - toChecker;
        settled++;
    }

    function warp(uint256 secs) external {
        now_ += secs % 4 days;
        vm.warp(now_);
    }

    function setBlocked(uint256 who, bool value) external {
        usd.setBlocked(tracked()[who % 6], value);
    }

    function pause(bool value, bool asOwner) external {
        vm.prank(asOwner ? owner : STRANGER);
        try box.setDepositsPaused(value) {
            if (!asOwner) wrong("only the owner pauses");
        } catch {}
    }

    function deposit(uint256 who, uint256 checkSeed, uint256 amountSeed, uint256 shareSeed) external {
        address requester = requesters[who % 2];
        bytes32 checkId = bytes32(checkSeed % 8 + 1);
        uint128 amount = uint128(999_999 + amountSeed % 499_000_003);
        uint16 shareBps = uint16(7999 + shareSeed % 503);
        bytes32 id = box.depositIdOf(requester, checkId);
        bool paused = box.depositsPaused();
        vm.prank(requester);
        try box.deposit(checkId, amount, shareBps) returns (bytes32 got) {
            if (paused) wrong("paused deposit");
            if (got != id || ghosts[id].state != HumanCheckDeposits.State.None) wrong("deposit identifier");
            if (amount < 1_000_000 || amount > 500_000_000 || shareBps < 8000 || shareBps > 8500) wrong("bounds");
            ghosts[id] =
                Ghost(requester, address(0), amount, shareBps, uint64(now_), 0, 0, HumanCheckDeposits.State.Open);
            ids.push(id);
            ghostHeld += amount;
            expected[requester] -= amount;
        } catch {}
    }

    function assign(uint256 seed, uint256 checkerSeed, bool asRequester) external {
        bytes32 id = pick(seed);
        Ghost storage g = ghosts[id];
        address checker = checkers[checkerSeed % 2];
        vm.prank(asRequester ? g.requester : STRANGER);
        try box.assignChecker(id, checker) {
            if (!asRequester || g.state != HumanCheckDeposits.State.Open) wrong("assign");
            g.state = HumanCheckDeposits.State.Assigned;
            g.checker = checker;
            g.assignedAt = uint64(now_);
        } catch {}
    }

    function reopen(uint256 seed) external {
        bytes32 id = pick(seed);
        Ghost storage g = ghosts[id];
        vm.prank(STRANGER);
        try box.reopen(id) {
            if (g.state != HumanCheckDeposits.State.Assigned || now_ < g.assignedAt + 24 hours) wrong("reopen");
            g.state = HumanCheckDeposits.State.Open;
            g.checker = address(0);
            g.openedAt = uint64(now_);
        } catch {}
    }

    function revoke(uint256 seed, bool asRequester) external {
        bytes32 id = pick(seed);
        Ghost storage g = ghosts[id];
        vm.prank(asRequester ? g.requester : resolver);
        try box.revoke(id) {
            if (
                !asRequester
                    || (g.state != HumanCheckDeposits.State.Open && g.state != HumanCheckDeposits.State.Assigned)
            ) wrong("revoke");
            g.state = HumanCheckDeposits.State.Revoked;
            refund(g);
        } catch {}
    }

    function expire(uint256 seed) external {
        bytes32 id = pick(seed);
        Ghost storage g = ghosts[id];
        vm.prank(STRANGER);
        try box.expire(id) {
            if (g.state != HumanCheckDeposits.State.Open || now_ < g.openedAt + 48 hours) wrong("expire");
            g.state = HumanCheckDeposits.State.Expired;
            refund(g);
        } catch {}
    }

    function deliver(uint256 seed, bool asChecker) external {
        bytes32 id = pick(seed);
        Ghost storage g = ghosts[id];
        vm.prank(asChecker ? g.checker : resolver);
        try box.deliver(id, keccak256("report")) {
            if (!asChecker || g.state != HumanCheckDeposits.State.Assigned || now_ >= g.assignedAt + 24 hours) {
                wrong("deliver");
            }
            g.state = HumanCheckDeposits.State.Delivered;
            g.deliveredAt = uint64(now_);
        } catch {}
    }

    function release(uint256 seed, bool asRequester) external {
        bytes32 id = pick(seed);
        Ghost storage g = ghosts[id];
        vm.prank(asRequester ? g.requester : resolver);
        try box.release(id) {
            if (!asRequester || g.state != HumanCheckDeposits.State.Delivered) wrong("release");
            g.state = HumanCheckDeposits.State.Released;
            split(g);
        } catch {}
    }

    function dispute(uint256 seed, bool asRequester) external {
        bytes32 id = pick(seed);
        Ghost storage g = ghosts[id];
        vm.prank(asRequester ? g.requester : g.checker);
        try box.dispute(id, keccak256("reason")) {
            if (!asRequester || g.state != HumanCheckDeposits.State.Delivered || now_ >= g.deliveredAt + 72 hours) {
                wrong("dispute");
            }
            g.state = HumanCheckDeposits.State.Disputed;
        } catch {}
    }

    function collect(uint256 seed) external {
        bytes32 id = pick(seed);
        Ghost storage g = ghosts[id];
        vm.prank(STRANGER);
        try box.collect(id) {
            if (g.state != HumanCheckDeposits.State.Delivered || now_ < g.deliveredAt + 72 hours) wrong("collect");
            g.state = HumanCheckDeposits.State.Collected;
            split(g);
        } catch {}
    }

    function resolve(uint256 seed, bool refundRequester, bool asResolver) external {
        bytes32 id = pick(seed);
        Ghost storage g = ghosts[id];
        vm.prank(asResolver ? resolver : owner);
        try box.resolve(id, refundRequester) {
            if (!asResolver || g.state != HumanCheckDeposits.State.Disputed) wrong("resolve");
            if (refundRequester) {
                g.state = HumanCheckDeposits.State.Refunded;
                refund(g);
            } else {
                g.state = HumanCheckDeposits.State.Split;
                split(g);
            }
        } catch {}
    }

    function withdraw(uint256 who) external {
        address from = tracked()[who % 7];
        vm.prank(from);
        try box.withdrawCredit(PAYEE) {
            if (ghostCredit[from] == 0 || usd.blocked(PAYEE)) wrong("withdraw");
            expected[PAYEE] += ghostCredit[from];
            ghostCredit[from] = 0;
        } catch {}
    }

    function sweep() external {
        vm.prank(STRANGER);
        try box.sweepFees() {
            if (ghostOwed == 0 || usd.blocked(feeWallet)) wrong("sweep");
            expected[feeWallet] += ghostOwed;
            ghostOwed = 0;
        } catch {}
    }
}

contract HumanCheckDepositsInvariantTest {
    HumanCheckInvariantVm internal constant vm =
        HumanCheckInvariantVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address internal constant OWNER = address(0xA11CE);
    address internal constant RESOLVER = address(0x5E501);
    address internal constant FEE_WALLET = address(0xFEE0);

    HumanCheckDeposits internal box;
    HumanCheckToken internal usd;
    HumanCheckHandler internal handler;

    function setUp() public {
        vm.warp(1_796_947_200);
        usd = new HumanCheckToken();
        box = new HumanCheckDeposits(address(usd), FEE_WALLET, OWNER, RESOLVER);
        handler = new HumanCheckHandler(box, usd, OWNER, RESOLVER);
        vm.prank(OWNER);
        box.setDepositsPaused(false);
    }

    function targetContracts() public view returns (address[] memory t) {
        t = new address[](1);
        t[0] = address(handler);
    }

    function test_HandlerReachesEveryOutcome() public {
        handler.deposit(0, 0, 9_000_001, 501);
        handler.deposit(0, 1, 9_000_001, 1);
        handler.deposit(1, 2, 9_000_001, 300);
        handler.deposit(1, 3, 9_000_001, 300);
        handler.deposit(0, 4, 9_000_001, 300);
        handler.assign(0, 0, true);
        handler.assign(1, 1, true);
        handler.assign(2, 0, true);
        handler.assign(3, 1, true);
        handler.deliver(0, true);
        handler.deliver(1, true);
        handler.deliver(2, true);
        handler.revoke(3, true);
        handler.release(0, true);
        handler.dispute(1, true);
        handler.setBlocked(2, true);
        handler.resolve(1, false, true);
        handler.warp(3 days);
        handler.setBlocked(4, true);
        handler.collect(2);
        handler.expire(4);
        handler.setBlocked(2, false);
        handler.setBlocked(4, false);
        handler.withdraw(2);
        handler.sweep();
        require(handler.settled() == 5, "every outcome reached");
        invariant_balanceCoversHeldCreditedAndOwed();
        invariant_rulesHold();
    }

    function invariant_balanceCoversHeldCreditedAndOwed() public view {
        uint256 balance = usd.balanceOf(address(box));
        require(balance == box.heldTotal() + box.creditTotal() + box.feeOwed(), "balance is held, credited and owed");
        require(box.heldTotal() == handler.ghostHeld(), "held matches the open deposits");
        require(box.feeOwed() == handler.ghostOwed(), "fee owed");
        uint256 held;
        for (uint256 i = 0; i < handler.count(); i++) {
            HumanCheckDeposits.Deposit memory record = box.deposits(handler.ids(i));
            if (
                record.state == HumanCheckDeposits.State.Open || record.state == HumanCheckDeposits.State.Assigned
                    || record.state == HumanCheckDeposits.State.Delivered
                    || record.state == HumanCheckDeposits.State.Disputed
            ) held += record.amount;
        }
        require(held == box.heldTotal(), "held equals the sum of held deposits");
    }

    function invariant_rulesHold() public view {
        require(bytes(handler.fault()).length == 0, handler.fault());
        require(box.resolver() != box.owner() && box.feeWallet() == FEE_WALLET, "roles apart");
        address[7] memory who = handler.tracked();
        for (uint256 i = 0; i < who.length; i++) {
            require(usd.balanceOf(who[i]) == handler.expected(who[i]), "every payee holds exactly what it is owed");
            require(box.creditOf(who[i]) == handler.ghostCredit(who[i]), "credits");
        }
        for (uint256 i = 0; i < handler.count(); i++) {
            bytes32 id = handler.ids(i);
            require(box.deposits(id).state == handler.ghost(id).state, "state follows the rules");
        }
    }
}
