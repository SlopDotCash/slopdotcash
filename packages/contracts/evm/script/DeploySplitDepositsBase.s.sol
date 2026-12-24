// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {DeploySplitDeposits} from "./DeploySplitDeposits.sol";

/// @notice Base mainnet (8453) deployment of the split deposit contract. See DeploySplitDeposits for
/// the required environment. This script must never run on any other chain.
contract DeploySplitDepositsBase is DeploySplitDeposits {
    function chainId() public pure override returns (uint256) {
        return 8453;
    }
}
