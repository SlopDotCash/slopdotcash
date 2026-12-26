// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {SplitDeposits} from "../src/SplitDeposits.sol";
import {SplitDepositsBase, SplitMaker, SplitOddToken} from "./SplitDeposits.t.sol";

/// @dev A dollar that refuses transfers to one address, as USDC and USDG do for a blocked account.
contract SplitBlockingToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    address public blocked;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function setBlocked(address who) external {
        blocked = who;
    }

    function approve(address who, uint256 amount) external returns (bool) {
        allowance[msg.sender][who] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        require(to != blocked, "blocked");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract SplitDepositsSplitTest is SplitDepositsBase {
    address internal constant PROJECT = address(0x90157);
    uint128 internal constant FIVE = 5_000_000;

    function keep(uint256 id) private {
        vm.prank(RESOLVER);
        box.resolve(id, false);
    }

    function test_AKeptFiveDollarsSplitsThreeQuartersToTheProject() public {
        uint256 id = pay(PAYER, FIVE, PROJECT);
        keep(id);
        require(usd.balanceOf(PROJECT) == 3_750_000, "project part");
        require(usd.balanceOf(FEE_WALLET) == 1_250_000, "fee part");
        require(usd.balanceOf(address(box)) == 0 && box.openTotal(address(usd)) == 0, "nothing left");
        require(box.deposits(id).state == SplitDeposits.State.Kept, "kept");
    }

    function test_ARefundNeverSplits() public {
        uint256 id = pay(PAYER, FIVE, PROJECT);
        vm.prank(RESOLVER);
        box.resolve(id, true);
        require(usd.balanceOf(PAYER) == 1_000e6, "all back");
        require(usd.balanceOf(PROJECT) == 0 && usd.balanceOf(FEE_WALLET) == 0, "nothing kept");
    }

    function test_NamingTheFeeWalletKeepsTheWholeDepositThere() public {
        keep(pay(PAYER, FIVE, FEE_WALLET));
        require(usd.balanceOf(FEE_WALLET) == FIVE, "whole deposit");
    }

    function test_TheProjectPartRoundsDownAndNothingIsLost() public {
        keep(pay(PAYER, 1, PROJECT));
        require(usd.balanceOf(PROJECT) == 0 && usd.balanceOf(FEE_WALLET) == 1, "one unit");
        keep(pay(PAYER, 7, PROJECT));
        require(usd.balanceOf(PROJECT) == 5 && usd.balanceOf(FEE_WALLET) == 3, "seven units");
    }

    function test_DepositRefusesTheTokenItselfAsTheProjectWallet() public {
        vm.prank(PAYER);
        vm.expectRevert(SplitDeposits.InvalidInput.selector);
        box.deposit(ITEM, address(usd), FIVE, address(usd));
    }

    function test_TheFeeWalletIsNeverTheContractItself() public {
        SplitMaker maker = new SplitMaker();
        // The first contract an address creates has nonce 1: rlp([address, 1]).
        address next = address(uint160(uint256(keccak256(abi.encodePacked(hex"d694", address(maker), hex"01")))));
        vm.expectRevert(SplitDeposits.InvalidInput.selector);
        maker.make(OWNER, RESOLVER, next, DELAY);
        SplitDeposits made = maker.make(OWNER, RESOLVER, FEE_WALLET, DELAY);
        require(address(made) != address(0), "deployed");
    }

    function test_TheSplitAndTheFeeWalletAreFixed() public view {
        require(box.PROJECT_BPS() == 7_500 && box.BPS() == 10_000, "split");
        require(box.feeWallet() == FEE_WALLET, "fee wallet");
    }

    function test_AMixedBatchPaysEachDepositItsOwnWay() public {
        uint256[] memory ids = new uint256[](3);
        bool[] memory refunds = new bool[](3);
        ids[0] = pay(PAYER, FIVE, PROJECT);
        ids[1] = pay(OTHER, FIVE, PROJECT);
        ids[2] = pay(OTHER, FIVE, FEE_WALLET);
        refunds[1] = true;
        vm.prank(RESOLVER);
        box.resolveMany(ids, refunds);
        require(usd.balanceOf(PROJECT) == 3_750_000, "one project part");
        require(usd.balanceOf(FEE_WALLET) == 6_250_000, "one part and one whole");
        require(usd.balanceOf(OTHER) == 1_000e6 - FIVE, "one refund");
        require(usd.balanceOf(address(box)) == 0, "empty");
    }

    function blockedDeposit(address blocked) private returns (SplitBlockingToken token, uint256 id) {
        token = new SplitBlockingToken();
        token.mint(PAYER, FIVE);
        vm.prank(PAYER);
        token.approve(address(box), FIVE);
        vm.prank(PAYER);
        id = box.deposit(ITEM, address(token), FIVE, PROJECT);
        token.setBlocked(blocked);
    }

    function checkBlocked(address blocked) private {
        (SplitBlockingToken token, uint256 id) = blockedDeposit(blocked);
        vm.prank(RESOLVER);
        vm.expectRevert(abi.encodeWithSelector(SplitDeposits.PayoutFailed.selector, id));
        box.resolve(id, false);
        require(token.balanceOf(PROJECT) == 0 && token.balanceOf(FEE_WALLET) == 0, "neither side paid");
        require(box.deposits(id).state == SplitDeposits.State.Open, "still open");
        vm.warp(START + DELAY);
        vm.prank(PAYER);
        box.reclaim(id);
        require(token.balanceOf(PAYER) == FIVE, "payer takes it back");
    }

    function test_ABlockedProjectWalletPaysNobodyAndThePayerCanReclaim() public {
        checkBlocked(PROJECT);
    }

    function test_ABlockedFeeWalletPaysNobodyAndThePayerCanReclaim() public {
        checkBlocked(FEE_WALLET);
    }

    function test_AReentrantTokenCannotSettleAgainBetweenTheTwoTransfers() public {
        SplitOddToken odd = new SplitOddToken();
        vm.prank(OWNER);
        box.setResolver(address(odd));
        odd.mint(PAYER, 2 * uint256(FIVE));
        vm.prank(PAYER);
        odd.approve(address(box), 2 * uint256(FIVE));
        vm.prank(PAYER);
        uint256 first = box.deposit(ITEM, address(odd), FIVE, PROJECT);
        vm.prank(PAYER);
        uint256 second = box.deposit(ITEM, address(odd), FIVE, PROJECT);
        odd.setHook(address(box), abi.encodeCall(SplitDeposits.resolve, (second, false)), false);
        odd.act(address(box), abi.encodeCall(SplitDeposits.resolve, (first, false)));
        require(odd.hookRan() && !odd.hookOk(), "the second settlement was refused");
        require(odd.balanceOf(PROJECT) == 3_750_000 && odd.balanceOf(FEE_WALLET) == 1_250_000, "one split");
        require(box.deposits(second).state == SplitDeposits.State.Open, "second still open");
    }

    function testFuzz_ASplitMovesExactlyTheDeposit(uint96 amount, address project) public {
        vm.assume(
            amount > 0 && project != address(0) && project != address(box) && project != address(usd)
                && project != FEE_WALLET && project != PAYER
        );
        fund(PAYER, amount);
        uint256 projectBefore = usd.balanceOf(project);
        keep(pay(PAYER, amount, project));
        uint256 part = usd.balanceOf(project) - projectBefore;
        require(part == (uint256(amount) * 3) / 4 && part == box.projectPart(amount), "project part");
        require(part + usd.balanceOf(FEE_WALLET) == amount, "sum");
        require(usd.balanceOf(address(box)) == 0, "empty");
    }
}
