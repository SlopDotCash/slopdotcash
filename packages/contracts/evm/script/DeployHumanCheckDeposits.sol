// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {HumanCheckDeposits} from "../src/HumanCheckDeposits.sol";

interface HumanCheckDepositsDeploymentVm {
    function envAddress(string calldata key) external returns (address);
    function startBroadcast() external;
    function stopBroadcast() external;
}

// spec/contracts/humanCheckDeposits.md, "Deployment fixes the token and fee wallet, names a resolver apart from the owner, and starts with deposits paused"
abstract contract DeployHumanCheckDeposits {
    HumanCheckDepositsDeploymentVm internal constant vm =
        HumanCheckDepositsDeploymentVm(address(uint160(uint256(keccak256("hevm cheat code")))));

    address public constant PRODUCTION_FEE_WALLET = 0x8f77C37D8650776bFe73c9b12B15209eE15D9b86;

    event HumanCheckDepositsDeployed(
        uint256 indexed chainId,
        address indexed deposits,
        address token,
        address feeWallet,
        address owner,
        address resolver
    );

    function chainId() public pure virtual returns (uint256);

    function token() public pure virtual returns (address);

    function feeWalletFrom(address named) public pure virtual returns (address);

    function run() external returns (HumanCheckDeposits) {
        return deploy(
            vm.envAddress("HUMAN_CHECK_DEPOSITS_OWNER"),
            vm.envAddress("HUMAN_CHECK_DEPOSITS_RESOLVER"),
            feeWalletFromEnvironment()
        );
    }

    function feeWalletFromEnvironment() internal virtual returns (address);

    function deploy(address owner, address resolver, address namedFeeWallet)
        public
        returns (HumanCheckDeposits deposits)
    {
        require(block.chainid == chainId(), "wrong chain");
        require(owner != address(0) && resolver != address(0), "owner and resolver are required");
        require(owner != resolver, "owner and resolver must differ");
        address feeWallet = feeWalletFrom(namedFeeWallet);
        require(feeWallet != owner && feeWallet != resolver, "fee wallet must differ from owner and resolver");
        require(token().code.length > 0, "token has no code");
        vm.startBroadcast();
        deposits = new HumanCheckDeposits(token(), feeWallet, owner, resolver);
        vm.stopBroadcast();
        require(deposits.token() == token() && deposits.feeWallet() == feeWallet, "token or fee wallet mismatch");
        require(deposits.owner() == owner && deposits.resolver() == resolver, "role mismatch");
        require(deposits.pendingOwner() == address(0), "unexpected pending owner");
        require(deposits.depositsPaused(), "deposits must start paused");
        require(
            deposits.heldTotal() == 0 && deposits.creditTotal() == 0 && deposits.feeOwed() == 0,
            "unexpected initial state"
        );
        emit HumanCheckDepositsDeployed(block.chainid, address(deposits), token(), feeWallet, owner, resolver);
    }
}
