// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {DeploySplitDeposits} from "./DeploySplitDeposits.sol";

/// @notice Robinhood Chain mainnet (4663) deployment of the split deposit contract. See
/// DeploySplitDeposits for the required environment. This script must never run on any other chain.
contract DeploySplitDepositsRobinhood is DeploySplitDeposits {
    function chainId() public pure override returns (uint256) {
        return 4663;
    }
}
