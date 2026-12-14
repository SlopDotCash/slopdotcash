// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {EscrowMath} from "../src/EscrowMath.sol";
import {ProjectEscrow, IERC20, Purpose} from "../src/ProjectEscrow.sol";
import {MonthlyReserveV2Test} from "./MonthlyReserveV2.t.sol";

/// The project pool fee follows the reward month: 2% through December 2026, 10% from January 2027
/// (operator decision, 14 December 2026). A monthly award pays the fee of its period; a hand award and a
/// withdrawal pay the fee of the UTC month of their block. Prize and bounty vaults keep their own rates.
/// spec/settlement/money.md, "The project pool fee follows the reward month: 2% through December 2026 and 10% from January 2027"
contract PoolFeeRaisedTest is MonthlyReserveV2Test {
    uint32 internal constant DECEMBER = 202612;
    uint32 internal constant JANUARY = 202701;
    /// @dev 00:00 UTC on 1 January 2027.
    uint64 internal constant NEW_YEAR = 1_798_761_600;

    function feeOf(ProjectEscrow target, bytes32 source) internal view returns (uint128 gross, uint128 fee) {
        (, gross, fee,,,) = target.awards(target.awardId(source));
    }

    function test_monthlyLeavesPayTheFeeOfTheirPeriod() public {
        uint32[2] memory periods = [DECEMBER, JANUARY];
        for (uint256 k; k < 2; ++k) {
            ProjectEscrow target = newVault(keccak256(abi.encode("raised", k)));
            ProjectEscrow.MonthlyAward[] memory e = entries(3, 40 + k);
            (uint64 opensAt,) = target.monthlyWindow(periods[k]);
            vm.warp(opensAt);
            reserve(target, periods[k], plan(target, e, sum(e)));
            for (uint256 i; i < e.length; ++i) {
                leaf(target, periods[k], e, i);
                (uint128 gross, uint128 fee) = feeOf(target, e[i].sourceDigest);
                uint128 expected = k == 0 ? (gross + 49) / 50 : (gross + 9) / 10;
                require(fee == expected, k == 0 ? "December pays 2%" : "January pays 10%");
            }
        }
    }

    function test_aJanuaryLeafPaysTheContributorNinetyPercent() public {
        ProjectEscrow.MonthlyAward[] memory e = entries(2, 7);
        (uint64 opensAt,) = vault.monthlyWindow(JANUARY);
        vm.warp(opensAt);
        reserve(vault, JANUARY, plan(vault, e, sum(e)));
        leaf(vault, JANUARY, e, 1);
        bytes32 id = vault.awardId(e[1].sourceDigest);
        uint128 accruedBefore = vault.accruedFees();
        address wallet = bindAndPay(id, e[1].actorId);
        uint128 fee = EscrowMath.poolFee(e[1].gross, JANUARY);
        require(fee == (e[1].gross + 9) / 10, "10% rounded up");
        require(usdc.balanceOf(wallet) == e[1].gross - fee, "contributor gets gross minus 10%");
        require(vault.accruedFees() - accruedBefore == fee, "Slop accrues 10%");
    }

    function test_handAwardsAndWithdrawalsPayTheFeeOfTheirBlocksMonth() public {
        vm.warp(NEW_YEAR - 1);
        bytes32 decId = vault.awardId(keccak256("dec hand"));
        vm.prank(OWNER);
        vault.commitAward(decId, 5, 1_000_001, keccak256("dec hand"));
        (, uint128 decFee) = feeOf(vault, keccak256("dec hand"));
        require(decFee == 20_001, "a December hand award pays 2%");
        uint128 before = vault.totalWithdrawalFees();
        vm.prank(OWNER);
        vault.withdrawUnused(1_000_001);
        require(vault.totalWithdrawalFees() - before == 20_001, "a December withdrawal pays 2%");

        vm.warp(NEW_YEAR);
        bytes32 janId = vault.awardId(keccak256("jan hand"));
        vm.prank(OWNER);
        vault.commitAward(janId, 5, 1_000_001, keccak256("jan hand"));
        (, uint128 janFee) = feeOf(vault, keccak256("jan hand"));
        require(janFee == 100_001, "a January hand award pays 10%");
        before = vault.totalWithdrawalFees();
        vm.prank(OWNER);
        vault.withdrawUnused(1_000_001);
        require(vault.totalWithdrawalFees() - before == 100_001, "a January withdrawal pays 10%");
    }

    function test_aBountyVaultWithdrawalStaysAtTwoPercent() public {
        vm.prank(OWNER);
        ProjectEscrow bounty = ProjectEscrow(factory.create(keccak256("bounty"), IERC20(address(usdc)), Purpose.Bounty));
        usdc.mint(OWNER, 1_000e6);
        vm.prank(OWNER);
        usdc.approve(address(bounty), type(uint256).max);
        vm.prank(OWNER);
        bounty.deposit(1_000e6);
        vm.warp(NEW_YEAR + 1 days);
        vm.prank(OWNER);
        bounty.withdrawUnused(1_000_001);
        require(bounty.totalWithdrawalFees() == 20_001, "a bounty vault keeps 2%");
    }

    function test_aHandAwardInTransitCountsOnceAtEitherRate() public {
        ProjectEscrow.MonthlyAward[] memory e = entries(2, 11);
        (uint64 opensAt,) = vault.monthlyWindow(DECEMBER);
        vm.warp(opensAt);
        require(vault.currentPeriod() == JANUARY, "December's window opens in January");
        bytes32 source = e[0].sourceDigest;
        bytes32 handId = vault.awardId(source);
        vm.prank(OWNER);
        vault.commitAward(handId, e[0].actorId, e[0].gross, source);
        (, uint128 held) = feeOf(vault, source);
        require(held == (e[0].gross + 9) / 10, "the hand award paid January's 10%");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(AUTHORITY_KEY, vault.monthlyDigest(DECEMBER, vault.allocationRoot(e)));
        vm.prank(SUBMITTER);
        vault.commitMonthly(DECEMBER, e, abi.encodePacked(r, s, v));
        (, uint128 second) = feeOf(vault, e[1].sourceDigest);
        require(second == (e[1].gross + 49) / 50, "the other December award pays 2%");
        (, held) = feeOf(vault, source);
        require(held == (e[0].gross + 9) / 10, "the hand award is counted once, unchanged");
    }
}
