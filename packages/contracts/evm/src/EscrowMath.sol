// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice The fee arithmetic of ProjectEscrow, loop-free so that the solc SMTChecker proves it free of overflow,
/// underflow and division by zero, and test/smt/EscrowLemmas.sol proves its properties, for every input
/// (packages/contracts/README.md, "Money invariants"). Its proofs live there, not in asserts, so they add nothing to deployed bytecode.
library EscrowMath {
    /// @notice 2% of a gross amount rounded up once (PRD section 6): 50 * fee is the least multiple of 50 that is at
    /// least gross, so splitting an amount never lowers the fee.
    function payoutFee(uint128 gross) internal pure returns (uint128 fee) {
        fee = gross / 50 + (gross % 50 == 0 ? 0 : 1);
    }

    /// @notice The first reward month (YYYYMM, UTC) of the raised project pool fee (operator decision, 14 December
    /// 2026): 2% through December 2026, 10% from January 2027.
    uint32 internal constant POOL_FEE_RAISED_FROM = 202701;

    /// @notice 10% of a gross amount rounded up once: 10 * fee is the least multiple of 10 that is at least gross.
    function raisedPoolFee(uint128 gross) internal pure returns (uint128 fee) {
        fee = gross / 10 + (gross % 10 == 0 ? 0 : 1);
    }

    /// @notice The project pool fee of a reward month: payoutFee before POOL_FEE_RAISED_FROM, raisedPoolFee from it.
    function poolFee(uint128 gross, uint32 period) internal pure returns (uint128 fee) {
        fee = period >= POOL_FEE_RAISED_FROM ? raisedPoolFee(gross) : payoutFee(gross);
    }

    /// @notice Slop's 25% of a private bounty (PRD section 8). For a gross divisible by 4, the only kind a bounty
    /// vault commits, the researcher's principal is exactly 75%.
    function bountyFee(uint128 gross) internal pure returns (uint128 fee) {
        fee = gross / 4;
    }

    /// @notice The security fee a sponsored bounty vault charges on top of an accepted award (PRD section 8, owner
    /// decision of 4 December 2026): 15% of the award, 3/20, rounded up once, so the researcher's principal is the
    /// whole award. No term can wrap; EscrowLemmas.sponsoredFeeIsTheCeiling proves the result is that ceiling.
    function sponsoredBountyFee(uint128 award) internal pure returns (uint128 fee) {
        unchecked {
            fee = (award / 20) * 3 + ((award % 20) * 3 + 19) / 20;
        }
    }
}
