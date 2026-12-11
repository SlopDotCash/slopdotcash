// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {DeployHumanCheckDeposits} from "./DeployHumanCheckDeposits.sol";

// spec/slopbot/humanChecks.md, "The terms name each network's contract, token and fee wallet, and only `live` with a deployed contract opens a request"
contract DeployHumanCheckDepositsBase is DeployHumanCheckDeposits {
    function chainId() public pure override returns (uint256) {
        return 8453;
    }

    function token() public pure override returns (address) {
        return 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    }

    function feeWalletFrom(address named) public pure override returns (address) {
        require(named == address(0) || named == PRODUCTION_FEE_WALLET, "mainnet uses the production fee wallet");
        return PRODUCTION_FEE_WALLET;
    }

    function feeWalletFromEnvironment() internal pure override returns (address) {
        return PRODUCTION_FEE_WALLET;
    }
}
