// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {DeployHumanCheckDeposits} from "./DeployHumanCheckDeposits.sol";

// spec/slopbot/humanChecks.md, "The terms name each network's contract, token and fee wallet, and only `live` with a deployed contract opens a request"
contract DeployHumanCheckDepositsBaseSepolia is DeployHumanCheckDeposits {
    function chainId() public pure override returns (uint256) {
        return 84532;
    }

    function token() public pure override returns (address) {
        return 0x036CbD53842c5426634e7929541eC2318f3dCF7e;
    }

    function feeWalletFrom(address named) public pure override returns (address) {
        require(named != address(0), "a test fee wallet is required");
        require(named != PRODUCTION_FEE_WALLET, "the test network never uses the production fee wallet");
        return named;
    }

    function feeWalletFromEnvironment() internal override returns (address) {
        return vm.envAddress("HUMAN_CHECK_DEPOSITS_TEST_FEE_WALLET");
    }
}
